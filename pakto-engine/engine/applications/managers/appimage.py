"""AppImage discovery adapter (desktop entries + optional user-selected directories)."""

from __future__ import annotations

import platform
from pathlib import Path

from engine.applications.managers.base import BasePackageManager
from engine.applications.normalizer import (
    ApplicationRecord,
    ManagerOperationResult,
    OperationPreview,
    UpdateCandidate,
)
from engine.security.validator import validate_package_identifier


def _parse_desktop_entry(path: Path) -> dict[str, str]:
    data: dict[str, str] = {}
    in_entry = False
    for raw in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if line == "[Desktop Entry]":
            in_entry = True
            continue
        if line.startswith("[") and line.endswith("]"):
            if in_entry:
                break
            continue
        if in_entry and "=" in line:
            k, v = line.split("=", 1)
            data[k.strip()] = v.strip()
    return data


class AppImageManager(BasePackageManager):
    manager_id = "appimage"
    display_name = "AppImage"
    requires_root_for_changes = False

    def __init__(self, extra_directories: list[Path] | None = None) -> None:
        super().__init__()
        self.extra_directories = extra_directories or []

    def is_available(self) -> bool:
        return True

    def _search_directories(self) -> list[Path]:
        defaults = [
            Path.home() / "Applications",
            Path.home() / ".local" / "bin",
            Path.home() / "Downloads",
        ]
        seen: set[Path] = set()
        result: list[Path] = []
        for d in [*defaults, *self.extra_directories]:
            resolved = d.expanduser()
            if resolved.exists() and resolved not in seen:
                seen.add(resolved)
                result.append(resolved)
        return result

    def list_installed(self) -> list[ApplicationRecord]:
        records: list[ApplicationRecord] = []
        seen_paths: set[str] = set()
        arch = platform.machine()

        # 1. Discover AppImages registered via .desktop entries
        apps_dir = Path.home() / ".local" / "share" / "applications"
        if apps_dir.exists():
            for entry_file in apps_dir.glob("*.desktop"):
                entry = _parse_desktop_entry(entry_file)
                exec_line = entry.get("Exec", "")
                if ".appimage" not in exec_line.lower():
                    continue
                target_str = exec_line.split()[0].strip('"')
                target = Path(target_str)
                if not target.exists() or str(target) in seen_paths:
                    continue
                seen_paths.add(str(target))
                records.append(
                    ApplicationRecord(
                        name=entry.get("Name") or target.stem,
                        packageIdentifier=str(target),
                        version=entry.get("X-AppImage-Version") or "local",
                        packageManager="appimage",
                        architecture=arch,
                        installationSource="desktop-entry",
                        status="installed",
                        category=entry.get("Categories", "appimage").split(";")[0] or "appimage",
                        description=entry.get("Comment", f"AppImage at {target}"),
                        icon=entry.get("Icon"),
                        installLocation=str(target),
                        sizeBytes=target.stat().st_size,
                        scope="user",
                    )
                )

        # 2. Scan standard + user-selected directories
        for folder in self._search_directories():
            for candidate in [*folder.glob("*.AppImage"), *folder.glob("*.appimage")]:
                pstr = str(candidate.resolve())
                if pstr in seen_paths:
                    continue
                seen_paths.add(pstr)
                try:
                    size_bytes = candidate.stat().st_size
                except OSError:
                    size_bytes = 0
                records.append(
                    ApplicationRecord(
                        name=candidate.stem,
                        packageIdentifier=pstr,
                        version="local",
                        packageManager="appimage",
                        architecture=arch,
                        installationSource="directory-scan",
                        status="installed",
                        category="appimage",
                        description=f"AppImage binary discovered in {folder}",
                        installLocation=pstr,
                        sizeBytes=size_bytes,
                        scope="user",
                    )
                )
        return records

    def check_updates(self) -> list[UpdateCandidate]:
        return []  # AppImages do not have a unified central update index

    def get_details(self, package_identifier: str) -> ApplicationRecord | None:
        cleaned = validate_package_identifier("appimage", package_identifier)
        for app in self.list_installed():
            if app.packageIdentifier == cleaned:
                return app
        return None

    def preview(self, action: str, package_identifier: str, version: str | None = None) -> OperationPreview:
        cleaned = validate_package_identifier("appimage", package_identifier)
        return OperationPreview(
            action=action,  # type: ignore[arg-type]
            packageManager="appimage",
            packageIdentifier=cleaned,
            requestedVersion=version,
            available=False,
            requiresElevation=False,
            elevationMethod="none",
            warnings=["AppImage packages must be installed or updated manually from their upstream source."],
        )

    def install(self, package_identifier: str, *, version: str | None = None, authorized: bool = False) -> ManagerOperationResult:
        return ManagerOperationResult(
            ok=False,
            action="install",
            packageManager="appimage",
            packageIdentifier=package_identifier,
            errorCode="UNSUPPORTED_OPERATION",
            errorMessage="Automatic AppImage installation is not supported; download from vendor or use APT/Flatpak/Snap.",
        )

    def uninstall(self, package_identifier: str, *, authorized: bool = False) -> ManagerOperationResult:
        cleaned = validate_package_identifier("appimage", package_identifier)
        target = Path(cleaned)
        if not authorized:
            return ManagerOperationResult(
                ok=False,
                action="uninstall",
                packageManager="appimage",
                packageIdentifier=cleaned,
                errorCode="PERMISSION_DENIED",
                errorMessage="Explicit user confirmation required before deleting an AppImage file",
            )
        if not target.exists():
            return ManagerOperationResult(
                ok=False,
                action="uninstall",
                packageManager="appimage",
                packageIdentifier=cleaned,
                errorCode="NOT_FOUND",
                errorMessage=f"AppImage not found: {cleaned}",
            )
        target.unlink()
        return ManagerOperationResult(
            ok=True,
            action="uninstall",
            packageManager="appimage",
            packageIdentifier=cleaned,
            verified=not target.exists(),
        )

    def update(self, package_identifier: str, *, authorized: bool = False) -> ManagerOperationResult:
        return ManagerOperationResult(
            ok=False,
            action="update",
            packageManager="appimage",
            packageIdentifier=package_identifier,
            errorCode="UNSUPPORTED_OPERATION",
            errorMessage="AppImage updates depend on embedded AppImageUpdate metadata and are not automated yet.",
        )
