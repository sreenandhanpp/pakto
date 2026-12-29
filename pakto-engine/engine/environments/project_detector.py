"""Detects supported project dependency manifests without uploading source code."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

NODE_MANIFESTS = ("package.json", "package-lock.json", "yarn.lock", "pnpm-lock.yaml")
PYTHON_MANIFESTS = ("requirements.txt", "pyproject.toml", "poetry.lock", "uv.lock")
JAVA_MANIFESTS = ("pom.xml", "build.gradle", "gradle.lockfile")


class ProjectDetector:
    """Scans shallow user project roots for supported dependency manifests and lockfiles."""

    def __init__(self, roots: list[Path] | None = None, max_depth: int = 2) -> None:
        self.roots = roots or [Path.home() / "Projects", Path.home() / "Desktop", Path.home() / "dev"]
        self.max_depth = max_depth

    def _iter_project_dirs(self) -> list[Path]:
        found: list[Path] = []
        seen: set[Path] = set()
        for root in self.roots:
            r = root.expanduser()
            if not r.exists() or not r.is_dir():
                continue
            for child in [r, *sorted(r.iterdir())[:40]]:
                if not child.is_dir() or child.name.startswith(".") or child.name == "node_modules":
                    continue
                if child not in seen:
                    seen.add(child)
                    found.append(child)
                if self.max_depth >= 2 and child != r:
                    try:
                        for sub in sorted(child.iterdir())[:20]:
                            if sub.is_dir() and not sub.name.startswith(".") and sub.name not in {"node_modules", ".venv", "venv", "target", "dist"}:
                                if sub not in seen:
                                    seen.add(sub)
                                    found.append(sub)
                    except PermissionError:
                        continue
        return found

    def detect_all(self) -> list[dict[str, Any]]:
        projects: list[dict[str, Any]] = []
        for directory in self._iter_project_dirs():
            node_files = [f for f in NODE_MANIFESTS if (directory / f).exists()]
            python_files = [f for f in PYTHON_MANIFESTS if (directory / f).exists()]
            java_files = [f for f in JAVA_MANIFESTS if (directory / f).exists()]

            if not (node_files or python_files or java_files):
                continue

            ecosystems: list[str] = []
            dep_count = 0
            project_name = directory.name
            if node_files:
                ecosystems.append("node")
                pkg_json = directory / "package.json"
                if pkg_json.exists():
                    try:
                        parsed = json.loads(pkg_json.read_text(encoding="utf-8"))
                        project_name = parsed.get("name") or project_name
                        dep_count += len(parsed.get("dependencies", {})) + len(parsed.get("devDependencies", {}))
                    except Exception:
                        pass
            if python_files:
                ecosystems.append("python")
                req = directory / "requirements.txt"
                if req.exists():
                    dep_count += len([
                        ln for ln in req.read_text(encoding="utf-8", errors="ignore").splitlines()
                        if ln.strip() and not ln.strip().startswith("#")
                    ])
            if java_files:
                ecosystems.append("java")

            projects.append({
                "name": project_name,
                "path": str(directory),
                "ecosystems": ecosystems,
                "manifests": {
                    "node": node_files,
                    "python": python_files,
                    "java": java_files,
                },
                "dependenciesCount": dep_count,
            })
        return projects
