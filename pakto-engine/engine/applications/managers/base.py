"""Abstract interface for Linux package managers (supports future dnf/pacman adapters)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

from engine.applications.normalizer import (
    ApplicationRecord,
    ManagerOperationResult,
    OperationPreview,
    PackageManagerType,
    UpdateCandidate,
)
from engine.security.permissions import SafeCommandRunner


class BasePackageManager(ABC):
    manager_id: PackageManagerType
    display_name: str
    requires_root_for_changes: bool = True

    def __init__(self, runner: SafeCommandRunner | None = None) -> None:
        self.runner = runner or SafeCommandRunner()

    @abstractmethod
    def is_available(self) -> bool: ...

    @abstractmethod
    def list_installed(self) -> list[ApplicationRecord]: ...

    @abstractmethod
    def check_updates(self) -> list[UpdateCandidate]: ...

    @abstractmethod
    def get_details(self, package_identifier: str) -> ApplicationRecord | None: ...

    @abstractmethod
    def preview(
        self,
        action: str,
        package_identifier: str,
        version: str | None = None,
    ) -> OperationPreview: ...

    @abstractmethod
    def install(
        self,
        package_identifier: str,
        *,
        version: str | None = None,
        authorized: bool = False,
    ) -> ManagerOperationResult: ...

    @abstractmethod
    def uninstall(
        self,
        package_identifier: str,
        *,
        authorized: bool = False,
    ) -> ManagerOperationResult: ...

    @abstractmethod
    def update(
        self,
        package_identifier: str,
        *,
        authorized: bool = False,
    ) -> ManagerOperationResult: ...

    def verify_installed(self, package_identifier: str) -> bool:
        return self.get_details(package_identifier) is not None

    def status_summary(self) -> dict[str, Any]:
        available = self.is_available()
        if not available:
            return {
                "id": self.manager_id,
                "name": self.display_name,
                "available": False,
                "status": "unavailable",
                "packageCount": 0,
                "detail": f"{self.display_name} CLI is not installed on this system",
            }
        apps = self.list_installed()
        return {
            "id": self.manager_id,
            "name": self.display_name,
            "available": True,
            "status": "healthy",
            "packageCount": len(apps),
            "detail": f"{len(apps)} package(s) detected via {self.display_name}",
        }
