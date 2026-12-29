"""Direct pre-signed URL upload/download helper for Cloudflare R2 (zero R2 secrets locally)."""

from __future__ import annotations

import hashlib
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from engine.security.secrets import redact_secrets


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


class PresignedStorageClient:
    """Uploads/downloads archives using backend-issued pre-signed URLs."""

    def upload_file(
        self,
        presigned_url: str,
        file_path: Path,
        content_type: str = "application/octet-stream",
        timeout: int = 120,
    ) -> dict[str, Any]:
        data = file_path.read_bytes()
        req = urllib.request.Request(
            presigned_url,
            data=data,
            method="PUT",
            headers={"Content-Type": content_type, "Content-Length": str(len(data))},
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return {"ok": 200 <= resp.status < 300, "status": resp.status, "bytes": len(data)}
        except urllib.error.HTTPError as exc:
            raise RuntimeError(f"Storage upload failed (HTTP {exc.code}): {redact_secrets(str(exc))}") from exc
        except urllib.error.URLError as exc:
            raise RuntimeError(f"Storage upload network error: {redact_secrets(str(exc.reason))}") from exc

    def download_file(
        self,
        presigned_url: str,
        destination: Path,
        expected_sha256: str | None = None,
        timeout: int = 120,
    ) -> dict[str, Any]:
        destination.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(presigned_url, method="GET")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                with destination.open("wb") as handle:
                    while True:
                        chunk = resp.read(1024 * 1024)
                        if not chunk:
                            break
                        handle.write(chunk)
        except urllib.error.HTTPError as exc:
            raise RuntimeError(f"Storage download failed (HTTP {exc.code})") from exc
        except urllib.error.URLError as exc:
            raise RuntimeError(f"Storage download network error: {redact_secrets(str(exc.reason))}") from exc

        actual_sha = sha256_file(destination)
        if expected_sha256 and actual_sha.lower() != expected_sha256.lower():
            destination.unlink(missing_ok=True)
            raise ValueError(
                f"Checksum mismatch after download: expected {expected_sha256}, got {actual_sha}"
            )
        return {
            "ok": True,
            "path": str(destination),
            "sizeBytes": destination.stat().st_size,
            "checksumSha256": actual_sha,
        }
