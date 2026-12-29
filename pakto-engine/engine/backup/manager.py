"""Backup orchestrator: scan -> manifest -> archive -> encrypt -> SQLite -> optional cloud upload."""

from __future__ import annotations

import hashlib
import json
import os
import tempfile
import uuid
from pathlib import Path
from typing import Any

from engine.applications.scanner import ApplicationScanner
from engine.backup.archive import create_config_archive
from engine.backup.encryption import encrypt_file
from engine.backup.manifest import ArchiveReference, BackupManifest
from engine.backup.uploader import BackupUploader
from engine.core.operation_manager import OperationCancelledError, OperationManager
from engine.database.sqlite import EngineDatabase, utc_now_iso
from engine.environments.java import JavaEnvironmentManager
from engine.environments.node import NodeEnvironmentManager
from engine.environments.project_detector import ProjectDetector
from engine.environments.python import PythonEnvironmentManager
from engine.security.secrets import DEFAULT_SENSITIVE_EXCLUSIONS
from engine.system.detector import SystemDetector


class BackupManager:
    def __init__(
        self,
        *,
        detector: SystemDetector,
        scanner: ApplicationScanner,
        node_mgr: NodeEnvironmentManager,
        python_mgr: PythonEnvironmentManager,
        java_mgr: JavaEnvironmentManager,
        project_detector: ProjectDetector,
        db: EngineDatabase,
        operations: OperationManager,
        backup_dir: Path | None = None,
    ) -> None:
        self.detector = detector
        self.scanner = scanner
        self.node_mgr = node_mgr
        self.python_mgr = python_mgr
        self.java_mgr = java_mgr
        self.project_detector = project_detector
        self.db = db
        self.operations = operations
        self.backup_dir = backup_dir or (db.path.parent / "backups")

    def create_backup(
        self,
        *,
        name: str,
        selected_configs: list[str] | None = None,
        extra_exclusions: list[str] | None = None,
        encryption_passphrase: str | None = None,
        include_apps: bool = True,
        include_runtimes: bool = True,
        uploader: BackupUploader | None = None,
        operation_id: str | None = None,
    ) -> dict[str, Any]:
        handle = self.operations.start(
            "backup",
            operation_id=operation_id,
            cancellable=True,
            message=f"Starting backup '{name}'",
        )
        try:
            self.backup_dir.mkdir(parents=True, exist_ok=True)
            backup_id = f"bkp_{uuid.uuid4().hex[:12]}"
            exclusions = list(dict.fromkeys([*DEFAULT_SENSITIVE_EXCLUSIONS, *(extra_exclusions or [])]))

            self.operations.update(handle, stage="detecting_system", progress=10, message="Collecting host metadata")
            sys_info = self.detector.detect()
            handle.check_cancelled()

            apps_list: list[dict[str, Any]] = []
            if include_apps:
                self.operations.update(handle, stage="scanning_applications", progress=30, message="Scanning installed applications")
                apps_list = self.scanner.scan()["applications"]
            handle.check_cancelled()

            runtimes: dict[str, Any] = {}
            projects: list[dict[str, Any]] = []
            env_count = 0
            if include_runtimes:
                self.operations.update(handle, stage="scanning_environments", progress=55, message="Detecting Node.js, Python & Java environments")
                projects = self.project_detector.detect_all()
                node_info = self.node_mgr.detect(projects)
                py_info = self.python_mgr.detect(projects)
                java_info = self.java_mgr.detect(projects)
                runtimes = {"node": node_info, "python": py_info, "java": java_info}
                env_count = (
                    len(node_info["installedVersions"])
                    + len(py_info["virtualEnvironments"])
                    + len(java_info["installations"])
                )
            handle.check_cancelled()

            config_items = []
            archive_refs: list[ArchiveReference] = []
            final_archive_path: Path | None = None

            if selected_configs:
                self.operations.update(handle, stage="archiving_configs", progress=72, message="Packaging selected configuration files")
                with tempfile.TemporaryDirectory(prefix="pakto_bkp_") as tmp:
                    tmp_tar = Path(tmp) / f"{backup_id}.configs.tar.gz"
                    config_items, tar_sha, tar_size = create_config_archive(
                        tmp_tar,
                        selected_configs,
                        extra_exclusions=exclusions,
                    )
                    if encryption_passphrase:
                        self.operations.update(handle, stage="encrypting_archive", progress=82, message="Encrypting archive with AES-256-GCM")
                        final_archive_path = self.backup_dir / f"{backup_id}.configs.tar.gz.enc"
                        encrypt_file(tmp_tar, final_archive_path, encryption_passphrase)
                        enc_sha = hashlib.sha256(final_archive_path.read_bytes()).hexdigest()
                        archive_refs.append(
                            ArchiveReference(
                                filename=final_archive_path.name,
                                encrypted=True,
                                algorithm="AES-256-GCM",
                                sizeBytes=final_archive_path.stat().st_size,
                                checksumSha256=enc_sha,
                            )
                        )
                    else:
                        final_archive_path = self.backup_dir / f"{backup_id}.configs.tar.gz"
                        final_archive_path.write_bytes(tmp_tar.read_bytes())
                        os.chmod(final_archive_path, 0o600)
                        archive_refs.append(
                            ArchiveReference(
                                filename=final_archive_path.name,
                                encrypted=False,
                                algorithm="none",
                                sizeBytes=tar_size,
                                checksumSha256=tar_sha,
                            )
                        )

            manifest = BackupManifest(
                backupId=backup_id,
                name=name,
                createdAt=utc_now_iso(),
                device={"hostname": sys_info.hostname},
                distribution={
                    "id": sys_info.distroId,
                    "name": sys_info.distroName,
                    "version": sys_info.distroVersion,
                    "like": sys_info.distroLike,
                },
                architecture=sys_info.architecture,
                applications=apps_list,
                runtimes=runtimes,
                environments={"count": env_count},
                projects=projects,
                configurations=config_items,
                exclusions=exclusions,
                archives=archive_refs,
            )
            payload_json = manifest.model_dump_json(indent=2)
            checksum = hashlib.sha256(payload_json.encode("utf-8")).hexdigest()
            manifest = manifest.model_copy(update={"checksumSha256": checksum})

            manifest_path = self.backup_dir / f"{backup_id}.manifest.json"
            final_json = manifest.model_dump_json(indent=2)
            manifest_path.write_text(final_json, encoding="utf-8")
            os.chmod(manifest_path, 0o600)

            cloud_synced = False
            cloud_error: str | None = None
            if uploader:
                self.operations.update(handle, stage="uploading_cloud", progress=92, message="Uploading backup to Pakto Cloud")
                try:
                    uploader.upload_backup(manifest.model_dump(), final_archive_path)
                    cloud_synced = True
                except Exception as exc:
                    cloud_error = str(exc)

            self.db.record_local_backup({
                "backupId": backup_id,
                "name": name,
                "manifestPath": str(manifest_path),
                "archivePath": str(final_archive_path) if final_archive_path else None,
                "checksumSha256": checksum,
                "sizeBytes": len(final_json.encode("utf-8")) + (final_archive_path.stat().st_size if final_archive_path else 0),
                "appCount": len(apps_list),
                "environmentCount": env_count,
                "createdAt": manifest.createdAt,
                "cloudSynced": cloud_synced,
            })

            result = {
                "manifest": manifest.model_dump(),
                "manifestPath": str(manifest_path),
                "archivePath": str(final_archive_path) if final_archive_path else None,
                "localStatus": "saved",
                "cloudSynced": cloud_synced,
                "cloudError": cloud_error,
            }
            self.operations.complete(handle, result=result, message=f"Backup '{name}' saved ({len(apps_list)} apps)")
            return result
        except OperationCancelledError:
            self.operations.cancel_finished(handle, "Backup cancelled safely")
            return {"operationId": handle.operation_id, "status": "cancelled"}
        except Exception as exc:
            self.operations.fail(handle, "BACKUP_FAILED", str(exc))
            raise

    def list_local(self) -> list[dict[str, Any]]:
        return self.db.list_local_backups()

    def load_manifest(self, backup_id: str) -> dict[str, Any]:
        for entry in self.db.list_local_backups():
            if entry["backupId"] == backup_id:
                return json.loads(Path(entry["manifestPath"]).read_text(encoding="utf-8"))
        raise FileNotFoundError(f"Local backup not found: {backup_id}")

    def delete_local(self, backup_id: str) -> dict[str, Any]:
        for entry in self.db.list_local_backups():
            if entry["backupId"] == backup_id:
                Path(entry["manifestPath"]).unlink(missing_ok=True)
                if entry.get("archivePath"):
                    Path(entry["archivePath"]).unlink(missing_ok=True)
                self.db.delete_local_backup(backup_id)
                return {"deleted": True, "backupId": backup_id}
        raise FileNotFoundError(f"Local backup not found: {backup_id}")
