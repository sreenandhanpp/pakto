"""Comprehensive unit & integration-style tests for Pakto Local Linux Engine."""

from __future__ import annotations

import io
import json
import tarfile
from pathlib import Path
from typing import Any

import pytest

from engine.applications.duplicate_detector import DuplicateDetector
from engine.applications.managers.apt import AptManager
from engine.applications.managers.base import BasePackageManager
from engine.applications.normalizer import (
    ApplicationRecord,
    ManagerOperationResult,
    OperationPreview,
    UpdateCandidate,
)
from engine.applications.scanner import ApplicationScanner
from engine.backup.archive import create_config_archive, extract_config_archive
from engine.backup.encryption import decrypt_bytes, decrypt_file, encrypt_bytes, encrypt_file
from engine.backup.manager import BackupManager
from engine.backup.uploader import BackupUploader
from engine.core.event_manager import EventManager
from engine.core.operation_manager import OperationManager
from engine.database.sqlite import EngineDatabase
from engine.environments.java import JavaEnvironmentManager
from engine.environments.node import NodeEnvironmentManager
from engine.environments.project_detector import ProjectDetector
from engine.environments.python import PythonEnvironmentManager
from engine.main import PaktoEngine
from engine.restore.manager import RestoreManager
from engine.restore.planner import RestorePlanner
from engine.security.permissions import SafeCommandRunner
from engine.security.secrets import is_sensitive_path, redact_secrets
from engine.security.validator import (
    ValidationError,
    validate_binary,
    validate_package_identifier,
    validate_safe_archive_member,
)
from engine.system.detector import SystemDetector
from engine.updates.manager import UpdateManager


class FakePackageManager(BasePackageManager):
    def __init__(
        self,
        manager_id: str,
        display_name: str,
        *,
        available: bool = True,
        apps: list[ApplicationRecord] | None = None,
        updates: list[UpdateCandidate] | None = None,
        fail_install: set[str] | None = None,
    ) -> None:
        super().__init__()
        self.manager_id = manager_id  # type: ignore[assignment]
        self.display_name = display_name
        self._available = available
        self._apps = {a.packageIdentifier: a for a in (apps or [])}
        self._updates = updates or []
        self._fail_install = fail_install or set()

    def is_available(self) -> bool:
        return self._available

    def list_installed(self) -> list[ApplicationRecord]:
        return list(self._apps.values()) if self._available else []

    def check_updates(self) -> list[UpdateCandidate]:
        return list(self._updates) if self._available else []

    def get_details(self, package_identifier: str) -> ApplicationRecord | None:
        return self._apps.get(package_identifier)

    def preview(self, action: str, package_identifier: str, version: str | None = None) -> OperationPreview:
        return OperationPreview(
            action=action,  # type: ignore[arg-type]
            packageManager=self.manager_id,
            packageIdentifier=package_identifier,
            requestedVersion=version,
            available=self._available,
            requiresElevation=self.manager_id in {"apt", "snap"},
        )

    def install(self, package_identifier: str, *, version: str | None = None, authorized: bool = False) -> ManagerOperationResult:
        if package_identifier in self._fail_install:
            return ManagerOperationResult(
                ok=False,
                action="install",
                packageManager=self.manager_id,
                packageIdentifier=package_identifier,
                errorCode="MOCK_INSTALL_ERROR",
                errorMessage="Simulated package install failure",
            )
        app = ApplicationRecord(
            name=package_identifier,
            packageIdentifier=package_identifier,
            version=version or "1.0.0",
            packageManager=self.manager_id,
            architecture="x86_64",
        )
        self._apps[package_identifier] = app
        return ManagerOperationResult(
            ok=True,
            action="install",
            packageManager=self.manager_id,
            packageIdentifier=package_identifier,
            version=app.version,
            verified=True,
        )

    def uninstall(self, package_identifier: str, *, authorized: bool = False) -> ManagerOperationResult:
        existed = self._apps.pop(package_identifier, None) is not None
        return ManagerOperationResult(
            ok=existed,
            action="uninstall",
            packageManager=self.manager_id,
            packageIdentifier=package_identifier,
            verified=not existed or package_identifier not in self._apps,
        )

    def update(self, package_identifier: str, *, authorized: bool = False) -> ManagerOperationResult:
        if package_identifier not in self._apps:
            return ManagerOperationResult(
                ok=False,
                action="update",
                packageManager=self.manager_id,
                packageIdentifier=package_identifier,
                errorCode="NOT_INSTALLED",
                errorMessage="Package not installed",
            )
        app = self._apps[package_identifier].model_copy(update={"version": "2.0.0"})
        self._apps[package_identifier] = app
        return ManagerOperationResult(
            ok=True,
            action="update",
            packageManager=self.manager_id,
            packageIdentifier=package_identifier,
            version="2.0.0",
            verified=True,
        )


def test_security_validators_and_redaction(tmp_path: Path) -> None:
    assert validate_package_identifier("apt", "curl") == "curl"
    assert validate_package_identifier("flatpak", "org.mozilla.firefox") == "org.mozilla.firefox"
    with pytest.raises(ValidationError):
        validate_package_identifier("apt", "--assume-yes; rm -rf /")
    with pytest.raises(ValidationError):
        validate_package_identifier("snap", "Bad_Name!")
    with pytest.raises(ValidationError):
        validate_binary("bash")

    with pytest.raises(ValidationError):
        validate_safe_archive_member("../../etc/passwd", tmp_path)
    with pytest.raises(ValidationError):
        validate_safe_archive_member("/etc/shadow", tmp_path)

    assert is_sensitive_path("/home/user/.ssh/id_rsa")
    assert is_sensitive_path("/home/user/project/.env")
    assert not is_sensitive_path("/home/user/.gitconfig")

    redacted = redact_secrets("Authorization: Bearer abcdef123456 password=supersecret")
    assert "abcdef123456" not in redacted
    assert "supersecret" not in redacted
    assert "[REDACTED]" in redacted


def test_duplicate_detection_cross_manager() -> None:
    apps = [
        ApplicationRecord(name="Firefox", packageIdentifier="firefox", version="125.0", packageManager="apt", architecture="amd64"),
        ApplicationRecord(name="Firefox", packageIdentifier="org.mozilla.firefox", version="125.0", packageManager="flatpak", architecture="x86_64"),
        ApplicationRecord(name="ripgrep", packageIdentifier="ripgrep", version="14.1", packageManager="apt", architecture="amd64"),
    ]
    enriched, groups = DuplicateDetector().detect(apps)
    assert len(groups) == 1
    assert set(groups[0]["managers"]) == {"apt", "flatpak"}
    assert len(enriched) == 3  # Never removes duplicates automatically


def test_apt_manager_denies_unauthorized_escalation() -> None:
    mgr = AptManager(runner=SafeCommandRunner())
    res = mgr.install("curl", authorized=False)
    assert not res.ok
    assert res.errorCode in {"PERMISSION_DENIED", "APT_INSTALL_FAILED"}


def test_encryption_and_safe_archive_roundtrip(tmp_path: Path) -> None:
    secret_data = b"pakto-backup-archive-contents"
    enc = encrypt_bytes(secret_data, "strong-passphrase")
    assert enc != secret_data
    assert decrypt_bytes(enc, "strong-passphrase") == secret_data
    with pytest.raises(Exception):
        decrypt_bytes(enc, "wrong-passphrase")

    cfg = tmp_path / ".gitconfig"
    cfg.write_text("[user]\nname = Test\npassword = should_be_stripped\n", encoding="utf-8")
    sensitive = tmp_path / ".env"
    sensitive.write_text("SECRET=123\n", encoding="utf-8")

    tar_path = tmp_path / "cfg.tar.gz"
    items, _, _ = create_config_archive(tar_path, [str(cfg), str(sensitive)])
    assert len(items) == 1
    assert items[0].label == ".gitconfig"

    enc_path = tmp_path / "cfg.tar.gz.enc"
    encrypt_file(tar_path, enc_path, "pw123")
    dec_path = tmp_path / "dec.tar.gz"
    decrypt_file(enc_path, dec_path, "pw123")

    dest = tmp_path / "out"
    res = extract_config_archive(dec_path, dest, overwrite_existing=False)
    assert len(res["restored"]) == 1
    restored_text = Path(res["restored"][0]).read_text(encoding="utf-8")
    assert "should_be_stripped" not in restored_text

    # Second extract without overwrite skips existing config
    res2 = extract_config_archive(dec_path, dest, overwrite_existing=False)
    assert len(res2["restored"]) == 0
    assert len(res2["skipped"]) == 1


def test_archive_rejects_path_traversal(tmp_path: Path) -> None:
    evil_tar = tmp_path / "evil.tar.gz"
    with tarfile.open(evil_tar, "w:gz") as tar:
        info = tarfile.TarInfo(name="../escape.txt")
        data = b"pwned"
        info.size = len(data)
        tar.addfile(info, io.BytesIO(data))

    with pytest.raises(ValidationError):
        extract_config_archive(evil_tar, tmp_path / "safe_root")


def test_update_manager_and_sqlite_history(tmp_path: Path) -> None:
    db = EngineDatabase(tmp_path / "engine.db")
    events = EventManager()
    ops = OperationManager(db, events)
    apt = FakePackageManager(
        "apt",
        "APT",
        apps=[ApplicationRecord(name="curl", packageIdentifier="curl", version="8.0", packageManager="apt")],
        updates=[UpdateCandidate(name="curl", packageIdentifier="curl", packageManager="apt", currentVersion="8.0", candidateVersion="2.0.0")],
    )
    scanner = ApplicationScanner(managers={"apt": apt})
    updater = UpdateManager(scanner, db, ops, recovery_dir=tmp_path / "rp")

    avail = updater.check_updates()
    assert avail["count"] == 1
    report = updater.apply_updates(authorized=True)
    assert len(report["completed"]) == 1
    assert len(updater.history()) == 1
    db.close()


def test_backup_upload_and_presigned_storage(tmp_path: Path) -> None:
    db = EngineDatabase(tmp_path / "engine.db")
    events = EventManager()
    ops = OperationManager(db, events)
    apt = FakePackageManager(
        "apt",
        "APT",
        apps=[ApplicationRecord(name="git", packageIdentifier="git", version="2.43", packageManager="apt")],
    )
    scanner = ApplicationScanner(managers={"apt": apt})

    class StubCloudApi:
        def __init__(self) -> None:
            self.committed: dict[str, Any] | None = None

        def request_upload_url(self, **kwargs: Any) -> dict[str, Any]:
            return {"upload_url": "https://r2.example/presigned", "object_key": f"backups/{kwargs['filename']}"}

        def commit_backup_manifest(self, manifest: dict[str, Any], object_key: str | None = None) -> dict[str, Any]:
            self.committed = {"manifest": manifest, "objectKey": object_key}
            return self.committed

    class StubStorage:
        def __init__(self) -> None:
            self.uploaded = 0

        def upload_file(self, url: str, path: Path) -> dict[str, Any]:
            assert url == "https://r2.example/presigned"
            self.uploaded += 1
            return {"ok": True, "bytes": path.stat().st_size}

    cfg = tmp_path / "sample.conf"
    cfg.write_text("theme=light\n", encoding="utf-8")

    cloud = StubCloudApi()
    storage = StubStorage()
    uploader = BackupUploader(cloud, storage)  # type: ignore[arg-type]

    bm = BackupManager(
        detector=SystemDetector(),
        scanner=scanner,
        node_mgr=NodeEnvironmentManager(),
        python_mgr=PythonEnvironmentManager(),
        java_mgr=JavaEnvironmentManager(),
        project_detector=ProjectDetector(roots=[tmp_path]),
        db=db,
        operations=ops,
        backup_dir=tmp_path / "backups",
    )
    result = bm.create_backup(
        name="VM Snapshot",
        selected_configs=[str(cfg)],
        encryption_passphrase="pw",
        include_runtimes=False,
        uploader=uploader,
    )
    assert result["cloudSynced"] is True
    assert storage.uploaded == 1
    assert cloud.committed is not None
    assert len(bm.list_local()) == 1
    db.close()


def test_restore_planner_and_staged_execution(tmp_path: Path) -> None:
    db = EngineDatabase(tmp_path / "engine.db")
    events = EventManager()
    ops = OperationManager(db, events)

    host_arch = SystemDetector().detect().architecture
    apt = FakePackageManager("apt", "APT", available=True, fail_install={"broken-pkg"})
    flatpak = FakePackageManager("flatpak", "Flatpak", available=False)
    scanner = ApplicationScanner(managers={"apt": apt, "flatpak": flatpak})

    planner = RestorePlanner(
        detector=SystemDetector(),
        scanner=scanner,
        node_mgr=NodeEnvironmentManager(),
        python_mgr=PythonEnvironmentManager(),
        java_mgr=JavaEnvironmentManager(),
    )
    manifest = {
        "backupId": "bkp_test",
        "name": "Clean Ubuntu Restore",
        "architecture": host_arch,
        "distribution": {"id": "ubuntu"},
        "applications": [
            {"packageManager": "apt", "packageIdentifier": "ripgrep", "name": "ripgrep", "version": "14.1", "architecture": host_arch},
            {"packageManager": "apt", "packageIdentifier": "broken-pkg", "name": "broken-pkg", "version": "1.0", "architecture": host_arch},
            {"packageManager": "flatpak", "packageIdentifier": "org.gnome.Notes", "name": "Notes", "version": "1.0", "architecture": host_arch},
        ],
        "runtimes": {},
        "configurations": [],
    }
    plan = planner.build_plan(manifest)
    # Flatpak unavailable -> never silently switched to APT
    assert len(plan["unavailableApplications"]) == 1
    assert len(plan["applicationsToInstall"]) == 2

    rm = RestoreManager(
        detector=SystemDetector(),
        scanner=scanner,
        python_mgr=PythonEnvironmentManager(),
        operations=ops,
    )
    with pytest.raises(PermissionError):
        rm.execute_plan(plan, confirmed=False)

    # Dry-run succeeds with skipped items
    dry_report = rm.execute_plan(plan, confirmed=True, dry_run=True)
    assert dry_report["status"] == "completed"
    assert len(dry_report["skippedApplications"]) == 2

    # Live run records partial failure cleanly and verifies successful installs
    live_report = rm.execute_plan(plan, confirmed=True, authorized=True, dry_run=False)
    assert live_report["status"] == "partial"
    assert len(live_report["restoredApplications"]) == 1
    assert len(live_report["failedOperations"]) == 1
    assert live_report["verification"]["allVerified"] is True
    db.close()


def test_python_project_detection_and_protocol_v1(tmp_path: Path) -> None:
    proj = tmp_path / "demo-api"
    proj.mkdir()
    (proj / "requirements.txt").write_text("fastapi>=0.110\npydantic>=2.7\n", encoding="utf-8")
    (proj / "package.json").write_text(json.dumps({"name": "demo-ui", "dependencies": {"react": "^18.3.0"}}), encoding="utf-8")

    detected = ProjectDetector(roots=[tmp_path]).detect_all()
    assert len(detected) == 1
    assert set(detected[0]["ecosystems"]) == {"node", "python"}

    py_deps = PythonEnvironmentManager().read_project_dependencies(proj)
    assert py_deps["source"] == "requirements.txt"
    assert len(py_deps["dependencies"]) == 2

    # Protocol v1 request/response check
    engine = PaktoEngine(db_path=tmp_path / "proto.db")
    resp = engine.handle_request({"protocolVersion": 1, "requestId": "req-1", "action": "ping", "payload": {}})
    assert resp.status == "success"
    assert resp.protocolVersion == 1
    assert resp.requestId == "req-1"
    bad = engine.handle_request({"protocolVersion": 99, "requestId": "req-2", "action": "ping", "payload": {}})
    assert bad.status == "error"
    assert bad.error is not None
    assert bad.error.code == "INVALID_PROTOCOL"
    engine.db.close()


def test_sqlite_recovers_interrupted_operations(tmp_path: Path) -> None:
    db_file = tmp_path / "recover.db"
    db = EngineDatabase(db_file)
    db.upsert_operation({
        "operationId": "op_stale",
        "type": "restore",
        "status": "running",
        "progress": 42.0,
        "stage": "stage_3_application_installation",
        "message": "In flight",
        "startedAt": "2026-12-29T00:00:00+00:00",
    })
    db.close()

    db2 = EngineDatabase(db_file)
    ops = OperationManager(db2, EventManager())
    recovered = ops.get("op_stale")
    assert recovered is not None
    assert recovered["status"] == "interrupted"
    db2.close()
