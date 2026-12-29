"""Safe command execution and controlled PolicyKit privilege escalation."""

from __future__ import annotations

import os
import shutil
import subprocess
from dataclasses import dataclass
from typing import Sequence

from engine.security.secrets import redact_secrets
from engine.security.validator import ValidationError, validate_binary


@dataclass(frozen=True)
class CommandResult:
    returncode: int
    stdout: str
    stderr: str
    command: list[str]
    timed_out: bool = False

    @property
    def ok(self) -> bool:
        return self.returncode == 0 and not self.timed_out


class PermissionDeniedError(PermissionError):
    """Raised when privileged execution is unavailable or unauthorized."""


def is_running_as_root() -> bool:
    return hasattr(os, "geteuid") and os.geteuid() == 0


def has_polkit() -> bool:
    return shutil.which("pkexec") is not None


def check_privilege_requirement(requires_root: bool) -> dict[str, bool | str]:
    if not requires_root or is_running_as_root():
        return {"requiresElevation": False, "method": "none", "available": True}
    polkit = has_polkit()
    return {
        "requiresElevation": True,
        "method": "polkit-pkexec" if polkit else "unavailable",
        "available": polkit,
    }


class SafeCommandRunner:
    """Executes allowlisted binaries via argument arrays only (shell=False always)."""

    def __init__(self, env: dict[str, str] | None = None) -> None:
        self._base_env = env

    def which(self, name: str) -> str | None:
        return shutil.which(name)

    def run(
        self,
        args: Sequence[str],
        *,
        timeout: int = 30,
        requires_root: bool = False,
        authorized: bool = False,
        cwd: str | None = None,
    ) -> CommandResult:
        if not args:
            raise ValidationError("Empty command array is forbidden")

        cmd = list(args)
        validate_binary(cmd[0])

        if requires_root and not is_running_as_root():
            if not authorized:
                raise PermissionDeniedError(
                    "Explicit user authorization is required before escalating privileges"
                )
            pkexec = shutil.which("pkexec")
            if not pkexec:
                raise PermissionDeniedError(
                    "PolicyKit (pkexec) is not installed; cannot request controlled elevation"
                )
            cmd = [pkexec, *cmd]

        env = os.environ.copy()
        env.setdefault("LC_ALL", "C.UTF-8")
        env.setdefault("DEBIAN_FRONTEND", "noninteractive")
        if self._base_env:
            env.update(self._base_env)

        try:
            proc = subprocess.run(
                cmd,
                shell=False,  # Strict invariant: never invoke a shell
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=timeout,
                cwd=cwd,
                env=env,
                check=False,
            )
            return CommandResult(
                returncode=proc.returncode,
                stdout=proc.stdout,
                stderr=redact_secrets(proc.stderr),
                command=cmd,
            )
        except FileNotFoundError:
            return CommandResult(
                returncode=127,
                stdout="",
                stderr=f"Binary not found: {cmd[0]}",
                command=cmd,
            )
        except subprocess.TimeoutExpired:
            return CommandResult(
                returncode=124,
                stdout="",
                stderr=f"Command timed out after {timeout}s",
                command=cmd,
                timed_out=True,
            )
        except PermissionError as exc:
            return CommandResult(
                returncode=13,
                stdout="",
                stderr=redact_secrets(str(exc)),
                command=cmd,
            )
