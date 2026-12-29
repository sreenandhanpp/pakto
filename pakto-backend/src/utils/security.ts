import crypto from 'node:crypto';

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateVerificationCode(): string {
  return crypto.randomInt(100000, 999999).toString();
}

const REDACT_RULES: Array<[RegExp, string]> = [
  [/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]'],
  [/(password["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[REDACTED]'],
  [/(token["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[REDACTED]'],
  [/(secret["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[REDACTED]'],
  [/(X-Amz-Signature=)[A-Fa-f0-9]+/gi, '$1[REDACTED]'],
  [/(mongodb(?:\+srv)?:\/\/[^:]+:)[^@]+(@)/gi, '$1[REDACTED]$2'],
  [/(sk-[A-Za-z0-9]{12,})/g, '[REDACTED_KEY]'],
  [/(gh[pousr]_[A-Za-z0-9]{20,})/g, '[REDACTED_GH_TOKEN]'],
];

export function redactSecrets(value: string): string {
  let out = value;
  for (const [pattern, replacement] of REDACT_RULES) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

/** Recursively strip keys starting with '$' or containing '.' to block NoSQL injection. */
export function sanitizeMongoObject<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMongoObject(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.startsWith('$') || k.includes('.')) {
        continue;
      }
      clean[k] = sanitizeMongoObject(v);
    }
    return clean as T;
  }
  return value;
}

export function buildR2BackupObjectKey(
  userId: string,
  deviceId: string,
  backupId: string,
  objectId: string
): string {
  const safe = (s: string) => s.replace(/\.\.+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '_');
  return `users/${safe(userId)}/devices/${safe(deviceId)}/backups/${safe(backupId)}/${safe(objectId)}`;
}
