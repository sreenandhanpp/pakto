import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:1420,http://127.0.0.1:1420,tauri://localhost'),
  MONGODB_URI: z.string().default(''),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-only-access-secret-change-in-production-32'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-only-refresh-secret-change-in-production-32'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  R2_ACCOUNT_ID: z.string().optional().default(''),
  R2_ACCESS_KEY_ID: z.string().optional().default(''),
  R2_SECRET_ACCESS_KEY: z.string().optional().default(''),
  R2_BUCKET_NAME: z.string().optional().default(''),
  R2_ENDPOINT: z.string().optional().default(''),
  R2_PUBLIC_BASE_URL: z.string().optional().default(''),
  MAX_ARCHIVE_SIZE_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024 * 1024),
  PRESIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  AI_PROVIDER: z.enum(['gemini', 'openai', 'disabled']).default('gemini'),
  AI_API_KEY: z.string().optional().default(''),
  AI_MODEL: z.string().default('gemini-2.5-flash'),
  EMAIL_FROM: z.string().default('noreply@pakto.app'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  corsOriginList: parsed.data.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  isR2Configured: Boolean(
    parsed.data.R2_ACCESS_KEY_ID &&
      parsed.data.R2_SECRET_ACCESS_KEY &&
      parsed.data.R2_BUCKET_NAME &&
      (parsed.data.R2_ENDPOINT || parsed.data.R2_ACCOUNT_ID)
  ),
  r2Endpoint:
    parsed.data.R2_ENDPOINT ||
    (parsed.data.R2_ACCOUNT_ID
      ? `https://${parsed.data.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
      : ''),
};
