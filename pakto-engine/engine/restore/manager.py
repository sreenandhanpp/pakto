"""Staged RestoreManager implementing all 7 controlled restoration stages."""

from __future__ import annotations

import tempfile
from pathlib import Path
from typing import Any

from engine.applications.scanner import ApplicationScanner
from engine.backup.archive import extract_config_archive
from engine.backup.encryption import decrypt_file
from engine.core.operation_manager import OperationCancelledError, OperationManager
from engine.database.sqlite import utc_now_iso
from engine.environments.python import PythonEnvironmentManager
from engine.restore.verifier import RestoreVerifier
from engine.system.detector import SystemDetector


class RestoreManager:
    def __init__(
        self,
        *,
        detector: SystemDetector,
        scanner: ApplicationScanner,
        python_mgr: PythonEnvironmentManager,
        operations: OperationManager,
        verifier: RestoreVerifier | None = None,
    ) -> None:
        self.detector = detector
        self.scanner = scanner
        self.python_mgr = python_mgr
        self.operations = operations
        self.verifier = verifier or RestoreVerifier(scanner)

    def execute_plan(
        self,
        plan: dict[str, Any],
        *,
        confirmed: bool = False,
        authorized: bool = False,
        dry_run: bool = True,
        overwrite_configs: bool = False,
        archive_path: Path | None = None,
        decryption_passphrase: str | None = None,
        restore_config_root: Path | None = None,
        operation_id: str | None = None,
    ) -> dict[str, Any]:
        if not confirmed:
            raise PermissionError("Explicit user confirmation is required before executing a restore plan")

        handle = self.operations.start(
            "restore",
            operation_id=operation_id,
            cancellable=True,
            message=f"Starting restoration ({'dry-run' if dry_run else 'live'})",
            metadata={"backupId": plan.get("backupId"), "dryRun": dry_run},
        )

        restored_apps: list[dict[str, Any]] = []
        skipped_apps: list[str] = []
        failed_ops: list[dict[str, Any]] = []
        reconstructed_envs: list[dict[str, Any]] = []
        config_result: dict[str, list[str]] = {"restored": [], "skipped": []}
        verification: dict[str, Any] = {"allVerified": True, "verifiedCount": 0, "missingCount": 0}

        try:
            # Stage 1: System preparation
            self.operations.update(handle, stage="stage_1_system_preparation", progress=5, message="Verifying target Linux host")
            host = self.detector.detect()
            handle.check_cancelled()

            # Stage 2: Package manager preparation
            self.operations.update(handle, stage="stage_2_package_manager_preparation", progress=12, message="Checking available package managers")
            _ = self.scanner.manager_statuses()
            handle.check_cancelled()

            # Stage 3: Application installation
            apps_to_install = plan.get("applicationsToInstall", [])
            total_apps = max(1, len(apps_to_install))
            for idx, app in enumerate(apps_to_install, start=1):
                handle.check_cancelled()
                mgr_id = app["packageManager"]
                pkg_id = app["packageIdentifier"]
                self.operations.update(
                    handle,
                    stage="stage_3_application_installation",
                    progress=15 + (idx / total_apps) * 45,
                    message=f"Processing {mgr_id}:{pkg_id}",
                    cancellable=dry_run,
                    data={
                        "currentItem": pkg_id,
                        "completed": len(restored_apps),
                        "failed": len(failed_ops),
                        "remaining": len(apps_to_install) - idx,
                    },
                )
                if dry_run:
                    skipped_apps.append(f"{mgr_id}:{pkg_id} (dry-run)")
                    continue

                mgr = self.scanner.get_manager(mgr_id)
                res = mgr.install(pkg_id, authorized=authorized)
                if res.ok:
                    restored_apps.append({"packageManager": mgr_id, "packageIdentifier": pkg_id, "version": res.version})
                else:
                    failed_ops.append({
                        "stage": "application_installation",
                        "target": f"{mgr_id}:{pkg_id}",
                        "errorCode": res.errorCode,
                        "reason": res.errorMessage,
                    })
                handle.cancellable = True

            handle.check_cancelled()

            # Stage 4: Development runtime installation
            self.operations.update(handle, stage="stage_4_runtime_installation", progress=68, message="Reviewing required development runtimes")
            for rt in plan.get("runtimesToInstall", []):
                if dry_run:
                    continue
                failed_ops.append({
                    "stage": "runtime_installation",
                    "target": rt.get("runtime"),
                    "errorCode": "MANUAL_RUNTIME_REQUIRED",
                    "reason": f"Install {rt.get('runtime')} {rt.get('targetVersion')} via {rt.get('versionManager', 'package manager')}",
                })
            handle.check_cancelled()

            # Stage 5: Development environment reconstruction (manifest-based, never raw venv copy)
            self.operations.update(handle, stage="stage_5_environment_reconstruction", progress=78, message="Reconstructing development environments")
            for env in plan.get("environmentsToReconstruct", []):
                if env.get("runtime") == "python":
                    reconstructed_envs.append(
                        self.python_mgr.reconstruct_venv(
                            env.get("name", "pakto-venv"),
                            env.get("dependencies", []),
                            dry_run=dry_run,
                        )
                    )
            handle.check_cancelled()

            # Stage 6: Supported configuration restoration (non-destructive by default)
            self.operations.update(handle, stage="stage_6_configuration_restoration", progress=88, message="Restoring selected configuration files")
            if archive_path and archive_path.exists():
                target_root = restore_config_root or Path.home()
                if dry_run:
                    config_result["skipped"].append("Archive extraction skipped in dry-run mode")
                elif decryption_passphrase and archive_path.suffix == ".enc":
                    with tempfile.TemporaryDirectory(prefix="pakto_rst_") as tmp:
                        dec_tar = Path(tmp) / "configs.tar.gz"
                        decrypt_file(archive_path, dec_tar, decryption_passphrase)
                        config_result = extract_config_archive(
                            dec_tar, target_root, overwrite_existing=overwrite_configs
                        )
                elif archive_path.name.endswith(".tar.gz"):
                    config_result = extract_config_archive(
                        archive_path, target_root, overwrite_existing=overwrite_configs
                    )

            # Stage 7: Verification
            self.operations.update(handle, stage="stage_7_verification", progress=96, message="Verifying restored packages")
            if not dry_run and restored_apps:
                verification = self.verifier.verify(restored_apps)

            status = "completed" if not failed_ops else "partial"
            report = {
                "operationId": handle.operation_id,
                "status": status,
                "dryRun": dry_run,
                "host": host.hostname,
                "restoredApplications": restored_apps,
                "skippedApplications": skipped_apps,
                "reconstructedEnvironments": reconstructed_envs,
                "configurations": config_result,
                "failedOperations": failed_ops,
                "verification": verification,
                "finishedAt": utc_now_iso(),
            }
            self.operations.complete(handle, result=report, message=f"Restoration {status}")
            return report
        except OperationCancelledError:
            self.operations.cancel_finished(handle, "Restoration cancelled safely")
            return {
                "operationId": handle.operation_id,
                "status": "cancelled",
                "restoredApplications": restored_apps,
                "skippedApplications": skipped_apps,
                "failedOperations": failed_ops,
                "finishedAt": utc_now_iso(),
            }
        except Exception as exc:
            self.operations.fail(handle, "RESTORE_FAILED", str(exc))
            raise
