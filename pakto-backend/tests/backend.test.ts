import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { signAccessToken, verifyAccessToken } from '../src/middleware/auth.js';
import { buildR2BackupObjectKey, redactSecrets, sanitizeMongoObject, sha256Hex } from '../src/utils/security.js';

const app = createApp();

describe('Pakto Cloud Backend — Health & OpenAPI', () => {
  it('returns healthy status from /api/v1/health', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('pakto-cloud-backend');
  });

  it('serves OpenAPI 3.0 spec at /api/docs.json', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths['/auth/login']).toBeDefined();
    expect(res.body.paths['/backups/{backupId}/upload-session']).toBeDefined();
  });

  it('returns 404 JSON envelope for unknown endpoints', async () => {
    const res = await request(app).get('/api/v1/nonexistent');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('Security helpers & Auth guards', () => {
  it('blocks unauthenticated requests on protected routes', async () => {
    for (const path of ['/api/v1/devices', '/api/v1/backups', '/api/v1/applications', '/api/v1/restores']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
  });

  it('validates auth payloads via Zod before hitting DB', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ email: 'not-an-email', password: 'weak' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 503 for AI diagnose when AI_API_KEY is not configured', async () => {
    const token = signAccessToken({ userId: 'u1', email: 'a@b.com', sessionId: 's1' });
    const res = await request(app)
      .post('/api/v1/ai/diagnose')
      .set('Authorization', `Bearer ${token}`)
      .send({
        distribution: 'Ubuntu 24.04',
        packageManager: 'apt',
        errorMessage: 'E: Could not get lock /var/lib/dpkg/lock-frontend',
      });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('signs and verifies JWT access tokens', () => {
    const token = signAccessToken({ userId: 'user123', email: 'test@pakto.app', sessionId: 'sess1', deviceId: 'dev1' });
    const decoded = verifyAccessToken(token);
    expect(decoded.userId).toBe('user123');
    expect(decoded.deviceId).toBe('dev1');
  });

  it('strips MongoDB operator keys recursively', () => {
    const sanitized = sanitizeMongoObject({
      email: 'a@b.com',
      $gt: 'injection',
      nested: { 'a.b': 1, ok: true },
    });
    expect(sanitized).toEqual({ email: 'a@b.com', nested: { ok: true } });
  });

  it('redacts secrets and builds safe server-controlled R2 object keys', () => {
    const clean = redactSecrets('Authorization: Bearer secret123 mongodb+srv://user:pw123@cluster.net/db');
    expect(clean).not.toContain('secret123');
    expect(clean).not.toContain('pw123');

    const key = buildR2BackupObjectKey('u1', 'd/1', 'b..2', 'archive.tar.gz.enc');
    expect(key).toBe('users/u1/devices/d_1/backups/b_2/archive.tar.gz.enc');
    expect(sha256Hex('pakto')).toHaveLength(64);
  });
});
