"""Compares a portable BackupManifest against the current host to build a safe RestorePlan."""

from __future__ import annotations

from typing import Any

from engine.applications.scanner import ApplicationScanner
from engine.database.sqlite import utc_now_iso
from engine.environments.java import JavaEnvironmentManager
from engine.environments.node import NodeEnvironmentManager
from engine.environments.python import PythonEnvironmentManager
from engine.system.detector import SystemDetector


class RestorePlanner:
    def __init__(
        self,
        *,
        detector: SystemDetector,
        scanner: ApplicationScanner,
        node_mgr: NodeEnvironmentManager,
        python_mgr: PythonEnvironmentManager,
        java_mgr: JavaEnvironmentManager,
    ) -> None:
        self.detector = detector
        self.scanner = scanner
        self.node_mgr = node_mgr
        self.python_mgr = python_mgr
        self.java_mgr = java_mgr

    def build_plan(self, manifest: dict[str, Any]) -> dict[str, Any]:
        host = self.detector.detect()
        current_scan = self.scanner.scan()
        current_by_key = {
            f"{a['packageManager']}:{a['packageIdentifier']}": a
            for a in current_scan["applications"]
        }

        target_arch = manifest.get("architecture", host.architecture)
        target_distro = (manifest.get("distribution") or {}).get("id", "unknown")
        arch_compatible = target_arch == host.architecture
        distro_warnings: list[str] = []
        if not arch_compatible:
            distro_warnings.append(
                f"Architecture mismatch: backup was created on {target_arch}, current host is {host.architecture}."
            )
        if target_distro != host.distroId:
            distro_warnings.append(
                f"Distribution difference: backup is from {target_distro}, current host is {host.distroId}."
            )

        to_install: list[dict[str, Any]] = []
        already_installed: list[dict[str, Any]] = []
        newer_or_different: list[dict[str, Any]] = []
        unavailable: list[dict[str, Any]] = []
        incompatible: list[dict[str, Any]] = []
        historical_version_unavailable: list[dict[str, Any]] = []

        for app in manifest.get("applications", []):
            mgr_id = app.get("packageManager") or app.get("package_manager") or "apt"
            pkg_id = app.get("packageIdentifier") or app.get("name") or ""
            backed_version = app.get("version", "unknown")
            app_arch = app.get("architecture", "unknown")

            if not mgr_id or mgr_id not in self.scanner.managers:
                unavailable.append({**app, "reason": f"Unsupported package manager '{mgr_id}'"})
                continue

            mgr = self.scanner.managers[mgr_id]
            if not mgr.is_available():
                # Strict rule: never silently switch an APT app to Flatpak/Snap!
                unavailable.append({
                    **app,
                    "reason": f"Package manager '{mgr_id}' is not installed on this device (no silent fallback allowed)",
                })
                continue

            if app_arch not in {"unknown", "all", "auto", host.architecture}:
                incompatible.append({
                    **app,
                    "reason": f"Package architecture '{app_arch}' does not match host '{host.architecture}'",
                })
                continue

            key = f"{mgr_id}:{pkg_id}"
            existing = current_by_key.get(key)
            if existing:
                if existing["version"] == backed_version:
                    already_installed.append(app)
                else:
                    newer_or_different.append({
                        **app,
                        "currentVersion": existing["version"],
                        "requiresPermission": True,
                    })
                continue

            # Check APT candidate version availability when supported
            if mgr_id == "apt" and hasattr(mgr, "check_candidate_available"):
                avail, candidate_ver = mgr.check_candidate_available(pkg_id)
                if not avail:
                    unavailable.append({**app, "reason": "Package not found in configured APT repositories"})
                    continue
                if backed_version and candidate_ver and backed_version != candidate_ver:
                    historical_version_unavailable.append({
                        **app,
                        "candidateVersion": candidate_ver,
                        "reason": f"Exact version {backed_version} unavailable; candidate is {candidate_ver}",
                    })
            to_install.append({**app, "packageManager": mgr_id, "packageIdentifier": pkg_id})

        # Runtime comparison
        backed_runtimes = manifest.get("runtimes") or {}
        cur_node = self.node_mgr.detect()
        cur_python = self.python_mgr.detect()
        cur_java = self.java_mgr.detect()

        runtimes_to_install: list[dict[str, Any]] = []
        if (backed_runtimes.get("node") or {}).get("activeVersion") and not cur_node.get("activeVersion"):
            runtimes_to_install.append({
                "runtime": "node",
                "targetVersion": backed_runtimes["node"]["activeVersion"],
                "versionManager": backed_runtimes["node"].get("versionManager", "nvm"),
            })
        if (backed_runtimes.get("python") or {}).get("activeVersion") and not cur_python.get("activeVersion"):
            runtimes_to_install.append({
                "runtime": "python",
                "targetVersion": backed_runtimes["python"]["activeVersion"],
            })
        if (backed_runtimes.get("java") or {}).get("activeVersion") and not cur_java.get("activeVersion"):
            runtimes_to_install.append({
                "runtime": "java",
                "targetVersion": backed_runtimes["java"]["activeVersion"],
            })

        envs_to_reconstruct: list[dict[str, Any]] = []
        for venv in (backed_runtimes.get("python") or {}).get("virtualEnvironments", []):
            envs_to_reconstruct.append({
                "runtime": "python",
                "name": venv.get("name"),
                "version": venv.get("version"),
                "strategy": "reconstruct_from_manifest",
            })

        return {
            "backupId": manifest.get("backupId"),
            "backupName": manifest.get("name"),
            "generatedAt": utc_now_iso(),
            "hostSystem": {
                "distroId": host.distroId,
                "distroName": host.distroName,
                "architecture": host.architecture,
            },
            "compatible": arch_compatible,
            "warnings": distro_warnings,
            "applicationsToInstall": to_install,
            "applicationsAlreadyInstalled": already_installed,
            "applicationsNewerOrDifferent": newer_or_different,
            "unavailableApplications": unavailable,
            "incompatibleApplications": incompatible,
            "historicalVersionsUnavailable": historical_version_unavailable,
            "runtimesToInstall": runtimes_to_install,
            "environmentsToReconstruct": envs_to_reconstruct,
            "configurationsToRestore": manifest.get("configurations", []),
            "archives": manifest.get("archives", []),
        }
