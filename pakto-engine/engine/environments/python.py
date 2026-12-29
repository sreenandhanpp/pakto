"""Python runtime, virtual environment manager, and dependency manifest exporter."""

from __future__ import annotations

import json
import re
import shutil
import tomllib
from pathlib import Path
from typing import Any

from engine.security.permissions import SafeCommandRunner
from engine.security.validator import ValidationError, validate_venv_name


def _read_pyvenv_version(venv_dir: Path) -> str:
    cfg = venv_dir / "pyvenv.cfg"
    if not cfg.exists():
        return "unknown"
    text = cfg.read_text(encoding="utf-8", errors="ignore")
    m = re.search(r"version(?:_info)?\s*=\s*([0-9.]+)", text)
    return m.group(1) if m else "unknown"


class PythonEnvironmentManager:
    def __init__(
        self,
        runner: SafeCommandRunner | None = None,
        venv_search_dirs: list[Path] | None = None,
    ) -> None:
        self.runner = runner or SafeCommandRunner()
        self.venv_search_dirs = venv_search_dirs or [
            Path.home() / ".virtualenvs",
            Path.home() / ".local" / "share" / "pakto" / "venvs",
            Path.home() / "Projects",
            Path.home() / "Desktop",
        ]

    def detect(self, projects: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        py_bin = self.runner.which("python3")
        active_version: str | None = None
        pip_version: str | None = None
        system_packages: list[dict[str, str]] = []

        if py_bin:
            res = self.runner.run(["python3", "--version"], timeout=5)
            if res.ok:
                active_version = res.stdout.strip().replace("Python ", "")
            pip_res = self.runner.run(["python3", "-m", "pip", "--version"], timeout=5)
            if pip_res.ok and pip_res.stdout.strip():
                pip_version = pip_res.stdout.strip().split()[1]
            list_res = self.runner.run(["python3", "-m", "pip", "list", "--format=json"], timeout=8)
            if list_res.ok and list_res.stdout.strip():
                try:
                    system_packages = json.loads(list_res.stdout)
                except Exception:
                    system_packages = []

        venvs = self.discover_venvs()
        py_projects = [p for p in (projects or []) if "python" in p.get("ecosystems", [])]
        return {
            "runtime": "python",
            "label": "Python",
            "activeVersion": active_version,
            "pipVersion": pip_version,
            "binary": py_bin,
            "virtualEnvironments": venvs,
            "systemPackageCount": len(system_packages),
            "projects": py_projects,
        }

    def discover_venvs(self) -> list[dict[str, Any]]:
        found: list[dict[str, Any]] = []
        seen: set[Path] = set()
        for root in self.venv_search_dirs:
            r = root.expanduser()
            if not r.exists():
                continue
            candidates = [*r.glob("*/pyvenv.cfg"), *r.glob("*/*/pyvenv.cfg")]
            for cfg in candidates[:25]:
                venv_dir = cfg.parent.resolve()
                if venv_dir in seen:
                    continue
                seen.add(venv_dir)
                found.append({
                    "name": venv_dir.name,
                    "path": str(venv_dir),
                    "version": _read_pyvenv_version(venv_dir),
                    "manager": "venv",
                })
        return found

    def create_venv(self, name: str, parent_dir: Path | None = None) -> dict[str, Any]:
        safe_name = validate_venv_name(name)
        target_parent = (parent_dir or (Path.home() / ".local" / "share" / "pakto" / "venvs")).expanduser()
        target_parent.mkdir(parents=True, exist_ok=True)
        target = target_parent / safe_name
        if target.exists():
            raise ValidationError(f"Virtual environment already exists: {target}")

        res = self.runner.run(["python3", "-m", "venv", str(target)], timeout=60)
        if not res.ok:
            raise RuntimeError(f"Failed to create virtualenv: {res.stderr.strip()}")
        return {
            "name": safe_name,
            "path": str(target),
            "version": _read_pyvenv_version(target),
            "created": True,
        }

    def remove_venv(self, venv_path: Path, *, confirmed: bool = False) -> dict[str, Any]:
        if not confirmed:
            raise PermissionError("Explicit confirmation required before removing a virtual environment")
        resolved = venv_path.expanduser().resolve()
        if not (resolved / "pyvenv.cfg").exists():
            raise ValidationError(f"Refusing to delete directory without pyvenv.cfg: {resolved}")
        shutil.rmtree(resolved)
        return {"removed": True, "path": str(resolved)}

    def export_requirements(self, venv_path: Path | None = None) -> list[str]:
        if venv_path:
            py_exec = venv_path.expanduser() / "bin" / "python"
            if not py_exec.exists():
                raise FileNotFoundError(f"Python binary not found in virtualenv: {py_exec}")
            # Run directly via subprocess without mutating allowlist for dynamic venv paths
            import subprocess
            proc = subprocess.run(
                [str(py_exec), "-m", "pip", "freeze"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                shell=False,
                timeout=30,
                check=False,
            )
            if proc.returncode != 0:
                raise RuntimeError(proc.stderr.strip() or "pip freeze failed")
            return [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]

        res = self.runner.run(["python3", "-m", "pip", "freeze"], timeout=20)
        if not res.ok:
            return []
        return [ln.strip() for ln in res.stdout.splitlines() if ln.strip()]

    def read_project_dependencies(self, project_path: Path) -> dict[str, Any]:
        p = project_path.expanduser()
        req = p / "requirements.txt"
        pyproject = p / "pyproject.toml"
        deps: list[str] = []
        source: str | None = None

        if req.exists():
            source = "requirements.txt"
            deps = [
                ln.strip()
                for ln in req.read_text(encoding="utf-8", errors="ignore").splitlines()
                if ln.strip() and not ln.strip().startswith("#")
            ]
        elif pyproject.exists():
            source = "pyproject.toml"
            data = tomllib.loads(pyproject.read_text(encoding="utf-8"))
            deps = list(data.get("project", {}).get("dependencies", []))
        return {"source": source, "dependencies": deps}

    def reconstruct_venv(
        self,
        name: str,
        dependencies: list[str],
        *,
        parent_dir: Path | None = None,
        dry_run: bool = False,
    ) -> dict[str, Any]:
        """Reconstruct a fresh virtual environment from dependency specs (never copies old venv dirs)."""
        if dry_run:
            return {
                "name": validate_venv_name(name),
                "dryRun": True,
                "dependenciesCount": len(dependencies),
            }
        created = self.create_venv(name, parent_dir=parent_dir)
        if not dependencies:
            return {**created, "installedCount": 0, "failed": []}

        pip_exec = Path(created["path"]) / "bin" / "pip"
        import subprocess
        req_file = Path(created["path"]) / "requirements.pakto.txt"
        req_file.write_text("\n".join(dependencies) + "\n", encoding="utf-8")
        proc = subprocess.run(
            [str(pip_exec), "install", "-r", str(req_file)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            shell=False,
            timeout=300,
            check=False,
        )
        return {
            **created,
            "installed": proc.returncode == 0,
            "dependenciesCount": len(dependencies),
            "error": proc.stderr.strip() if proc.returncode != 0 else None,
        }
