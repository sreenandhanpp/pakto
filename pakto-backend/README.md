# Pakto Cloud Backend

Production-oriented REST API for **Pakto** built with **Node.js**, **Express**, **TypeScript**, **MongoDB Atlas (Mongoose)**, **JWT** (with rotated hashed refresh tokens), **Zod**, **Cloudflare R2** (AWS SDK v3 S3 pre-signed single & multipart uploads), and **Swagger / OpenAPI 3.0**.

> **Note:** The cloud backend never executes commands on user Linux machines. All local operations are performed exclusively by the Pakto Python local engine.

## Security Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Set `MONGODB_URI` to your MongoDB Atlas connection string (keep `.env` out of version control — it is already listed in `.gitignore`).
3. Generate strong 64-byte secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
4. Configure Cloudflare R2 credentials (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT`). These secrets stay strictly server-side.
5. Set `AI_PROVIDER` (`gemini` or `openai`) and `AI_API_KEY` to enable `/api/v1/ai/diagnose`.

> **Security Advisory:** If database credentials were ever pasted into chat or logs, rotate the database user password in MongoDB Atlas immediately before production deployment.

## Architecture

```text
src/
  config/           # Zod env validation, MongoDB Atlas connection, OpenAPI 3.0 spec
  middleware/       # JWT auth, Zod validation, NoSQL sanitization, rate limits, error handler
  integrations/
    cloudflare-r2/  # AWS SDK v3 S3 client (pre-signed PUT/GET, multipart, HeadObject, delete)
    ai-provider/    # Gemini/OpenAI structured diagnostics with secret redaction
  modules/
    auth/           # Register, login, refresh rotation, logout, forgot/reset password, verify email
    users/          # Mongoose User model
    devices/        # Multi-device registration, management, heartbeat
    applications/   # App inventory sync, filtering, pagination, package-manager grouping
    environments/   # Dev environment manifest & metadata sync
    backups/        # Versioned backups, R2 upload sessions (single + multipart), verify, download URL, compare
    restores/       # Restoration plan & progress tracking metadata
    activities/     # Filterable activity logs (180-day TTL index)
    ai/             # Redacted /ai/diagnose endpoint
  routes/           # /api/v1 router
  utils/            # Errors, hashing, redaction, Mongo sanitizer, safe R2 object keys
  app.ts
  server.ts
```

## API Documentation

Start the server and visit:
- Swagger UI: `http://localhost:4000/api/docs`
- OpenAPI JSON: `http://localhost:4000/api/docs.json`

## Commands

```bash
npm install
npm run dev         # Development server with tsx watch
npm run build       # TypeScript build to dist/
npm start           # Run compiled server
npm test            # Run Vitest test suite
```
