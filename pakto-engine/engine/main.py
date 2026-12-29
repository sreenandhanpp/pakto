"""Pakto Local Linux Engine entrypoint (Protocol v1 over stdio or 0600 Unix domain socket)."""

from __future__ import annotations

import argparse
import json
import os
import signal
import socket
import sys
import threading
from pathlib import Path
from typing import Any

from pydantic import ValidationError as PydanticValidationError

from engine import PROTOCOL_VERSION, __version__
from engine.applications.scanner import ApplicationScanner
from engine.backup.archive import discover_supported_configs
from engine.backup.manager import BackupManager
from engine.backup.uploader import BackupUploader
from engine.core.event_manager import EventManager
from engine.core.operation_manager import OperationManager
from engine.core.protocol import EngineRequest, EngineResponse
from engine.database.sqlite import EngineDatabase
from engine.environments.java import JavaEnvironmentManager
from engine.environments.node import NodeEnvironmentManager
from engine.environments.project_detector import ProjectDetector
from engine.environments.python import PythonEnvironmentManager
from engine.integrations.cloud_api import CloudApiClient
from engine.restore.manager import RestoreManager
from engine.restore.planner import RestorePlanner
from engine.security.permissions import PermissionDeniedError
from engine.security.secrets import DEFAULT_SENSITIVE_EXCLUSIONS, redact_secrets
from engine.security.validator import ValidationError
from engine.system.detector import SystemDetector
from engine.system.health import SystemHealthMonitor
from engine.updates.manager import UpdateManager


class PaktoEngine:
    """Facade wiring all local engine subsystems behind versioned Protocol v1 actions."""

    def __init__(self, db_path: Path | str | None = None) -> None:
        self.db = EngineDatabase(db_path)
        self.events = EventManager()
        self.operations = OperationManager(self.db, self.events)
        self.detector = SystemDetector()
        self.scanner = ApplicationScanner()
        self.health = SystemHealthMonitor(self.detector, self.db)
        self.updates = UpdateManager(self.scanner, self.db, self.operations)
        self.project_detector = ProjectDetector()
        self.node_mgr = NodeEnvironmentManager()
        self.python_mgr = PythonEnvironmentManager()
        self.java_mgr = JavaEnvironmentManager()
        self.backups = BackupManager(
            detector=self.detector,
            scanner=self.scanner,
            node_mgr=self.node_mgr,
            python_mgr=self.python_mgr,
            java_mgr=self.java_mgr,
            project_detector=self.project_detector,
            db=self.db,
            operations=self.operations,
        )
        self.restore_planner = RestorePlanner(
            detector=self.detector,
            scanner=self.scanner,
            node_mgr=self.node_mgr,
            python_mgr=self.python_mgr,
            java_mgr=self.java_mgr,
        )
        self.restore_mgr = RestoreManager(
            detector=self.detector,
            scanner=self.scanner,
            python_mgr=self.python_mgr,
            operations=self.operations,
        )

    def handle_request(self, raw: dict[str, Any]) -> EngineResponse:
        req_id = str(raw.get("requestId") or "unknown")
        try:
            req = EngineRequest.model_validate(raw)
        except PydanticValidationError as exc:
            return EngineResponse.fail(req_id, "INVALID_PROTOCOL", str(exc))

        try:
            data = self._dispatch(req.action, req.payload)
            return EngineResponse.ok(req.requestId, data)
        except PermissionDeniedError as exc:
            return EngineResponse.fail(req.requestId, "PERMISSION_DENIED", redact_secrets(str(exc)))
        except PermissionError as exc:
            return EngineResponse.fail(req.requestId, "PERMISSION_DENIED", redact_secrets(str(exc)))
        except ValidationError as exc:
            return EngineResponse.fail(req.requestId, "VALIDATION_ERROR", redact_secrets(str(exc)))
        except FileNotFoundError as exc:
            return EngineResponse.fail(req.requestId, "NOT_FOUND", redact_secrets(str(exc)))
        except Exception as exc:
            return EngineResponse.fail(req.requestId, "OPERATION_FAILED", redact_secrets(str(exc)))

    def _dispatch(self, action: str, payload: dict[str, Any]) -> Any:
        match action:
            case "ping":
                return {
                    "engineVersion": __version__,
                    "protocolVersion": PROTOCOL_VERSION,
                    "debianBased": self.detector.is_debian_based(),
                    "defaultExclusions": list(DEFAULT_SENSITIVE_EXCLUSIONS),
                }
            case "detect_system":
                return self.detector.to_dict()
            case "system_health":
                mgr_statuses = self.scanner.manager_statuses()
                pending = self.updates.check_updates()["count"] if payload.get("checkUpdates") else 0
                return self.health.summary(manager_statuses=mgr_statuses, pending_updates_count=pending)
            case "scan_applications":
                limit = int(payload["limit"]) if payload.get("limit") else None
                return self.scanner.scan(limit=limit)
            case "preview_package_action":
                mgr = self.scanner.get_manager(payload["packageManager"])
                return mgr.preview(
                    payload["operation"],
                    payload["packageIdentifier"],
                    payload.get("version"),
                ).model_dump()
            case "install_application":
                mgr = self.scanner.get_manager(payload["packageManager"])
                return mgr.install(
                    payload["packageIdentifier"],
                    version=payload.get("version"),
                    authorized=bool(payload.get("authorized", False)),
                ).model_dump()
            case "uninstall_application":
                mgr = self.scanner.get_manager(payload["packageManager"])
                return mgr.uninstall(
                    payload["packageIdentifier"],
                    authorized=bool(payload.get("authorized", False)),
                ).model_dump()
            case "check_updates":
                return self.updates.check_updates()
            case "preview_updates":
                return {"previews": self.updates.preview_updates(payload.get("targets", []))}
            case "apply_updates":
                return self.updates.apply_updates(
                    payload.get("targets"),
                    authorized=bool(payload.get("authorized", False)),
                    operation_id=payload.get("operationId"),
                )
            case "update_history":
                return {"history": self.updates.history(int(payload.get("limit", 100)))}
            case "detect_environments":
                projects = self.project_detector.detect_all()
                return {
                    "node": self.node_mgr.detect(projects),
                    "python": self.python_mgr.detect(projects),
                    "java": self.java_mgr.detect(projects),
                    "projects": projects,
                }
            case "create_python_venv":
                parent = Path(payload["parentDir"]) if payload.get("parentDir") else None
                return self.python_mgr.create_venv(payload["name"], parent_dir=parent)
            case "remove_python_venv":
                return self.python_mgr.remove_venv(
                    Path(payload["path"]),
                    confirmed=bool(payload.get("confirmed", False)),
                )
            case "discover_configs":
                return {"configs": discover_supported_configs(payload.get("extraExclusions"))}
            case "create_backup":
                uploader = None
                if payload.get("cloudApiUrl") and payload.get("authToken"):
                    api = CloudApiClient(payload["cloudApiUrl"], payload["authToken"])
                    uploader = BackupUploader(api)
                return self.backups.create_backup(
                    name=payload.get("name", "Pakto Backup"),
                    selected_configs=payload.get("selectedConfigs"),
                    extra_exclusions=payload.get("extraExclusions"),
                    encryption_passphrase=payload.get("encryptionPassphrase"),
                    include_apps=bool(payload.get("includeApps", True)),
                    include_runtimes=bool(payload.get("includeRuntimes", True)),
                    uploader=uploader,
                    operation_id=payload.get("operationId"),
                )
            case "list_local_backups":
                return {"backups": self.backups.list_local()}
            case "delete_local_backup":
                return self.backups.delete_local(payload["backupId"])
            case "plan_restore":
                manifest = payload.get("manifest") or self.backups.load_manifest(payload["backupId"])
                return self.restore_planner.build_plan(manifest)
            case "execute_restore":
                archive_path = Path(payload["archivePath"]) if payload.get("archivePath") else None
                cfg_root = Path(payload["restoreConfigRoot"]) if payload.get("restoreConfigRoot") else None
                return self.restore_mgr.execute_plan(
                    payload["plan"],
                    confirmed=bool(payload.get("confirmed", False)),
                    authorized=bool(payload.get("authorized", False)),
                    dry_run=bool(payload.get("dryRun", True)),
                    overwrite_configs=bool(payload.get("overwriteConfigs", False)),
                    archive_path=archive_path,
                    decryption_passphrase=payload.get("decryptionPassphrase"),
                    restore_config_root=cfg_root,
                    operation_id=payload.get("operationId"),
                )
            case "list_operations":
                return {
                    "operations": self.operations.list_history(
                        limit=int(payload.get("limit", 50)),
                        op_type=payload.get("type"),
                    )
                }
            case "get_operation":
                op = self.operations.get(payload["operationId"])
                if not op:
                    raise FileNotFoundError(f"Operation not found: {payload['operationId']}")
                return op
            case "cancel_operation":
                return self.operations.request_cancel(payload["operationId"])
            case "recent_events":
                return {"events": self.events.recent(int(payload.get("limit", 50)))}
            case _:
                raise ValidationError(f"Unknown action: {action!r}")


def run_stdio(engine: PaktoEngine) -> None:
    write_lock = threading.Lock()

    def write_line(obj: dict[str, Any]) -> None:
        with write_lock:
            sys.stdout.write(json.dumps(obj) + "\n")
            sys.stdout.flush()

    engine.events.subscribe(lambda evt: write_line(evt.model_dump()))
    engine.events.emit(
        event_type="ready",
        stage="ready",
        progress=100.0,
        message="Pakto Local Engine ready (Protocol v1)",
        data={"engineVersion": __version__, "protocolVersion": PROTOCOL_VERSION},
    )

    for line in sys.stdin:
        stripped = line.strip()
        if not stripped:
            continue
        try:
            raw = json.loads(stripped)
        except json.JSONDecodeError as exc:
            resp = EngineResponse.fail("unknown", "INVALID_JSON", str(exc))
            write_line(resp.model_dump())
            continue
        resp = engine.handle_request(raw)
        write_line(resp.model_dump())


def run_unix_socket(engine: PaktoEngine, socket_path: Path) -> None:
    """Serves Protocol v1 over a 0600-permissioned Unix domain socket (never unauth TCP/HTTP)."""
    socket_path.parent.mkdir(parents=True, exist_ok=True)
    if socket_path.exists():
        socket_path.unlink()

    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(str(socket_path))
    os.chmod(socket_path, 0o600)
    server.listen(8)

    stop_event = threading.Event()

    def _shutdown(_signum: int, _frame: Any) -> None:
        stop_event.set()
        server.close()
        socket_path.unlink(missing_ok=True)

    signal.signal(signal.SIGTERM, _shutdown)
    signal.signal(signal.SIGINT, _shutdown)

    def handle_conn(conn: socket.socket) -> None:
        lock = threading.Lock()

        def send_json(obj: dict[str, Any]) -> None:
            with lock:
                conn.sendall((json.dumps(obj) + "\n").encode("utf-8"))

        unsub = engine.events.subscribe(lambda evt: send_json(evt.model_dump()))
        try:
            buf = conn.makefile("r", encoding="utf-8")
            for line in buf:
                line = line.strip()
                if not line:
                    continue
                try:
                    raw = json.loads(line)
                    resp = engine.handle_request(raw)
                except json.JSONDecodeError as exc:
                    resp = EngineResponse.fail("unknown", "INVALID_JSON", str(exc))
                send_json(resp.model_dump())
        except OSError:
            pass
        finally:
            unsub()
            conn.close()

    while not stop_event.is_set():
        try:
            conn, _ = server.accept()
        except OSError:
            break
        t = threading.Thread(target=handle_conn, args=(conn,), daemon=True)
        t.start()


def main() -> None:
    parser = argparse.ArgumentParser(description="Pakto Local Linux Engine (Protocol v1)")
    parser.add_argument("--stdio", action="store_true", help="Serve JSONL Protocol v1 over stdin/stdout")
    parser.add_argument("--socket", type=Path, default=None, help="Serve Protocol v1 over a 0600 Unix domain socket")
    parser.add_argument("--db", type=Path, default=None, help="Override SQLite database path")
    args = parser.parse_args()

    engine = PaktoEngine(db_path=args.db)
    if args.socket:
        run_unix_socket(engine, args.socket)
    else:
        run_stdio(engine)


if __name__ == "__main__":
    main()
