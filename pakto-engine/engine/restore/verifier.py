"""Post-restoration verification checks."""

from __future__ import annotations

from typing import Any

from engine.applications.scanner import ApplicationScanner


class RestoreVerifier:
    def __init__(self, scanner: ApplicationScanner) -> None:
        self.scanner = scanner

    def verify(self, installed_items: list[dict[str, Any]]) -> dict[str, Any]:
        verified: list[str] = []
        missing: list[str] = []

        for item in installed_items:
            mgr_id = item.get("packageManager", "")
            pkg_id = item.get("packageIdentifier", "")
            try:
                mgr = self.scanner.get_manager(mgr_id)
                if mgr.verify_installed(pkg_id):
                    verified.append(f"{mgr_id}:{pkg_id}")
                else:
                    missing.append(f"{mgr_id}:{pkg_id}")
            except Exception:
                missing.append(f"{mgr_id}:{pkg_id}")

        return {
            "verifiedCount": len(verified),
            "missingCount": len(missing),
            "verified": verified,
            "missing": missing,
            "allVerified": len(missing) == 0,
        }
