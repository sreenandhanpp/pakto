import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Errors } from '../utils/errors.js';
import type { AuthContext } from '../types/express.js';

export function signAccessToken(ctx: AuthContext): string {
  return jwt.sign(ctx, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AuthContext {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
  if (!payload || typeof payload === 'string' || !payload.userId || !payload.sessionId) {
    throw Errors.unauthorized('Invalid access token');
  }
  return {
    userId: String(payload.userId),
    email: String(payload.email || ''),
    sessionId: String(payload.sessionId),
    deviceId: payload.deviceId ? String(payload.deviceId) : undefined,
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(Errors.unauthorized('Missing Bearer authorization token'));
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return next(Errors.unauthorized('Empty Bearer token'));
  }
  try {
    req.auth = verifyAccessToken(token);
    next();
  } catch {
    next(Errors.unauthorized('Access token expired or invalid'));
  }
}
