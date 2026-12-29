"""Linux host system detector using psutil and standard Linux interfaces."""

from __future__ import annotations

import platform
import shutil
import socket
import time
from pathlib import Path
from typing import Any

import psutil
from pydantic import BaseModel, Field

from engine.database.sqlite import utc_now_iso


class CpuInfo(BaseModel):
    model: str
    physicalCores: int
    logicalCores: int
    utilizationPercent: float
    loadAverage: list[float]


class MemoryInfo(BaseModel):
    totalBytes: int
    usedBytes: int
    availableBytes: int
    usedPercent: float


class StorageInfo(BaseModel):
    mount: str
    totalBytes: int
    usedBytes: int
    freeBytes: int
    usedPercent: float


class SystemInfo(BaseModel):
    hostname: str
    distroId: str
    distroName: str
    distroVersion: str
    distroLike: list[str] = Field(default_factory=list)
    kernel: str
    architecture: str
    uptimeSeconds: int
    cpu: CpuInfo
    memory: MemoryInfo
    storage: StorageInfo
    packageManagers: dict[str, bool]
    collectedAt: str


def _parse_os_release() -> dict[str, str]:
    info: dict[str, str] = {}
    for candidate in (Path("/etc/os-release"), Path("/usr/lib/os-release")):
        if candidate.exists():
            for raw in candidate.read_text(encoding="utf-8", errors="ignore").splitlines():
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                info[k] = v.strip().strip('"')
            break
    return info


def _cpu_model() -> str:
    cpuinfo = Path("/proc/cpuinfo")
    if cpuinfo.exists():
        for line in cpuinfo.read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.lower().startswith("model name") and ":" in line:
                return line.split(":", 1)[1].strip()
    return platform.processor() or platform.machine()


class SystemDetector:
    """Detects host distribution, hardware specs, storage, and package managers."""

    def detect_package_managers(self) -> dict[str, bool]:
        return {
            "apt": bool(shutil.which("dpkg-query") and shutil.which("apt-get")),
            "snap": bool(shutil.which("snap")),
            "flatpak": bool(shutil.which("flatpak")),
            "appimage": True,
            "dnf": bool(shutil.which("dnf")),
            "pacman": bool(shutil.which("pacman")),
        }

    def detect(self, storage_mount: str = "/") -> SystemInfo:
        os_rel = _parse_os_release()
        mem = psutil.virtual_memory()
        disk = psutil.disk_usage(storage_mount)
        load_avg = list(psutil.getloadavg()) if hasattr(psutil, "getloadavg") else [0.0, 0.0, 0.0]
        uptime = max(0, int(time.time() - psutil.boot_time()))
        distro_like = [x for x in os_rel.get("ID_LIKE", "").split() if x]

        return SystemInfo(
            hostname=socket.gethostname(),
            distroId=os_rel.get("ID", "linux").lower(),
            distroName=os_rel.get("PRETTY_NAME") or os_rel.get("NAME") or "Linux",
            distroVersion=os_rel.get("VERSION_ID", ""),
            distroLike=distro_like,
            kernel=platform.release(),
            architecture=platform.machine(),
            uptimeSeconds=uptime,
            cpu=CpuInfo(
                model=_cpu_model(),
                physicalCores=psutil.cpu_count(logical=False) or 1,
                logicalCores=psutil.cpu_count(logical=True) or 1,
                utilizationPercent=round(float(psutil.cpu_percent(interval=0.05)), 1),
                loadAverage=[round(float(x), 2) for x in load_avg],
            ),
            memory=MemoryInfo(
                totalBytes=int(mem.total),
                usedBytes=int(mem.used),
                availableBytes=int(mem.available),
                usedPercent=round(float(mem.percent), 1),
            ),
            storage=StorageInfo(
                mount=storage_mount,
                totalBytes=int(disk.total),
                usedBytes=int(disk.used),
                freeBytes=int(disk.free),
                usedPercent=round(float(disk.percent), 1),
            ),
            packageManagers=self.detect_package_managers(),
            collectedAt=utc_now_iso(),
        )

    def is_debian_based(self, info: SystemInfo | None = None) -> bool:
        s = info or self.detect()
        return s.distroId in {"ubuntu", "debian", "linuxmint", "pop", "elementary", "kali"} or "debian" in s.distroLike or "ubuntu" in s.distroLike

    def to_dict(self) -> dict[str, Any]:
        return self.detect().model_dump()
