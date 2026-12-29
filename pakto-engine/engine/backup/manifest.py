"""Portable, versioned Pydantic backup manifest schema."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field

MANIFEST_VERSION = 1


class ArchiveReference(BaseModel):
    filename: str
    encrypted: bool = True
    algorithm: str = "AES-256-GCM"
    sizeBytes: int
    checksumSha256: str
    objectKey: str | None = None


class ConfigBackupItem(BaseModel):
    id: str
    label: str
    sourcePath: str
    sizeBytes: int
    checksumSha256: str
    mode: str = "0600"


class BackupManifest(BaseModel):
    manifestVersion: int = MANIFEST_VERSION
    backupId: str
    name: str
    createdAt: str
    device: dict[str, Any]
    distribution: dict[str, Any]
    architecture: str
    applications: list[dict[str, Any]] = Field(default_factory=list)
    runtimes: dict[str, Any] = Field(default_factory=dict)
    environments: dict[str, Any] = Field(default_factory=dict)
    projects: list[dict[str, Any]] = Field(default_factory=list)
    configurations: list[ConfigBackupItem] = Field(default_factory=list)
    exclusions: list[str] = Field(default_factory=list)
    archives: list[ArchiveReference] = Field(default_factory=list)
    checksumSha256: str = ""
