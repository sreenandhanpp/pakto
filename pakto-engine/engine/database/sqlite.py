"""SQLite persistence for operations, activity history, and update logs."""

from __future__ import annotations

import json
import os
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def default_db_path() -> Path:
    data_home = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share"))
    return data_home / "pakto" / "engine.db"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class EngineDatabase:
    """Thread-safe SQLite store for recoverable local engine state."""

    def __init__(self, db_path: Path | str | None = None) -> None:
        self.path = Path(db_path) if db_path is not None else default_db_path()
        if str(self.path) != ":memory:":
            self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(str(self.path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        with self._lock:
            self._conn.executescript(
                """
                PRAGMA journal_mode=WAL;
                PRAGMA foreign_keys=ON;

                CREATE TABLE IF NOT EXISTS operations (
                    operation_id TEXT PRIMARY KEY,
                    type TEXT NOT NULL,
                    status TEXT NOT NULL,
                    progress REAL NOT NULL DEFAULT 0,
                    stage TEXT NOT NULL DEFAULT 'queued',
                    message TEXT NOT NULL DEFAULT '',
                    started_at TEXT NOT NULL,
                    completed_at TEXT,
                    cancellable INTEGER NOT NULL DEFAULT 1,
                    error_code TEXT,
                    error_message TEXT,
                    result_json TEXT,
                    metadata_json TEXT
                );

                CREATE TABLE IF NOT EXISTS operation_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    operation_id TEXT NOT NULL,
                    timestamp TEXT NOT NULL,
                    stage TEXT NOT NULL,
                    progress REAL NOT NULL,
                    message TEXT NOT NULL,
                    extra_json TEXT,
                    FOREIGN KEY (operation_id) REFERENCES operations(operation_id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS local_backups (
                    backup_id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    manifest_path TEXT NOT NULL,
                    archive_path TEXT,
                    checksum_sha256 TEXT NOT NULL,
                    size_bytes INTEGER NOT NULL,
                    app_count INTEGER NOT NULL,
                    environment_count INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    cloud_synced INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS update_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    package_manager TEXT NOT NULL,
                    package_id TEXT NOT NULL,
                    from_version TEXT,
                    to_version TEXT,
                    status TEXT NOT NULL,
                    detail TEXT
                );

                CREATE TABLE IF NOT EXISTS recovery_points (
                    id TEXT PRIMARY KEY,
                    created_at TEXT NOT NULL,
                    reason TEXT NOT NULL,
                    manifest_path TEXT NOT NULL
                );
                """
            )
            self._conn.commit()

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def upsert_operation(self, op: dict[str, Any]) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO operations (
                    operation_id, type, status, progress, stage, message,
                    started_at, completed_at, cancellable, error_code, error_message,
                    result_json, metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(operation_id) DO UPDATE SET
                    status=excluded.status,
                    progress=excluded.progress,
                    stage=excluded.stage,
                    message=excluded.message,
                    completed_at=excluded.completed_at,
                    cancellable=excluded.cancellable,
                    error_code=excluded.error_code,
                    error_message=excluded.error_message,
                    result_json=excluded.result_json,
                    metadata_json=excluded.metadata_json
                """,
                (
                    op["operationId"],
                    op["type"],
                    op["status"],
                    float(op.get("progress", 0.0)),
                    op.get("stage", "queued"),
                    op.get("message", ""),
                    op["startedAt"],
                    op.get("completedAt"),
                    1 if op.get("cancellable", True) else 0,
                    op.get("errorCode"),
                    op.get("errorMessage"),
                    json.dumps(op["result"]) if op.get("result") is not None else None,
                    json.dumps(op.get("metadata") or {}),
                ),
            )
            self._conn.commit()

    def get_operation(self, operation_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM operations WHERE operation_id = ?", (operation_id,)
            ).fetchone()
        return self._row_to_op(row) if row else None

    def list_operations(self, limit: int = 50, op_type: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            if op_type:
                rows = self._conn.execute(
                    "SELECT * FROM operations WHERE type = ? ORDER BY started_at DESC LIMIT ?",
                    (op_type, limit),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM operations ORDER BY started_at DESC LIMIT ?", (limit,)
                ).fetchall()
        return [self._row_to_op(r) for r in rows]

    def mark_interrupted_operations(self) -> int:
        """On startup, transition stale running operations to 'interrupted' for recovery."""
        with self._lock:
            cur = self._conn.execute(
                """
                UPDATE operations
                SET status = 'interrupted', completed_at = ?, error_code = 'INTERRUPTED',
                    error_message = 'Engine restarted before operation finished'
                WHERE status IN ('running', 'queued', 'cancelling')
                """,
                (utc_now_iso(),),
            )
            self._conn.commit()
            return cur.rowcount

    def record_event(
        self,
        operation_id: str,
        stage: str,
        progress: float,
        message: str,
        extra: dict[str, Any] | None = None,
    ) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO operation_events (operation_id, timestamp, stage, progress, message, extra_json)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (operation_id, utc_now_iso(), stage, progress, message, json.dumps(extra or {})),
            )
            self._conn.commit()

    def record_local_backup(self, record: dict[str, Any]) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO local_backups (
                    backup_id, name, manifest_path, archive_path, checksum_sha256,
                    size_bytes, app_count, environment_count, created_at, cloud_synced
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(backup_id) DO UPDATE SET
                    name=excluded.name,
                    archive_path=excluded.archive_path,
                    cloud_synced=excluded.cloud_synced
                """,
                (
                    record["backupId"],
                    record["name"],
                    record["manifestPath"],
                    record.get("archivePath"),
                    record["checksumSha256"],
                    int(record["sizeBytes"]),
                    int(record["appCount"]),
                    int(record["environmentCount"]),
                    record["createdAt"],
                    1 if record.get("cloudSynced") else 0,
                ),
            )
            self._conn.commit()

    def list_local_backups(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM local_backups ORDER BY created_at DESC"
            ).fetchall()
        return [
            {
                "backupId": r["backup_id"],
                "name": r["name"],
                "manifestPath": r["manifest_path"],
                "archivePath": r["archive_path"],
                "checksumSha256": r["checksum_sha256"],
                "sizeBytes": r["size_bytes"],
                "appCount": r["app_count"],
                "environmentCount": r["environment_count"],
                "createdAt": r["created_at"],
                "cloudSynced": bool(r["cloud_synced"]),
            }
            for r in rows
        ]

    def delete_local_backup(self, backup_id: str) -> None:
        with self._lock:
            self._conn.execute("DELETE FROM local_backups WHERE backup_id = ?", (backup_id,))
            self._conn.commit()

    def record_update_history(
        self,
        package_manager: str,
        package_id: str,
        from_version: str | None,
        to_version: str | None,
        status: str,
        detail: str = "",
    ) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO update_history (timestamp, package_manager, package_id, from_version, to_version, status, detail)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (utc_now_iso(), package_manager, package_id, from_version, to_version, status, detail),
            )
            self._conn.commit()

    def list_update_history(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM update_history ORDER BY timestamp DESC LIMIT ?", (limit,)
            ).fetchall()
        return [dict(r) for r in rows]

    def record_recovery_point(self, rp_id: str, reason: str, manifest_path: str) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO recovery_points (id, created_at, reason, manifest_path) VALUES (?, ?, ?, ?)",
                (rp_id, utc_now_iso(), reason, manifest_path),
            )
            self._conn.commit()

    def _row_to_op(self, row: sqlite3.Row) -> dict[str, Any]:
        return {
            "operationId": row["operation_id"],
            "type": row["type"],
            "status": row["status"],
            "progress": row["progress"],
            "stage": row["stage"],
            "message": row["message"],
            "startedAt": row["started_at"],
            "completedAt": row["completed_at"],
            "cancellable": bool(row["cancellable"]),
            "errorCode": row["error_code"],
            "errorMessage": row["error_message"],
            "result": json.loads(row["result_json"]) if row["result_json"] else None,
            "metadata": json.loads(row["metadata_json"]) if row["metadata_json"] else {},
        }
