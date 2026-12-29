"""Unified application scanner across registered package manager adapters."""

from __future__ import annotations

from typing import Any

from engine.applications.duplicate_detector import DuplicateDetector
from engine.applications.managers.appimage import AppImageManager
from engine.applications.managers.apt import AptManager
from engine.applications.managers.base import BasePackageManager
from engine.applications.managers.flatpak import FlatpakManager
from engine.applications.managers.snap import SnapManager
from engine.applications.normalizer import ApplicationRecord
from engine.database.sqlite import utc_now_iso


class ApplicationScanner:
    def __init__(
        self,
        managers: dict[str, BasePackageManager] | None = None,
        duplicate_detector: DuplicateDetector | None = None,
    ) -> None:
        self.managers: dict[str, BasePackageManager] = managers or {
            "apt": AptManager(),
            "snap": SnapManager(),
            "flatpak": FlatpakManager(),
            "appimage": AppImageManager(),
        }
        self.duplicate_detector = duplicate_detector or DuplicateDetector()

    def get_manager(self, manager_id: str) -> BasePackageManager:
        mgr = self.managers.get(manager_id)
        if not mgr:
            raise ValueError(f"Unsupported package manager: {manager_id}")
        return mgr

    def manager_statuses(self) -> list[dict[str, Any]]:
        return [mgr.status_summary() for mgr in self.managers.values()]

    def scan(self, limit: int | None = None) -> dict[str, Any]:
        all_apps: list[ApplicationRecord] = []
        statuses: list[dict[str, Any]] = []

        for mgr in self.managers.values():
            available = mgr.is_available()
            if not available:
                statuses.append({
                    "id": mgr.manager_id,
                    "name": mgr.display_name,
                    "available": False,
                    "status": "unavailable",
                    "packageCount": 0,
                    "detail": f"{mgr.display_name} not installed",
                })
                continue
            installed = mgr.list_installed()
            all_apps.extend(installed)
            statuses.append({
                "id": mgr.manager_id,
                "name": mgr.display_name,
                "available": True,
                "status": "healthy",
                "packageCount": len(installed),
                "detail": f"{len(installed)} package(s) detected",
            })

        enriched, duplicates = self.duplicate_detector.detect(all_apps)
        enriched.sort(key=lambda a: (a.sizeBytes, a.name.lower()), reverse=True)
        returned = enriched[:limit] if limit else enriched

        return {
            "applications": [a.model_dump() for a in returned],
            "totalPackages": len(all_apps),
            "managers": statuses,
            "duplicates": duplicates,
            "scannedAt": utc_now_iso(),
        }
