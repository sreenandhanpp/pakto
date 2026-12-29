"""Authenticated client for the Pakto Express cloud backend using short-lived tokens."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any

from engine.security.secrets import redact_secrets


class CloudApiClient:
    """Never stores permanent credentials or R2 secrets; tokens are passed per-session."""

    def __init__(self, base_url: str, auth_token: str | None = None, timeout: int = 30) -> None:
        self.base_url = base_url.rstrip("/")
        self._auth_token = auth_token
        self.timeout = timeout

    def set_token(self, token: str | None) -> None:
        self._auth_token = token

    def _request(self, method: str, path: str, body: dict[str, Any] | None = None) -> Any:
        url = f"{self.base_url}{path}"
        headers = {"Accept": "application/json"}
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if self._auth_token:
            headers["Authorization"] = f"Bearer {self._auth_token}"

        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")
            raise RuntimeError(f"Cloud API HTTP {exc.code}: {redact_secrets(detail or str(exc))}") from exc
        except urllib.error.URLError as exc:
            raise RuntimeError(f"Cloud API unreachable: {redact_secrets(str(exc.reason))}") from exc

    def request_upload_url(
        self,
        *,
        backup_id: str,
        filename: str,
        content_type: str,
        size_bytes: int,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            "/backups/presign-upload",
            {
                "backup_id": backup_id,
                "filename": filename,
                "content_type": content_type,
                "size_bytes": size_bytes,
            },
        )

    def request_download_url(self, backup_id: str) -> dict[str, Any]:
        return self._request("GET", f"/backups/{backup_id}/presign-download")

    def commit_backup_manifest(self, manifest: dict[str, Any], object_key: str | None = None) -> Any:
        payload = {**manifest}
        if object_key:
            payload["object_key"] = object_key
        return self._request("POST", "/backups", payload)

    def fetch_backup_manifest(self, backup_id: str) -> dict[str, Any]:
        return self._request("GET", f"/backups/{backup_id}")
