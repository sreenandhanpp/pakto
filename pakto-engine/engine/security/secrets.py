"""Secret detection, redaction, and sensitive-file exclusion policies."""

from __future__ import annotations

import fnmatch
import re
from pathlib import Path

DEFAULT_SENSITIVE_EXCLUSIONS: tuple[str, ...] = (
    "~/.ssh/*",
    "~/.gnupg/*",
    "~/.aws/*",
    "~/.azure/*",
    "~/.config/gcloud/*",
    "~/.kube/config",
    "~/.docker/config.json",
    "**/.env",
    "**/.env.*",
    "**/*.pem",
    "**/*.key",
    "**/*.p12",
    "**/*.pfx",
    "**/id_rsa*",
    "**/id_ed25519*",
    "**/id_ecdsa*",
    "~/.config/google-chrome/*/Cookies",
    "~/.config/google-chrome/*/Login Data",
    "~/.mozilla/firefox/*/cookies.sqlite",
    "~/.mozilla/firefox/*/logins.json",
    "~/.local/share/keyrings/*",
    "**/*.kdbx",
    "**/.git-credentials",
    "**/.netrc",
    "**/.npmrc",
    "**/.pypirc",
)

_REDACT_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(token[\"']?\s*[:=]\s*[\"']?)[^\s\"',}]+", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(password[\"']?\s*[:=]\s*[\"']?)[^\s\"',}]+", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(secret[\"']?\s*[:=]\s*[\"']?)[^\s\"',}]+", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(AWS_SECRET_ACCESS_KEY\s*=\s*)[^\s]+", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(R2_SECRET_ACCESS_KEY\s*=\s*)[^\s]+", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(X-Amz-Signature=)[A-Fa-f0-9]+", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(sk-[A-Za-z0-9]{12,})"), r"[REDACTED_KEY]"),
    (re.compile(r"(gh[pousr]_[A-Za-z0-9]{20,})"), r"[REDACTED_GH_TOKEN]"),
)


def redact_secrets(text: str) -> str:
    """Redact credentials, bearer tokens, and presigned signatures from logs."""
    result = text
    for pattern, replacement in _REDACT_PATTERNS:
        result = pattern.sub(replacement, result)
    return result


def is_sensitive_path(path: Path | str, extra_exclusions: list[str] | None = None) -> bool:
    """Return True if a path matches default or user-supplied sensitive exclusion globs."""
    raw = str(path)
    expanded_home = str(Path.home())
    normalized = raw.replace(expanded_home, "~") if raw.startswith(expanded_home) else raw
    name = Path(raw).name

    patterns = list(DEFAULT_SENSITIVE_EXCLUSIONS)
    if extra_exclusions:
        patterns.extend(extra_exclusions)

    for pattern in patterns:
        exp_pat = pattern.replace("~", expanded_home) if pattern.startswith("~") else pattern
        if fnmatch.fnmatch(raw, exp_pat) or fnmatch.fnmatch(normalized, pattern):
            return True
        if pattern.startswith("**/") and fnmatch.fnmatch(name, pattern[3:]):
            return True
    return False
