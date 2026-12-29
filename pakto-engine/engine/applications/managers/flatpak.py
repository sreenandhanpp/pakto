"""Flatpak package manager adapter (system and user installations)."""

from __future__ import annotations

from pathlib import Path

from engine.applications.managers.base import BasePackageManager
from engine.applications.normalizer import (
    ApplicationRecord,
    ManagerOperationResult,
    OperationPreview,
    UpdateCandidate,
)
from engine.security.validator import validate_package_identifier


class FlatpakManager(BasePackageManager):
    manager_id = "flatpak"
    display_name = "Flatpak"
    requires_root_for_changes = False  # user scope does not require root

    def is_available(self) -> bool:
        return bool(self.runner.which("flatpak"))

    def list_installed(self) -> list[ApplicationRecord]:
        if not self.is_available():
            return []
        res = self.runner.run(
            [
                "flatpak",
                "list",
                "--app",
                "--columns=application,name,version,arch,installation,origin,description",
            ],
            timeout=12,
        )
        if not res.ok:
            return []
        records: list[ApplicationRecord] = []
        for line in res.stdout.splitlines():
            parts = line.split("\t")
            if len(parts) < 2:
                continue
            app_id = parts[0].strip()
            name = parts[1].strip() or app_id
            version = parts[2].strip() if len(parts) > 2 else "unknown"
            arch = parts[3].strip() if len(parts) > 3 else "unknown"
            installation = parts[4].strip() if len(parts) > 4 else "system"
            origin = parts[5].strip() if len(parts) > 5 else "flathub"
            desc = parts[6].strip() if len(parts) > 6 else ""
            scope = "user" if installation == "user" else "system"
            loc = str(Path.home() / ".local/share/flatpak") if scope == "user" else "/var/lib/flatpak"
            records.append(
                ApplicationRecord(
                    name=name,
                    packageIdentifier=app_id,
                    version=version or "unknown",
                    packageManager="flatpak",
                    architecture=arch,
                    installationSource=origin,
                    status="installed",
                    category="flatpak",
                    description=desc,
                    icon=app_id,
                    installLocation=loc,
                    scope=scope,  # type: ignore[arg-type]
                )
            )
        return records

    def check_updates(self) -> list[UpdateCandidate]:
        if not self.is_available():
            return []
        res = self.runner.run(
            ["flatpak", "remote-ls", "--updates", "--columns=application,name,version,arch"],
            timeout=20,
        )
        if not res.ok:
            return []
        updates: list[UpdateCandidate] = []
        for line in res.stdout.splitlines():
            parts = line.split("\t")
            if not parts or not parts[0].strip():
                continue
            updates.append(
                UpdateCandidate(
                    name=parts[1].strip() if len(parts) > 1 and parts[1].strip() else parts[0].strip(),
                    packageIdentifier=parts[0].strip(),
                    packageManager="flatpak",
                    currentVersion="installed",
                    candidateVersion=parts[2].strip() if len(parts) > 2 else "latest",
                    architecture=parts[3].strip() if len(parts) > 3 else "unknown",
                )
            )
        return updates

    def get_details(self, package_identifier: str) -> ApplicationRecord | None:
        pkg = validate_package_identifier("flatpak", package_identifier)
        for app in self.list_installed():
            if app.packageIdentifier == pkg:
                return app
        return None

    def preview(self, action: str, package_identifier: str, version: str | None = None) -> OperationPreview:
        pkg = validate_package_identifier("flatpak", package_identifier)
        return OperationPreview(
            action=action,  # type: ignore[arg-type]
            packageManager="flatpak",
            packageIdentifier=pkg,
            requestedVersion=version,
            available=self.is_available(),
            requiresElevation=False,
            elevationMethod="none",
            warnings=["Uses --user scope by default to avoid unnecessary root privileges."],
        )

    def install(self, package_identifier: str, *, version: str | None = None, authorized: bool = False) -> ManagerOperationResult:
        pkg = validate_package_identifier("flatpak", package_identifier)
        res = self.runner.run(["flatpak", "install", "--user", "-y", "flathub", pkg], timeout=300)
        if not res.ok:
            return ManagerOperationResult(ok=False, action="install", packageManager="flatpak", packageIdentifier=pkg, errorCode="FLATPAK_INSTALL_FAILED", errorMessage=res.stderr.strip())
        d = self.get_details(pkg)
        return ManagerOperationResult(ok=True, action="install", packageManager="flatpak", packageIdentifier=pkg, version=d.version if d else None, verified=d is not None)

    def uninstall(self, package_identifier: str, *, authorized: bool = False) -> ManagerOperationResult:
        pkg = validate_package_identifier("flatpak", package_identifier)
        res = self.runner.run(["flatpak", "uninstall", "-y", pkg], timeout=180)
        if not res.ok:
            return ManagerOperationResult(ok=False, action="uninstall", packageManager="flatpak", packageIdentifier=pkg, errorCode="FLATPAK_UNINSTALL_FAILED", errorMessage=res.stderr.strip())
        return ManagerOperationResult(ok=True, action="uninstall", packageManager="flatpak", packageIdentifier=pkg, verified=self.get_details(pkg) is None)

    def update(self, package_identifier: str, *, authorized: bool = False) -> ManagerOperationResult:
        pkg = validate_package_identifier("flatpak", package_identifier)
        res = self.runner.run(["flatpak", "update", "-y", pkg], timeout=300)
        if not res.ok:
            return ManagerOperationResult(ok=False, action="update", packageManager="flatpak", packageIdentifier=pkg, errorCode="FLATPAK_UPDATE_FAILED", errorMessage=res.stderr.strip())
        d = self.get_details(pkg)
        return ManagerOperationResult(ok=True, action="update", packageManager="flatpak", packageIdentifier=pkg, version=d.version if d else None, verified=d is not None)
