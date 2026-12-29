"""Node.js runtime, package manager, version manager, and global package detector."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from engine.security.permissions import SafeCommandRunner


class NodeEnvironmentManager:
    def __init__(self, runner: SafeCommandRunner | None = None) -> None:
        self.runner = runner or SafeCommandRunner()

    def detect(self, projects: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        node_bin = self.runner.which("node")
        active_version: str | None = None
        versions: list[dict[str, Any]] = []

        if node_bin:
            res = self.runner.run(["node", "-v"], timeout=5)
            if res.ok:
                active_version = res.stdout.strip().lstrip("v")
                versions.append({
                    "version": active_version,
                    "active": True,
                    "manager": "system",
                    "location": node_bin,
                })

        version_manager = "system"
        nvm_dir = Path.home() / ".nvm" / "versions" / "node"
        if nvm_dir.exists():
            version_manager = "nvm"
            for entry in sorted(nvm_dir.iterdir()):
                if entry.is_dir():
                    ver = entry.name.lstrip("v")
                    versions.append({
                        "version": ver,
                        "active": ver == active_version,
                        "manager": "nvm",
                        "location": str(entry / "bin" / "node"),
                    })
        elif (Path.home() / ".local/share/fnm").exists():
            version_manager = "fnm"
        elif (Path.home() / ".volta").exists():
            version_manager = "volta"

        pkg_managers: dict[str, str | None] = {}
        for pm in ("npm", "pnpm", "yarn"):
            pm_bin = self.runner.which(pm)
            if pm_bin:
                res = self.runner.run([pm, "-v"], timeout=5)
                pkg_managers[pm] = res.stdout.strip() if res.ok else "installed"
            else:
                pkg_managers[pm] = None

        global_packages: list[dict[str, str]] = []
        if self.runner.which("npm"):
            res = self.runner.run(["npm", "list", "-g", "--depth=0", "--json"], timeout=8)
            if res.ok and res.stdout.strip():
                try:
                    deps = json.loads(res.stdout).get("dependencies", {})
                    for name, meta in deps.items():
                        global_packages.append({
                            "name": name,
                            "version": str(meta.get("version", "unknown")),
                        })
                except Exception:
                    pass

        node_projects = [p for p in (projects or []) if "node" in p.get("ecosystems", [])]
        return {
            "runtime": "node",
            "label": "Node.js",
            "activeVersion": active_version,
            "versionManager": version_manager,
            "installedVersions": versions,
            "packageManagers": pkg_managers,
            "globalPackages": global_packages,
            "projects": node_projects,
        }
