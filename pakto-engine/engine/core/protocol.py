"""Versioned JSON IPC message protocol (Protocol v1) validated with Pydantic."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

PROTOCOL_VERSION = 1


class EngineErrorPayload(BaseModel):
    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)


class EngineRequest(BaseModel):
    protocolVersion: int = Field(default=PROTOCOL_VERSION, ge=1, le=1)
    requestId: str = Field(min_length=1)
    action: str = Field(min_length=1)
    payload: dict[str, Any] = Field(default_factory=dict)


class EngineResponse(BaseModel):
    protocolVersion: int = PROTOCOL_VERSION
    requestId: str
    status: Literal["success", "error"]
    data: Any = None
    error: EngineErrorPayload | None = None

    @classmethod
    def ok(cls, request_id: str, data: Any = None) -> "EngineResponse":
        return cls(requestId=request_id, status="success", data=data, error=None)

    @classmethod
    def fail(
        cls, request_id: str, code: str, message: str, details: dict[str, Any] | None = None
    ) -> "EngineResponse":
        return cls(
            requestId=request_id,
            status="error",
            data=None,
            error=EngineErrorPayload(code=code, message=message, details=details or {}),
        )


class EngineEvent(BaseModel):
    protocolVersion: int = PROTOCOL_VERSION
    type: Literal["event"] = "event"
    event: Literal["progress", "operation_status", "error", "log", "ready"] = "progress"
    operationId: str | None = None
    timestamp: str
    stage: str
    progress: float = Field(default=0.0, ge=0.0, le=100.0)
    message: str
    data: dict[str, Any] = Field(default_factory=dict)
