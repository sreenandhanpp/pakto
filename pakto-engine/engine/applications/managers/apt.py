"""APT/dpkg package manager adapter for Ubuntu and Debian-based distributions."""

from __future__ import annotations

import re

from engine.applications.managers.base import BasePackageManager
from engine.applications.normalizer import (
    ApplicationRecord,
    ManagerOperationResult,
    OperationPreview,
    UpdateCandidate,
)
from engine.security.permissions import PermissionDeniedError, check_privilege_requirement
from engine.security.validator import validate_package_identifier, validate_version

_UPGRADABLE_RE = re.compile(
    r"^([^/]+)/\S+\s+(\S+)\s+(\S+)\s+\[upgradable from:\s+([^\]]+)\]"
)


def _parse_apt_simulation(output: str) -> tuple[list[str], list[str], list[str]]:
    installs: list[str] = []
    removals: list[str] = []
    upgraded: list[str] = []
    for line in output.splitlines():
        line = line.strip()
        if line.startswith("Inst "):
            parts = line.split()
            if len(parts) >= 2:
                if "[" in line:
                    upgraded.append(parts[1])
                else:
                    installs.append(parts[1])
        elif line.startswith("Remv "):
            parts = line.split()
            if len(parts) >= 2:
                removals.append(parts[1])
    return installs, removals, upgraded


class AptManager(BasePackageManager):
    manager_id = "apt"
    display_name = "APT"
    requires_root_for_changes = True

    def is_available(self) -> bool:
        return bool(self.runner.which("dpkg-query") and self.runner.which("apt-get"))

    def list_installed(self) -> list[ApplicationRecord]:
        if not self.is_available():
            return []
        res = self.runner.run(
            [
                "dpkg-query",
                "-W",
                "-f=${db:Status-Abbrev}\t${Package}\t${Version}\t${Architecture}\t${Installed-Size}\t${Section}\t${binary:Summary}\n",
            ],
            timeout=15,
        )
        if not res.ok:
            return []

        records: list[ApplicationRecord] = []
        for line in res.stdout.splitlines():
            parts = line.split("\t")
            if len(parts) < 4:
                continue
            status_abbrev = parts[0].strip()
            if not status_abbrev.startswith("ii"):
                continue
            pkg = parts[1].strip()
            version = parts[2].strip()
            arch = parts[3].strip()
            size_kb = int(parts[4]) if len(parts) > 4 and parts[4].strip().isdigit() else 0
            section = parts[5].strip() if len(parts) > 5 else "general"
            summary = parts[6].strip() if len(parts) > 6 else ""
            records.append(
                ApplicationRecord(
                    name=pkg,
                    packageIdentifier=pkg,
                    version=version,
                    packageManager="apt",
                    architecture=arch,
                    installationSource="repository",
                    status="installed",
                    category=section or "general",
                    description=summary,
                    installLocation="/usr",
                    sizeBytes=size_kb * 1024,
                    scope="system",
                )
            )
        return records

    def check_updates(self) -> list[UpdateCandidate]:
        if not self.runner.which("apt"):
            return []
        res = self.runner.run(["apt", "list", "--upgradable"], timeout=15)
        if not res.ok:
            return []
        candidates: list[UpdateCandidate] = []
        for line in res.stdout.splitlines():
            if "/" not in line or line.startswith("Listing"):
                continue
            m = _UPGRADABLE_RE.match(line.strip())
            if m:
                candidates.append(
                    UpdateCandidate(
                        name=m.group(1),
                        packageIdentifier=m.group(1),
                        packageManager="apt",
                        currentVersion=m.group(4),
                        candidateVersion=m.group(2),
                        architecture=m.group(3),
                    )
                )
        return candidates

    def get_details(self, package_identifier: str) -> ApplicationRecord | None:
        pkg = validate_package_identifier("apt", package_identifier)
        if not self.is_available():
            return None
        res = self.runner.run(
            [
                "dpkg-query",
                "-W",
                "-f=${db:Status-Abbrev}\t${Package}\t${Version}\t${Architecture}\t${Installed-Size}\t${Section}\t${binary:Summary}\n",
                pkg,
            ],
            timeout=10,
        )
        if not res.ok or not res.stdout.strip():
            return None
        parts = res.stdout.splitlines()[0].split("\t")
        if len(parts) < 4 or not parts[0].startswith("ii"):
            return None
        size_kb = int(parts[4]) if len(parts) > 4 and parts[4].strip().isdigit() else 0
        return ApplicationRecord(
            name=parts[1].strip(),
            packageIdentifier=parts[1].strip(),
            version=parts[2].strip(),
            packageManager="apt",
            architecture=parts[3].strip(),
            installationSource="repository",
            status="installed",
            category=parts[5].strip() if len(parts) > 5 else "general",
            description=parts[6].strip() if len(parts) > 6 else "",
            installLocation="/usr",
            sizeBytes=size_kb * 1024,
            scope="system",
        )

    def check_candidate_available(self, package_identifier: str) -> tuple[bool, str | None]:
        pkg = validate_package_identifier("apt", package_identifier)
        if not self.runner.which("apt-cache"):
            return False, None
        res = self.runner.run(["apt-cache", "policy", pkg], timeout=10)
        if not res.ok:
            return False, None
        for line in res.stdout.splitlines():
            s = line.strip()
            if s.startswith("Candidate:"):
                val = s.split(":", 1)[1].strip()
                if val and val != "(none)":
                    return True, val
        return False, None

    def preview(
        self,
        action: str,
        package_identifier: str,
        version: str | None = None,
    ) -> OperationPreview:
        pkg = validate_package_identifier("apt", package_identifier)
        ver = validate_version(version)
        priv = check_privilege_requirement(True)

        spec = f"{pkg}={ver}" if (ver and action == "install") else pkg
        if action == "install":
            cmd = ["apt-get", "-s", "install", spec]
        elif action == "uninstall":
            cmd = ["apt-get", "-s", "remove", pkg]
        elif action == "update":
            cmd = ["apt-get", "-s", "install", "--only-upgrade", pkg]
        else:
            raise ValueError(f"Unsupported APT action: {action}")

        res = self.runner.run(cmd, timeout=20)
        installs, removals, upgraded = _parse_apt_simulation(res.stdout)
        warnings: list[str] = []
        if removals:
            warnings.append(f"This operation will remove {len(removals)} package(s): {', '.join(removals[:5])}")
        if not res.ok:
            warnings.append(res.stderr.strip() or "APT dry-run simulation reported an error")

        return OperationPreview(
            action=action,  # type: ignore[arg-type]
            packageManager="apt",
            packageIdentifier=pkg,
            requestedVersion=ver,
            available=res.ok,
            requiresElevation=bool(priv["requiresElevation"]),
            elevationMethod=str(priv["method"]),
            additionalInstalls=installs,
            removals=removals,
            upgraded=upgraded,
            warnings=warnings,
            rawSummary=res.stdout[-1000:],
        )

    def install(
        self,
        package_identifier: str,
        *,
        version: str | None = None,
        authorized: bool = False,
    ) -> ManagerOperationResult:
        pkg = validate_package_identifier("apt", package_identifier)
        ver = validate_version(version)
        spec = f"{pkg}={ver}" if ver else pkg
        try:
            res = self.runner.run(
                ["apt-get", "install", "-y", spec],
                timeout=300,
                requires_root=True,
                authorized=authorized,
            )
        except PermissionDeniedError as exc:
            return ManagerOperationResult(
                ok=False,
                action="install",
                packageManager="apt",
                packageIdentifier=pkg,
                errorCode="PERMISSION_DENIED",
                errorMessage=str(exc),
            )
        if not res.ok:
            return ManagerOperationResult(
                ok=False,
                action="install",
                packageManager="apt",
                packageIdentifier=pkg,
                errorCode="APT_INSTALL_FAILED",
                errorMessage=res.stderr.strip() or res.stdout.strip() or f"exit {res.returncode}",
            )
        details = self.get_details(pkg)
        return ManagerOperationResult(
            ok=True,
            action="install",
            packageManager="apt",
            packageIdentifier=pkg,
            version=details.version if details else ver,
            verified=details is not None,
        )

    def uninstall(self, package_identifier: str, *, authorized: bool = False) -> ManagerOperationResult:
        pkg = validate_package_identifier("apt", package_identifier)
        try:
            res = self.runner.run(
                ["apt-get", "remove", "-y", pkg],
                timeout=300,
                requires_root=True,
                authorized=authorized,
            )
        except PermissionDeniedError as exc:
            return ManagerOperationResult(
                ok=False,
                action="uninstall",
                packageManager="apt",
                packageIdentifier=pkg,
                errorCode="PERMISSION_DENIED",
                errorMessage=str(exc),
            )
        if not res.ok:
            return ManagerOperationResult(
                ok=False,
                action="uninstall",
                packageManager="apt",
                packageIdentifier=pkg,
                errorCode="APT_UNINSTALL_FAILED",
                errorMessage=res.stderr.strip() or f"exit {res.returncode}",
            )
        return ManagerOperationResult(
            ok=True,
            action="uninstall",
            packageManager="apt",
            packageIdentifier=pkg,
            verified=self.get_details(pkg) is None,
        )

    def update(self, package_identifier: str, *, authorized: bool = False) -> ManagerOperationResult:
        pkg = validate_package_identifier("apt", package_identifier)
        try:
            res = self.runner.run(
                ["apt-get", "install", "-y", "--only-upgrade", pkg],
                timeout=300,
                requires_root=True,
                authorized=authorized,
            )
        except PermissionDeniedError as exc:
            return ManagerOperationResult(
                ok=False,
                action="update",
                packageManager="apt",
                packageIdentifier=pkg,
                errorCode="PERMISSION_DENIED",
                errorMessage=str(exc),
            )
        if not res.ok:
            return ManagerOperationResult(
                ok=False,
                action="update",
                packageManager="apt",
                packageIdentifier=pkg,
                errorCode="APT_UPDATE_FAILED",
                errorMessage=res.stderr.strip() or f"exit {res.returncode}",
            )
        details = self.get_details(pkg)
        return ManagerOperationResult(
            ok=True,
            action="update",
            packageManager="apt",
            packageIdentifier=pkg,
            version=details.version if details else None,
            verified=details is not None,
        )
