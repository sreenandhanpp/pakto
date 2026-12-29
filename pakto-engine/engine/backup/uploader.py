"""Uploads backup manifests and encrypted archives to Cloudflare R2 via pre-signed URLs."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from engine.integrations.cloud_api import CloudApiClient
from engine.integrations.storage import PresignedStorageClient


class BackupUploader:
    def __init__(
        self,
        cloud_api: CloudApiClient,
        storage: PresignedStorageClient | None = None,
    ) -> None:
        self.cloud_api = cloud_api
        self.storage = storage or PresignedStorageClient()

    def upload_backup(
        self,
        manifest: dict[str, Any],
        archive_path: Path | None = None,
    ) -> dict[str, Any]:
        object_key: str | None = None
        upload_info: dict[str, Any] | None = None

        if archive_path and archive_path.exists():
            presign = self.cloud_api.request_upload_url(
                backup_id=manifest["backupId"],
                filename=archive_path.name,
                content_type="application/octet-stream",
                size_bytes=archive_path.stat().st_size,
            )
            upload_url = presign["upload_url"]
            object_key = presign.get("object_key")
            upload_info = self.storage.upload_file(upload_url, archive_path)

        committed = self.cloud_api.commit_backup_manifest(manifest, object_key=object_key)
        return {
            "cloudSynced": True,
            "objectKey": object_key,
            "upload": upload_info,
            "cloudRecord": committed,
        }
