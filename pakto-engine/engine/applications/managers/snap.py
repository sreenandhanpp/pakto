"""Snap package manager adapter."""

from __future__ import annotations

from engine.applications.managers.base import BasePackageManager
from engine.applications.normalizer import (
    ApplicationRecord,
    ManagerOperationResult,
    OperationPreview,
    UpdateCandidate,
)
from engine.security.permissions import PermissionDeniedError, check_privilege_requirement
from engine.security.validator import validate_package_identifier


class SnapManager(BasePackageManager):
    manager_id = "snap"
    display_name = "Snap"
    requires_root_for_changes = True

    def is_available(self) -> bool:
        return bool(self.runner.which("snap"))

    def list_installed(self) -> list[ApplicationRecord]:
        if not self.is_available():
            return []
        res = self.runner.run(["snap", "list"], timeout=12)
        if not res.ok:
            return []
        records: list[ApplicationRecord] = []
        for line in res.stdout.splitlines()[1:]:
            parts = line.split()
            if len(parts) < 4:
                continue
            name, ver, rev, tracking = parts[0], parts[1], parts[2], parts[3]
            publisher = parts[4] if len(parts) > 4 else ""
            records.append(
                ApplicationRecord(
                    name=name,
                    packageIdentifier=name,
                    version=ver,
                    packageManager="snap",
                    architecture="auto",
                    installationSource=f"snap:{tracking}",
                    status="installed",
                    category="snap",
                    description=f"rev {rev} ({publisher})" if publisher else f"rev {rev}",
                    installLocation=f"/snap/{name}",
                    scope="system",
                )
            )
        return records

    def check_updates(self) -> list[UpdateCandidate]:
        if not self.is_available():
            return []
        res = self.runner.run(["snap", "refresh", "--list"], timeout=15)
        if not res.ok or "All snaps up to date" in res.stdout:
            return []
        updates: list[UpdateCandidate] = []
        for line in res.stdout.splitlines()[1:]:
            parts = line.split()
            if len(parts) >= 2:
                updates.append(
                    UpdateCandidate(
                        name=parts[0],
                        packageIdentifier=parts[0],
                        packageManager="snap",
                        currentVersion="installed",
                        candidateVersion=parts[1],
                    )
                )
        return updates

    def get_details(self, package_identifier: str) -> ApplicationRecord | None:
        pkg = validate_package_identifier("snap", package_identifier)
        for app in self.list_installed():
            if app.packageIdentifier == pkg:
                return app
        return None

    def preview(self, action: str, package_identifier: str, version: str | None = None) -> OperationPreview:
        pkg = validate_package_identifier("snap", package_identifier)
        priv = check_privilege_requirement(True)
        return OperationPreview(
            action=action,  # type: ignore[arg-type]
            packageManager="snap",
            packageIdentifier=pkg,
            requestedVersion=version,
            available=self.is_available(),
            requiresElevation=bool(priv["requiresElevation"]),
            elevationMethod=str(priv["method"]),
            warnings=["Snap packages update atomically using channels; historical revisions may not be pinned."],
        )

    def install(self, package_identifier: str, *, version: str | None = None, authorized: bool = False) -> ManagerOperationResult:
        pkg = validate_package_identifier("snap", package_identifier)
        try:
            res = self.runner.run(["snap", "install", pkg], timeout=300, requires_root=True, authorized=authorized)
        except PermissionDeniedError as exc:
            return ManagerOperationResult(ok=False, action="install", packageManager="snap", packageIdentifier=pkg, errorCode="PERMISSION_DENIED", errorMessage=str(exc))
        if not res.ok:
            return ManagerOperationResult(ok=False, action="install", packageManager="snap", packageIdentifier=pkg, errorCode="SNAP_INSTALL_FAILED", errorMessage=res.stderr.strip())
        d = self.get_details(pkg)
        return ManagerOperationResult(ok=True, action="install", packageManager="snap", packageIdentifier=pkg, version=d.version if d else None, verified=d is not None)

    def uninstall(self, package_identifier: str, *, authorized: bool = False) -> ManagerOperationResult:
        pkg = validate_package_identifier("snap", package_identifier)
        try:
            res = self.runner.run(["snap", "remove", pkg], timeout=180, requires_root=True, authorized=authorized)
        except PermissionDeniedError as exc:
            return ManagerOperationResult(ok=False, action="uninstall", packageManager="snap", packageIdentifier=pkg, errorCode="PERMISSION_DENIED", errorMessage=str(exc))
        if not res.ok:
            return ManagerOperationResult(ok=False, action="uninstall", packageManager="snap", packageIdentifier=pkg, errorCode="SNAP_UNINSTALL_FAILED", errorMessage=res.stderr.strip())
        return ManagerOperationResult(ok=True, action="uninstall", packageManager="snap", packageIdentifier=pkg, verified=self.get_details(pkg) is None)

    def update(self, package_identifier: str, *, authorized: bool = False) -> ManagerOperationResult:
        pkg = validate_package_identifier("snap", package_identifier)
        try:
            res = self.runner.run(["snap", "refresh", pkg], timeout=300, requires_root=True, authorized=authorized)
        except PermissionDeniedError as exc:
            return ManagerOperationResult(ok=False, action="update", packageManager="snap", packageIdentifier=pkg, errorCode="PERMISSION_DENIED", errorMessage=str(exc))
        if not res.ok:
            return ManagerOperationResult(ok=False, action="update", packageManager="snap", packageIdentifier=pkg, errorCode="SNAP_UPDATE_FAILED", errorMessage=res.stderr.strip())
        d = self.get_details(pkg)
        return ManagerOperationResult(ok=True, action="update", packageManager="snap", packageIdentifier=pkg, version=d.version if d else None, verified=d is not None)
