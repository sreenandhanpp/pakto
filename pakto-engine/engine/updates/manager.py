"""Unified update checker, previewer, recovery-point creator, and applier."""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from engine.applications.normalizer import UpdateCandidate
from engine.applications.scanner import ApplicationScanner
from engine.core.operation_manager import OperationCancelledError, OperationManager
from engine.database.sqlite import EngineDatabase, utc_now_iso


class UpdateManager:
    def __init__(
        self,
        scanner: ApplicationScanner,
        db: EngineDatabase,
        operations: OperationManager,
        recovery_dir: Path | None = None,
    ) -> None:
        self.scanner = scanner
        self.db = db
        self.operations = operations
        self.recovery_dir = recovery_dir or (db.path.parent / "recovery_points")

    def check_updates(self) -> dict[str, Any]:
        updates: list[UpdateCandidate] = []
        for mgr in self.scanner.managers.values():
            if mgr.is_available():
                updates.extend(mgr.check_updates())
        return {
            "updates": [u.model_dump() for u in updates],
            "count": len(updates),
            "checkedAt": utc_now_iso(),
        }

    def preview_updates(self, targets: list[dict[str, str]]) -> list[dict[str, Any]]:
        previews: list[dict[str, Any]] = []
        for target in targets:
            mgr_id = target.get("packageManager", "")
            pkg_id = target.get("packageIdentifier", "")
            mgr = self.scanner.get_manager(mgr_id)
            previews.append(mgr.preview("update", pkg_id).model_dump())
        return previews

    def create_recovery_point(self, reason: str = "pre-update") -> dict[str, str]:
        self.recovery_dir.mkdir(parents=True, exist_ok=True)
        rp_id = f"rp_{uuid.uuid4().hex[:10]}"
        snapshot = self.scanner.scan()
        path = self.recovery_dir / f"{rp_id}.json"
        path.write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
        self.db.record_recovery_point(rp_id, reason, str(path))
        return {"id": rp_id, "manifestPath": str(path), "reason": reason}

    def apply_updates(
        self,
        targets: list[dict[str, str]] | None = None,
        *,
        authorized: bool = False,
        operation_id: str | None = None,
    ) -> dict[str, Any]:
        if targets is None:
            available = self.check_updates()["updates"]
            targets = [
                {
                    "packageManager": u["packageManager"],
                    "packageIdentifier": u["packageIdentifier"],
                    "currentVersion": u["currentVersion"],
                    "candidateVersion": u["candidateVersion"],
                }
                for u in available
            ]

        handle = self.operations.start(
            "update",
            operation_id=operation_id,
            cancellable=True,
            message=f"Preparing {len(targets)} package update(s)",
        )
        completed: list[dict[str, Any]] = []
        failed: list[dict[str, Any]] = []

        try:
            rp = self.create_recovery_point("pre-update")
            self.operations.update(
                handle,
                stage="recovery_point",
                progress=10.0,
                message=f"Created recovery snapshot {rp['id']}",
                data={"recoveryPointId": rp["id"]},
            )

            total = max(1, len(targets))
            for idx, target in enumerate(targets, start=1):
                handle.check_cancelled()
                mgr_id = target["packageManager"]
                pkg_id = target["packageIdentifier"]
                mgr = self.scanner.get_manager(mgr_id)
                self.operations.update(
                    handle,
                    stage="applying_updates",
                    progress=10.0 + (idx / total) * 85.0,
                    message=f"Updating {pkg_id} via {mgr_id.upper()}",
                    cancellable=False,  # native package transaction in flight
                    data={"currentItem": pkg_id, "completed": len(completed), "failed": len(failed)},
                )
                result = mgr.update(pkg_id, authorized=authorized)
                if result.ok:
                    completed.append(result.model_dump())
                    self.db.record_update_history(
                        mgr_id,
                        pkg_id,
                        target.get("currentVersion"),
                        result.version or target.get("candidateVersion"),
                        "success",
                        "verified" if result.verified else "updated",
                    )
                else:
                    failed.append(result.model_dump())
                    self.db.record_update_history(
                        mgr_id,
                        pkg_id,
                        target.get("currentVersion"),
                        target.get("candidateVersion"),
                        "failed",
                        result.errorMessage or result.errorCode or "update failed",
                    )
                handle.cancellable = True

            summary = {
                "operationId": handle.operation_id,
                "recoveryPointId": rp["id"],
                "completed": completed,
                "failed": failed,
                "finishedAt": utc_now_iso(),
            }
            self.operations.complete(
                handle,
                result=summary,
                message=f"Updated {len(completed)} package(s), {len(failed)} failed",
            )
            return summary
        except OperationCancelledError:
            self.operations.cancel_finished(handle, "Update operation cancelled safely between packages")
            return {"operationId": handle.operation_id, "status": "cancelled", "completed": completed, "failed": failed}
        except Exception as exc:
            self.operations.fail(handle, "UPDATE_FAILED", str(exc))
            raise

    def history(self, limit: int = 100) -> list[dict[str, Any]]:
        return self.db.list_update_history(limit=limit)
