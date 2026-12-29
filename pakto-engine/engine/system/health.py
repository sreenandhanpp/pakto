"""System health summary aggregating hardware, package managers, and local backups."""

from __future__ import annotations

from typing import Any

from engine.database.sqlite import EngineDatabase, utc_now_iso
from engine.system.detector import SystemDetector


class SystemHealthMonitor:
    def __init__(self, detector: SystemDetector, db: EngineDatabase) -> None:
        self.detector = detector
        self.db = db

    def summary(
        self,
        *,
        manager_statuses: list[dict[str, Any]] | None = None,
        pending_updates_count: int = 0,
    ) -> dict[str, Any]:
        sys_info = self.detector.detect()
        backups = self.db.list_local_backups()
        failed_ops = [op for op in self.db.list_operations(limit=25) if op["status"] == "failed"]

        return {
            "system": sys_info.model_dump(),
            "packageManagers": manager_statuses or [],
            "installedPackageCount": sum(m.get("packageCount", 0) for m in (manager_statuses or [])),
            "pendingUpdatesCount": pending_updates_count,
            "backupHealth": {
                "localBackupCount": len(backups),
                "lastBackupAt": backups[0]["createdAt"] if backups else None,
                "totalLocalBytes": sum(b["sizeBytes"] for b in backups),
                "status": "healthy" if backups else "needs_backup",
            },
            "recentErrors": [
                {
                    "operationId": op["operationId"],
                    "type": op["type"],
                    "errorCode": op["errorCode"],
                    "message": op["errorMessage"],
                    "completedAt": op["completedAt"],
                }
                for op in failed_ops[:10]
            ],
            "collectedAt": utc_now_iso(),
        }
