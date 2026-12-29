# Pakto Local Linux Engine

Modular Python 3.12+ local engine powering **Pakto** on Ubuntu and Debian-based Linux distributions (extensible to Fedora/Arch via `BasePackageManager`).

## Features

- **Versioned IPC Protocol v1** (`engine/core/protocol.py`):
  - Stdio JSONL mode (`--stdio`) for Tauri v2 sidecar integration.
  - Permissioned `0600` Unix domain socket mode (`--socket /run/user/$UID/pakto-engine.sock`).
  - No unauthenticated localhost HTTP server.
- **Security Controls** (`engine/security/`):
  - Never runs the entire engine as root; uses controlled PolicyKit (`pkexec`) escalation only when authorized.
  - Strict command allowlist + `shell=False` argument-array execution.
  - Package identifier & version regex validation against flag/command injection.
  - Archive extraction path-traversal / symlink rejection (Zip Slip defense).
  - Secret redaction in logs & default sensitive-file exclusions (`.ssh`, `.gnupg`, `.env`, keys, browser cookies, keyrings).
- **System & Health** (`engine/system/`): Real `psutil` + `/etc/os-release` host detection and SQLite-backed error/backup health summary.
- **Unified Applications & Managers** (`engine/applications/`): `AptManager`, `SnapManager`, `FlatpakManager` (system + user), `AppImageManager` (desktop entries + user folders), normalization, and cross-manager duplicate detection (never auto-removing).
- **Updates** (`engine/updates/manager.py`): Check, APT dry-run preview (`-s`), recovery point snapshot, apply, and SQLite update history.
- **Development Environments** (`engine/environments/`): Node.js (`nvm`/`fnm`/`volta`, `npm`/`pnpm`/`yarn`, global packages), Python (`venv` discovery/create/remove/reconstruct from manifests), Java (JDKs, `JAVA_HOME`), and shallow project manifest detection without uploading source code.
- **Encrypted Backup & Cloud Sync** (`engine/backup/`, `engine/integrations/`): Portable versioned JSON manifest, selective config tar.gz archive (sanitizing `.gitconfig`), **AES-256-GCM** encryption (PBKDF2-HMAC-SHA256), SHA-256 checksums, and direct pre-signed R2 upload/download with zero local R2 credentials.
- **7-Stage Restoration Engine** (`engine/restore/`): Strict package-manager preservation (never silently switches APT → Flatpak), architecture & distro checks, dry-run mode, explicit confirmation gate, non-destructive config restore, safe cancellation, and post-restore verification.
- **SQLite State Recovery** (`engine/database/sqlite.py`): Operations, events, local backup index, update history, recovery points, and automatic transition of stale `running` operations to `interrupted` on restart.

## Protocol v1 Example

Request:
```json
{"protocolVersion": 1, "requestId": "req-1", "action": "scan_applications", "payload": {"limit": 50}}
```

Response:
```json
{"protocolVersion": 1, "requestId": "req-1", "status": "success", "data": {...}, "error": null}
```

## Running

```bash
# Stdio sidecar mode (Tauri v2)
PYTHONPATH=. python3 -m engine.main --stdio

# Secure Unix domain socket mode (chmod 0600)
PYTHONPATH=. python3 -m engine.main --socket /run/user/$(id -u)/pakto-engine.sock

# Run unit tests
pytest
```

## Tauri v2 Sidecar Integration

Point `src-tauri/src/lib.rs` to launch `pakto-engine/scripts/run_sidecar.sh --stdio` (or a PyInstaller-bundled binary named `pakto-engine-<target-triple>` in `src-tauri/binaries/` declared under `bundle.externalBin` in `tauri.conf.json`). Forward frontend calls as Protocol v1 JSON lines (`protocolVersion`, `requestId`, `action`, `payload`) and emit incoming `"type": "event"` lines to `pakto://engine-event`.
