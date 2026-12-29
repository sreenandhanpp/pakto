"""Input validation, identifier allowlisting, and path-traversal guards."""

from __future__ import annotations

import re
from pathlib import Path

# Strict package identifier patterns per manager (prevents flag injection like "--assume-yes")
_APT_PKG_RE = re.compile(r"^[a-z0-9][a-z0-9+.\-]{0,127}(:[a-z0-9\-]+)?$")
_SNAP_PKG_RE = re.compile(r"^[a-z0-9][a-z0-9\-]{0,63}$")
_FLATPAK_ID_RE = re.compile(r"^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+(?:\.[A-Za-z0-9_\-]+)+$")
_VERSION_RE = re.compile(r"^[A-Za-z0-9.+:~_\-]{1,64}$")
_VENV_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$")
_SAFE_ARCH_RE = re.compile(r"^[A-Za-z0-9_\-]{2,24}$")

ALLOWED_BINARIES: frozenset[str] = frozenset({
    "dpkg-query",
    "dpkg",
    "apt-get",
    "apt-cache",
    "apt",
    "snap",
    "flatpak",
    "pkexec",
    "node",
    "npm",
    "pnpm",
    "yarn",
    "python3",
    "pip3",
    "java",
    "javac",
    "update-alternatives",
    "code",
    "git",
})


class ValidationError(ValueError):
    """Raised when an input fails Pakto security validation."""


def validate_package_identifier(package_manager: str, identifier: str) -> str:
    """Validate package name/id strictly against package-manager naming rules."""
    cleaned = identifier.strip()
    if not cleaned or cleaned.startswith("-"):
        raise ValidationError(f"Invalid package identifier (empty or option-like): {identifier!r}")

    if package_manager == "apt":
        if not _APT_PKG_RE.match(cleaned):
            raise ValidationError(f"Invalid APT package identifier: {identifier!r}")
    elif package_manager == "snap":
        if not _SNAP_PKG_RE.match(cleaned):
            raise ValidationError(f"Invalid Snap package identifier: {identifier!r}")
    elif package_manager == "flatpak":
        if not _FLATPAK_ID_RE.match(cleaned):
            raise ValidationError(f"Invalid Flatpak application ID: {identifier!r}")
    elif package_manager == "appimage":
        path = Path(cleaned)
        if not path.suffix.lower() == ".appimage" or ".." in path.parts:
            raise ValidationError(f"Invalid AppImage path: {identifier!r}")
    else:
        raise ValidationError(f"Unsupported package manager: {package_manager!r}")
    return cleaned


def validate_version(version: str | None) -> str | None:
    if version is None:
        return None
    cleaned = version.strip()
    if not cleaned or cleaned.startswith("-") or not _VERSION_RE.match(cleaned):
        raise ValidationError(f"Invalid version specifier: {version!r}")
    return cleaned


def validate_venv_name(name: str) -> str:
    cleaned = name.strip()
    if not _VENV_NAME_RE.match(cleaned) or ".." in cleaned:
        raise ValidationError(f"Invalid virtual environment name: {name!r}")
    return cleaned


def validate_binary(binary_name: str) -> str:
    base = Path(binary_name).name
    if base not in ALLOWED_BINARIES:
        raise ValidationError(f"Binary not permitted by Pakto allowlist: {binary_name!r}")
    return binary_name


def validate_safe_archive_member(member_name: str, target_root: Path) -> Path:
    """Ensure tar/zip member cannot escape target_root (prevents Zip Slip / path traversal)."""
    if member_name.startswith("/") or member_name.startswith("\\"):
        raise ValidationError(f"Absolute path forbidden in archive member: {member_name!r}")
    parts = Path(member_name).parts
    if ".." in parts:
        raise ValidationError(f"Path traversal forbidden in archive member: {member_name!r}")
    resolved_root = target_root.resolve()
    candidate = (resolved_root / member_name).resolve()
    if candidate != resolved_root and resolved_root not in candidate.parents:
        raise ValidationError(f"Archive member escapes target directory: {member_name!r}")
    return candidate


def validate_user_path(path: str | Path, allowed_roots: list[Path] | None = None) -> Path:
    """Resolve a path and optionally enforce it lives inside allowed root directories."""
    resolved = Path(path).expanduser().resolve()
    if allowed_roots:
        ok = False
        for root in allowed_roots:
            rr = root.expanduser().resolve()
            if resolved == rr or rr in resolved.parents:
                ok = True
                break
        if not ok:
            raise ValidationError(f"Path outside allowed filesystem boundaries: {resolved}")
    return resolved


def validate_arch(arch: str) -> str:
    cleaned = arch.strip()
    if not _SAFE_ARCH_RE.match(cleaned):
        raise ValidationError(f"Invalid architecture identifier: {arch!r}")
    return cleaned
