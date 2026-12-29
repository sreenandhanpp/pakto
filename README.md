# Pakto — Integrated Platform

**Pakto** is an AI-powered Linux application management and development environment backup & restoration platform composed of three cleanly integrated services:

```text
pakto/
├── src/                  # React + TypeScript + Vite + Tailwind + shadcn/ui + Recharts frontend
├── src-tauri/            # Tauri v2 desktop shell (launches pakto-engine over stdio Protocol v1)
├── pakto-engine/         # Modular Python 3.12+ local Linux engine (psutil, Pydantic, SQLite, AES-256-GCM, pkexec)
└── pakto-backend/        # Express + TypeScript + MongoDB Atlas + Cloudflare R2 + JWT + OpenAPI cloud API
```

## Architecture & Security Boundaries

1. **Desktop Frontend (`src/`)** talks exclusively to:
   - The **local Python engine** via Tauri v2 sidecar IPC (**Protocol v1** over stdin/stdout JSONL — no unauthenticated localhost HTTP server).
   - The **Pakto Cloud Backend** (`VITE_PAKTO_API_URL`, default `http://localhost:4000/api/v1`) using JWT access tokens with automatic refresh rotation.
2. **Local Python Engine (`pakto-engine/`)** performs all real host operations (`detect_system`, `scan_applications`, `check_updates`, `detect_environments`, `create_backup`, `plan_restore`, `execute_restore`, `system_health`) with `shell=False` allowlisted command execution, PolicyKit elevation gating, AES-256-GCM archive encryption, and SQLite operation recovery. Also supports a `0600`-permissioned Unix domain socket (`--socket`).
3. **Cloud Backend (`pakto-backend/`)** handles user auth, multi-device registration, app/environment metadata sync, versioned backups, **Cloudflare R2** single & multipart pre-signed URLs (verified with `HeadObject` before finalizing), restore job tracking, activity logs (180-day TTL), and secret-redacted AI diagnosis (`POST /api/v1/ai/diagnose`). It **never** executes commands on user machines or exposes R2 secrets.

## Quick Start

### 1. Configure & start the cloud backend

```bash
cd pakto-backend
cp .env.example .env   # fill in MONGODB_URI, JWT secrets, R2 credentials, AI_API_KEY
npm install
npm run dev            # http://localhost:4000 (Swagger docs at /api/docs)
```

### 2. Run the desktop application (Tauri v2 + Python sidecar)

```bash
# Install Linux Tauri system deps on Ubuntu/Debian (if not already present)
sudo apt install libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf

cp .env.example .env
npm install
npm run tauri:dev
```

## Verification Across All Three Layers

```bash
npm run test:all
```

This runs:
- Frontend typecheck & production build (`tsc --noEmit && vite build`)
- Python engine unit & adapter test suite (`cd pakto-engine && pytest -v`)
- Cloud backend TypeScript build & Vitest suite (`cd pakto-backend && npm run build && npm test`)
