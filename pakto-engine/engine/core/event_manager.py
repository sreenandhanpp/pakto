"""Thread-safe event bus broadcasting structured protocol v1 events."""

from __future__ import annotations

import threading
from collections import deque
from typing import Any, Callable

from engine.core.protocol import EngineEvent
from engine.database.sqlite import utc_now_iso
from engine.security.secrets import redact_secrets

EventListener = Callable[[EngineEvent], None]


class EventManager:
    def __init__(self, history_size: int = 300) -> None:
        self._listeners: list[EventListener] = []
        self._history: deque[EngineEvent] = deque(maxlen=history_size)
        self._lock = threading.Lock()

    def subscribe(self, listener: EventListener) -> Callable[[], None]:
        with self._lock:
            self._listeners.append(listener)

        def unsubscribe() -> None:
            with self._lock:
                if listener in self._listeners:
                    self._listeners.remove(listener)

        return unsubscribe

    def emit(
        self,
        *,
        event_type: str = "progress",
        stage: str,
        message: str,
        progress: float = 0.0,
        operation_id: str | None = None,
        data: dict[str, Any] | None = None,
    ) -> EngineEvent:
        evt = EngineEvent(
            event=event_type,  # type: ignore[arg-type]
            operationId=operation_id,
            timestamp=utc_now_iso(),
            stage=stage,
            progress=max(0.0, min(100.0, round(float(progress), 1))),
            message=redact_secrets(message),
            data=data or {},
        )
        with self._lock:
            self._history.append(evt)
            listeners = list(self._listeners)
        for listener in listeners:
            try:
                listener(evt)
            except Exception:
                pass
        return evt

    def recent(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._lock:
            items = list(self._history)[-limit:]
        return [item.model_dump() for item in items]
