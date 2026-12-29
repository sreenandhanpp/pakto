"""Duplicate application detector across package managers (never auto-removes)."""

from __future__ import annotations

from collections import defaultdict

from engine.applications.normalizer import ApplicationRecord, normalize_identifier_key


class DuplicateDetector:
    """Identifies likely duplicate installs across APT, Snap, Flatpak, and AppImage."""

    def detect(self, apps: list[ApplicationRecord]) -> tuple[list[ApplicationRecord], list[dict]]:
        groups: dict[str, list[ApplicationRecord]] = defaultdict(list)
        for app in apps:
            key = normalize_identifier_key(app.name or app.packageIdentifier)
            if len(key) < 3:
                continue
            groups[key].append(app)

        duplicate_groups: list[dict] = []
        id_to_others: dict[str, list[str]] = defaultdict(list)

        for key, members in groups.items():
            managers = {m.packageManager for m in members}
            # Only flag duplicates when installed across >= 2 managers or distinct AppImage/package IDs
            if len(members) > 1 and (len(managers) > 1 or len({m.packageIdentifier for m in members}) > 1):
                refs = [f"{m.packageManager}:{m.packageIdentifier}" for m in members]
                duplicate_groups.append({
                    "normalizedKey": key,
                    "applications": refs,
                    "managers": sorted(managers),
                    "recommendation": "Review manually before removing; Pakto never removes duplicates automatically.",
                })
                for ref in refs:
                    id_to_others[ref].extend([r for r in refs if r != ref])

        enriched: list[ApplicationRecord] = []
        for app in apps:
            ref = f"{app.packageManager}:{app.packageIdentifier}"
            others = sorted(set(id_to_others.get(ref, [])))
            enriched.append(app.model_copy(update={"duplicateOf": others}))

        return enriched, duplicate_groups
