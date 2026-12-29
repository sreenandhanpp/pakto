"""Java JDK detector (active version, JAVA_HOME, /usr/lib/jvm installations)."""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any

from engine.security.permissions import SafeCommandRunner


class JavaEnvironmentManager:
    def __init__(self, runner: SafeCommandRunner | None = None) -> None:
        self.runner = runner or SafeCommandRunner()

    def detect(self, projects: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        java_bin = self.runner.which("java")
        javac_bin = self.runner.which("javac")
        active_version: str | None = None
        if java_bin:
            res = self.runner.run(["java", "-version"], timeout=5)
            text = res.stdout or res.stderr
            m = re.search(r'version "([^"]+)"', text)
            if m:
                active_version = m.group(1)

        installations: list[dict[str, Any]] = []
        jvm_dir = Path("/usr/lib/jvm")
        if jvm_dir.exists():
            for entry in sorted(jvm_dir.iterdir()):
                if entry.is_dir() and not entry.is_symlink():
                    installations.append({
                        "name": entry.name,
                        "path": str(entry),
                        "isJavaHome": os.environ.get("JAVA_HOME") == str(entry),
                    })

        java_projects = [p for p in (projects or []) if "java" in p.get("ecosystems", [])]
        return {
            "runtime": "java",
            "label": "Java",
            "activeVersion": active_version,
            "javaHome": os.environ.get("JAVA_HOME"),
            "javaBinary": java_bin,
            "javacBinary": javac_bin,
            "installations": installations,
            "projects": java_projects,
        }
