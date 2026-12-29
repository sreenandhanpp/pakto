"""Unified long-running operation lifecycle manager persisted in SQLite."""

from __future__ import annotations

import threading
import uuid
from dataclasses import dataclass, field
from typing import Any

from engine.core.event_manager import EventManager
from engine.database.sqlite import EngineDatabase, utc_now_iso
from engine.security.secrets import redact_secrets


class OperationCancelledError(RuntimeError):
    """Raised cooperatively when a cancellable operation checks its cancel token."""


@dataclass
class OperationHandle:
    operation_id: str
    op_type: str
    cancellable: bool
    cancel_event: threading.Event = field(default_factory=threading.Event)

    def check_cancelled(self) -> None:
        if self.cancellable and self.cancel_event.is_set():
            raise OperationCancelledError(f"Operation {self.operation_id} cancelled")


class OperationManager:
    def __init__(self, db: EngineDatabase, events: EventManager) -> None:
        self.db = db
        self.events = events
        self._handles: dict[str, OperationHandle] = {}
        self._lock = threading.Lock()
        self.db.mark_interrupted_operations()

    def start(
        self,
        op_type: str,
        *,
        operation_id: str | None = None,
        cancellable: bool = True,
        message: str = "Started",
        metadata: dict[str, Any] | None = None,
    ) -> OperationHandle:
        op_id = operation_id or f"op_{uuid.uuid4().hex[:12]}"
        handle = OperationHandle(operation_id=op_id, op_type=op_type, cancellable=cancellable)
        with self._lock:
            self._handles[op_id] = handle

        record = {
            "operationId": op_id,
            "type": op_type,
            "status": "running",
            "progress": 0.0,
            "stage": "starting",
            "message": redact_secrets(message),
            "startedAt": utc_now_iso(),
            "completedAt": None,
            "cancellable": cancellable,
            "metadata": metadata or {},
        }
        self.db.upsert_operation(record)
        self.events.emit(
            event_type="operation_status",
            operation_id=op_id,
            stage="starting",
            progress=0.0,
            message=message,
            data={"type": op_type, "status": "running", "cancellable": cancellable},
        )
        return handle

    def update(
        self,
        handle: OperationHandle,
        *,
        stage: str,
        progress: float,
        message: str,
        data: dict[str, Any] | None = None,
        cancellable: bool | None = None,
    ) -> None:
        if cancellable is not None:
            handle.cancellable = cancellable
        op = self.db.get_operation(handle.operation_id)
        if not op:
            return
        op["stage"] = stage
        op["progress"] = max(0.0, min(100.0, round(float(progress), 1)))
        op["message"] = redact_secrets(message)
        op["cancellable"] = handle.cancellable
        self.db.upsert_operation(op)
        self.db.record_event(handle.operation_id, stage, op["progress"], op["message"], data)
        self.events.emit(
            event_type="progress",
            operation_id=handle.operation_id,
            stage=stage,
            progress=op["progress"],
            message=op["message"],
            data=data,
        )

    def complete(self, handle: OperationHandle, result: Any = None, message: str = "Completed") -> None:
        op = self.db.get_operation(handle.operation_id)
        if op:
            op["status"] = "completed"
            op["progress"] = 100.0
            op["stage"] = "completed"
            op["message"] = redact_secrets(message)
            op["completedAt"] = utc_now_iso()
            op["result"] = result
            self.db.upsert_operation(op)
        with self._lock:
            self._handles.pop(handle.operation_id, None)
        self.events.emit(
            event_type="operation_status",
            operation_id=handle.operation_id,
            stage="completed",
            progress=100.0,
            message=message,
            data={"status": "completed"},
        )

    def fail(self, handle: OperationHandle, code: str, message: str) -> None:
        safe_msg = redact_secrets(message)
        op = self.db.get_operation(handle.operation_id)
        if op:
            op["status"] = "failed"
            op["stage"] = "failed"
            op["completedAt"] = utc_now_iso()
            op["errorCode"] = code
            op["errorMessage"] = safe_msg
            op["message"] = safe_msg
            self.db.upsert_operation(op)
        with self._lock:
            self._handles.pop(handle.operation_id, None)
        self.events.emit(
            event_type="error",
            operation_id=handle.operation_id,
            stage="failed",
            progress=op["progress"] if op else 0.0,
            message=safe_msg,
            data={"status": "failed", "errorCode": code},
        )

    def cancel_finished(self, handle: OperationHandle, message: str = "Operation cancelled safely") -> None:
        op = self.db.get_operation(handle.operation_id)
        if op:
            op["status"] = "cancelled"
            op["stage"] = "cancelled"
            op["completedAt"] = utc_now_iso()
            op["message"] = message
            self.db.upsert_operation(op)
        with self._lock:
            self._handles.pop(handle.operation_id, None)
        self.events.emit(
            event_type="operation_status",
            operation_id=handle.operation_id,
            stage="cancelled",
            progress=op["progress"] if op else 0.0,
            message=message,
            data={"status": "cancelled"},
        )

    def request_cancel(self, operation_id: str) -> dict[str, Any]:
        with self._lock:
            handle = self._handles.get(operation_id)
        if not handle:
            return {"cancelled": False, "reason": "Operation not active"}
        if not handle.cancellable:
            return {
                "cancelled": False,
                "reason": "Current stage cannot be safely interrupted (e.g. native package manager commit)",
            }
        handle.cancel_event.set()
        op = self.db.get_operation(operation_id)
        if op:
            op["status"] = "cancelling"
            self.db.upsert_operation(op)
        return {"cancelled": True, "operationId": operation_id}

    def list_history(self, limit: int = 50, op_type: str | None = None) -> list[dict[str, Any]]:
        return self.db.list_operations(limit=limit, op_type=op_type)

    def get(self, operation_id: str) -> dict[str, Any] | None:
        return self.db.get_operation(operation_id)
