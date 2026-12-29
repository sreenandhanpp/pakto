"""Unified Pydantic models and normalization helpers for Linux applications."""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, Field

PackageManagerType = Literal["apt", "snap", "flatpak", "appimage"]


class ApplicationRecord(BaseModel):
    name: str
    packageIdentifier: str
    version: str
    packageManager: PackageManagerType
    architecture: str = "unknown"
    installationSource: str = "repository"
    status: Literal["installed", "upgradable", "broken", "unavailable"] = "installed"
    category: str = "general"
    description: str = ""
    icon: str | None = None
    installLocation: str | None = None
    sizeBytes: int = 0
    scope: Literal["system", "user"] = "system"
    duplicateOf: list[str] = Field(default_factory=list)


class UpdateCandidate(BaseModel):
    name: str
    packageIdentifier: str
    packageManager: PackageManagerType
    currentVersion: str
    candidateVersion: str
    architecture: str = "unknown"
    additionalInstalls: list[str] = Field(default_factory=list)
    removals: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class OperationPreview(BaseModel):
    action: Literal["install", "uninstall", "update"]
    packageManager: PackageManagerType
    packageIdentifier: str
    requestedVersion: str | None = None
    available: bool
    requiresElevation: bool
    elevationMethod: str = "none"
    additionalInstalls: list[str] = Field(default_factory=list)
    removals: list[str] = Field(default_factory=list)
    upgraded: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    rawSummary: str = ""


class ManagerOperationResult(BaseModel):
    ok: bool
    action: str
    packageManager: PackageManagerType
    packageIdentifier: str
    version: str | None = None
    verified: bool = False
    errorCode: str | None = None
    errorMessage: str | None = None
    details: dict[str, Any] = Field(default_factory=dict)


def normalize_identifier_key(value: str) -> str:
    """Normalize package/display names for fuzzy duplicate matching across managers."""
    lowered = value.lower()
    # Remove common desktop reverse-DNS prefixes like org.mozilla. or com.visualstudio.
    if lowered.count(".") >= 2:
        lowered = lowered.rsplit(".", 1)[-1]
    lowered = re.sub(r"[-_](bin|desktop|app|client|ce|oss|stable)$", "", lowered)
    return re.sub(r"[^a-z0-9]+", "", lowered)
