"""Safe selective configuration archive creation & extraction with path-traversal protection."""

from __future__ import annotations

import hashlib
import io
import os
import stat
import tarfile
from pathlib import Path
from typing import Any

from engine.backup.manifest import ConfigBackupItem
from engine.security.secrets import is_sensitive_path
from engine.security.validator import validate_safe_archive_member

# Explicit allowlist of supported development config files
SUPPORTED_CONFIG_ALLOWLIST: tuple[tuple[str, str, str], ...] = (
    ("vscode-settings", "VS Code User Settings", "~/.config/Code/User/settings.json"),
    ("vscode-keybindings", "VS Code Keybindings", "~/.config/Code/User/keybindings.json"),
    ("gitconfig", "Git Configuration", "~/.gitconfig"),
    ("bashrc", "Bash Profile", "~/.bashrc"),
    ("zshrc", "Zsh Profile", "~/.zshrc"),
    ("starship", "Starship Prompt Config", "~/.config/starship.toml"),
    ("alacritty", "Alacritty Terminal Config", "~/.config/alacritty/alacritty.toml"),
    ("kitty", "Kitty Terminal Config", "~/.config/kitty/kitty.conf"),
)


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def discover_supported_configs(extra_exclusions: list[str] | None = None) -> list[dict[str, Any]]:
    discovered: list[dict[str, Any]] = []
    for cfg_id, label, raw_path in SUPPORTED_CONFIG_ALLOWLIST:
        path = Path(raw_path).expanduser()
        if not path.exists() or not path.is_file():
            continue
        if is_sensitive_path(path, extra_exclusions):
            continue
        try:
            st = path.stat()
            discovered.append({
                "id": cfg_id,
                "label": label,
                "sourcePath": str(path),
                "displayPath": raw_path,
                "sizeBytes": st.st_size,
                "mode": oct(stat.S_IMODE(st.st_mode)),
            })
        except OSError:
            continue
    return discovered


def _sanitize_gitconfig(raw_text: str) -> str:
    """Remove credential helper tokens or embedded passwords from .gitconfig."""
    lines = []
    for line in raw_text.splitlines():
        lower = line.strip().lower()
        if lower.startswith("password") or lower.startswith("token"):
            continue
        lines.append(line)
    return "\n".join(lines) + "\n"


def create_config_archive(
    archive_path: Path,
    selected_paths: list[str],
    *,
    extra_exclusions: list[str] | None = None,
) -> tuple[list[ConfigBackupItem], str, int]:
    """Pack explicitly selected, non-sensitive config files into a tar.gz archive."""
    archive_path.parent.mkdir(parents=True, exist_ok=True)
    items: list[ConfigBackupItem] = []

    with tarfile.open(archive_path, "w:gz") as tar:
        for raw_path in selected_paths:
            path = Path(raw_path).expanduser().resolve()
            if not path.exists() or not path.is_file():
                continue
            if is_sensitive_path(path, extra_exclusions):
                continue

            data = path.read_bytes()
            if path.name == ".gitconfig":
                data = _sanitize_gitconfig(data.decode("utf-8", errors="ignore")).encode("utf-8")

            try:
                rel = path.relative_to(Path.home().resolve())
                arcname = f"home/{rel.as_posix()}"
            except ValueError:
                arcname = f"files/{path.name}"

            st = path.stat()
            info = tarfile.TarInfo(name=arcname)
            info.size = len(data)
            info.mode = stat.S_IMODE(st.st_mode)
            tar.addfile(info, io.BytesIO(data))

            items.append(
                ConfigBackupItem(
                    id=path.name,
                    label=path.name,
                    sourcePath=str(path),
                    sizeBytes=len(data),
                    checksumSha256=_sha256_bytes(data),
                    mode=oct(stat.S_IMODE(st.st_mode)),
                )
            )

    os.chmod(archive_path, 0o600)
    digest = _sha256_bytes(archive_path.read_bytes())
    return items, digest, archive_path.stat().st_size


def extract_config_archive(
    archive_path: Path,
    target_root: Path,
    *,
    overwrite_existing: bool = False,
) -> dict[str, list[str]]:
    """Safely extract archive members while rejecting symlinks, absolutes, and '..' traversal."""
    restored: list[str] = []
    skipped: list[str] = []
    target_root.mkdir(parents=True, exist_ok=True)

    with tarfile.open(archive_path, "r:gz") as tar:
        for member in tar.getmembers():
            if member.issym() or member.islnk():
                skipped.append(f"{member.name} (symlink rejected)")
                continue
            dest = validate_safe_archive_member(member.name, target_root)
            if member.isdir():
                dest.mkdir(parents=True, exist_ok=True)
                continue
            if dest.exists() and not overwrite_existing:
                skipped.append(f"{member.name} (already exists)")
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            extracted = tar.extractfile(member)
            if extracted is None:
                continue
            dest.write_bytes(extracted.read())
            os.chmod(dest, member.mode & 0o777)
            restored.append(str(dest))

    return {"restored": restored, "skipped": skipped}
