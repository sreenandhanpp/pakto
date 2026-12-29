import { isTauriRuntime, normalizeError, PaktoError } from '@/services/errors';
import type {
  ActivityCategory,
  ActivityEntry,
  AppsScanResult,
  BackupManifest,
  DevEnvironment,
  EngineEvent,
  EngineStatus,
  EnvironmentsScanResult,
  HealthSummary,
  InstalledApp,
  PackageManagerStatus,
  PackageUpdate,
  RestorePlan,
  RestoreReport,
  RuntimeGroup,
  SystemInfo,
} from '@/types';

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

    /** Invokes an action on the bundled pakto-engine sidecar using Protocol v1. */
    export async function engineInvoke<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
      if (!isTauriRuntime()) {
        throw new PaktoError(
          'ENGINE_UNAVAILABLE',
      'The Pakto local Linux engine runs inside the Tauri v2 desktop shell over secure stdio IPC (no unauthenticated localhost HTTP server).'
        );
      }
        try {
          return await tauriInvoke<T>('engine_invoke', { action, payload });
        } catch (err) {
          throw normalizeError(err);
        }
      }

      export async function getEngineStatus(): Promise<EngineStatus> {
          if (!isTauriRuntime()) {
            return {
              state: 'unavailable',
              mode: 'disconnected',
              message: 'Launch via "npm run tauri:dev" to attach the secure Python sidecar IPC.',
            };
          }
          try {
            const status = await tauriInvoke<Omit<EngineStatus, 'mode'>>('engine_status');
            return { ...status, mode: 'tauri-sidecar' };
          } catch (err) {
            const pe = normalizeError(err, 'ENGINE_UNAVAILABLE');
            return { state: 'error', mode: 'tauri-sidecar', message: pe.message };
          }
        }

export async function restartEngine(): Promise<EngineStatus> {
            if (!isTauriRuntime()) {
              return getEngineStatus();
            }
            const status = await tauriInvoke<Omit<EngineStatus, 'mode'>>('engine_restart');
            return { ...status, mode: 'tauri-sidecar' };
          }

          interface RawProtocolEvent {
            protocolVersion: number;
            type: 'event';
            event: string;
            operationId?: string | null;
            timestamp: string;
            stage: string;
            progress: number;
            message: string;
            data?: Record<string, unknown>;
          }

          export async function subscribeEngineEvents(onEvent: (event: EngineEvent) => void): Promise<() => void> {
                if (!isTauriRuntime()) {
                  return () => { };
                }
                const { listen } = await import('@tauri-apps/api/event');
                return listen<RawProtocolEvent>('pakto://engine-event', (e) => {
                  const p = e.payload;
                  if (!p) return;
                  onEvent({
                    type: 'event',
                    operation_id: p.operationId || 'system',
                    timestamp: p.timestamp,
                    stage: p.stage,
                    progress: p.progress,
                    message: p.message,
                    current_item: p.data?.currentItem ? String(p.data.currentItem) : undefined,
                    completed: typeof p.data?.completed === 'number' ? p.data.completed : undefined,
                    failed: typeof p.data?.failed === 'number' ? p.data.failed : undefined,
                    remaining: typeof p.data?.remaining === 'number' ? p.data.remaining : undefined,
                  });
                });
              }

/* ---- Protocol v1 camelCase -> UI view-model adapters ---- */

function mapSystemInfo(raw: Record<string, any>): SystemInfo {
                  const cpu = raw.cpu || {};
                  const mem = raw.memory || {};
                  const st = raw.storage || {};
                  const loadAvg = Array.isArray(cpu.loadAverage) ? cpu.loadAverage : [0, 0, 0];
                  return {
                    hostname: String(raw.hostname || ''),
                    distro_id: String(raw.distroId || 'linux'),
                    distro_name: String(raw.distroName || 'Linux'),
                    distro_version: String(raw.distroVersion || ''),
                    kernel: String(raw.kernel || ''),
                    architecture: String(raw.architecture || ''),
                    uptime_seconds: Number(raw.uptimeSeconds || 0),
                    cpu: {
                      model: String(cpu.model || ''),
                      cores: Number(cpu.logicalCores || 1),
                      load_1m: Number(loadAvg[0] || 0),
                      load_5m: Number(loadAvg[1] || 0),
                      load_15m: Number(loadAvg[2] || 0),
                      utilization_percent: Number(cpu.utilizationPercent || 0),
                    },
                    memory: {
                      total_bytes: Number(mem.totalBytes || 0),
                      used_bytes: Number(mem.usedBytes || 0),
                      available_bytes: Number(mem.availableBytes || 0),
                      used_percent: Number(mem.usedPercent || 0),
                    },
                    storage: {
                      mount: String(st.mount || '/'),
                      total_bytes: Number(st.totalBytes || 0),
                      used_bytes: Number(st.usedBytes || 0),
                      free_bytes: Number(st.freeBytes || 0),
                      used_percent: Number(st.usedPercent || 0),
                    },
                    collected_at: String(raw.collectedAt || new Date().toISOString()),
                  };
                }

function mapManager(raw: Record<string, any>): PackageManagerStatus {
                  return {
                    id: raw.id,
                    name: String(raw.name || raw.id),
                    available: Boolean(raw.available),
                    binary: raw.binary || null,
                    package_count: Number(raw.packageCount || 0),
                    status: raw.status || (raw.available ? 'healthy' : 'unavailable'),
                    detail: String(raw.detail || ''),
                  };
                }

function mapApp(raw: Record<string, any>): InstalledApp {
                  return {
                    id: `${raw.packageManager}:${raw.packageIdentifier}`,
                    name: String(raw.packageIdentifier || raw.name || ''),
                    display_name: String(raw.name || raw.packageIdentifier || ''),
                    version: String(raw.version || 'unknown'),
                    package_manager: raw.packageManager,
                    status: 'installed',
                    section: String(raw.category || 'general'),
                    description: String(raw.description || ''),
                    size_bytes: Number(raw.sizeBytes || 0),
                    install_location: String(raw.installLocation || ''),
                    update_available: raw.status === 'upgradable',
                    latest_version: null,
                    duplicate_ids: Array.isArray(raw.duplicateOf) ? raw.duplicateOf : [],
                  };
                }

function mapEnvironments(raw: Record<string, any>): EnvironmentsScanResult {
                  const runtimes: RuntimeGroup[] = [];

                  const node = raw.node || {};
                  const nodeEnvs: DevEnvironment[] = (node.installedVersions || []).map((v: any) => ({
                    id: `node-${v.manager}-${v.version}`,
                    runtime: 'node' as const,
                    name: `Node.js ${v.version} (${v.manager})`,
                    version: String(v.version),
                    active: Boolean(v.active),
                    install_location: String(v.location || ''),
                    manager: String(v.manager || 'system'),
                    projects: (node.projects || []).map((p: any) => ({
                      name: p.name,
                      path: p.path,
                      manifest: (p.manifests?.node || []).join(', '),
                      dependencies_count: p.dependenciesCount || 0,
                    })),
                    packages_count: (node.globalPackages || []).length,
                  }));
                  runtimes.push({
                    runtime: 'node',
                    label: 'Node.js',
                    active_version: node.activeVersion || null,
                    version_manager: node.versionManager || 'system',
                    environments: nodeEnvs,
                    projects: (node.projects || []).map((p: any) => ({
                      name: p.name,
                      path: p.path,
                      manifest: (p.manifests?.node || []).join(', '),
                      dependencies_count: p.dependenciesCount || 0,
                    })),
                  });

                  const py = raw.python || {};
                  const pyEnvs: DevEnvironment[] = [];
                  if (py.activeVersion) {
                    pyEnvs.push({
                      id: `python-system-${py.activeVersion}`,
                      runtime: 'python',
                      name: `Python ${py.activeVersion} (system)`,
                      version: String(py.activeVersion),
                      active: true,
                      install_location: String(py.binary || ''),
                      manager: 'system',
                      projects: [],
                      packages_count: Number(py.systemPackageCount || 0),
                    });
                  }
                  for (const v of py.virtualEnvironments || []) {
                    pyEnvs.push({
                      id: `python-venv-${v.name}`,
                      runtime: 'python',
                      name: String(v.name),
                      version: String(v.version || 'unknown'),
                      active: false,
                      install_location: String(v.path || ''),
                      manager: 'venv',
                      projects: [],
                      packages_count: 0,
                    });
                  }
                  runtimes.push({
                    runtime: 'python',
                    label: 'Python',
                    active_version: py.activeVersion || null,
                    version_manager: 'venv',
                    environments: pyEnvs,
                    projects: (py.projects || []).map((p: any) => ({
                      name: p.name,
                      path: p.path,
                      manifest: (p.manifests?.python || []).join(', '),
                      dependencies_count: p.dependenciesCount || 0,
                    })),
                  });

                  const java = raw.java || {};
                  const javaEnvs: DevEnvironment[] = (java.installations || []).map((j: any) => ({
                    id: `java-${j.name}`,
                    runtime: 'java' as const,
                    name: String(j.name),
                    version: String(java.activeVersion || j.name),
                    active: Boolean(j.isJavaHome),
                    install_location: String(j.path || ''),
                    manager: 'jvm',
                    projects: [],
                    packages_count: 0,
                  }));
                  if (java.activeVersion && javaEnvs.length === 0) {
                    javaEnvs.push({
                      id: `java-system-${java.activeVersion}`,
                      runtime: 'java',
                      name: `JDK ${java.activeVersion}`,
                      version: String(java.activeVersion),
                      active: true,
                      install_location: String(java.javaBinary || ''),
                      manager: 'system',
                      projects: [],
                      packages_count: 0,
                    });
                  }
                  runtimes.push({
                    runtime: 'java',
                    label: 'Java',
                    active_version: java.activeVersion || null,
                    version_manager: java.javaHome ? 'JAVA_HOME' : 'update-alternatives',
                    environments: javaEnvs,
                    projects: (java.projects || []).map((p: any) => ({
                      name: p.name,
                      path: p.path,
                      manifest: (p.manifests?.java || []).join(', '),
                      dependencies_count: p.dependenciesCount || 0,
                    })),
                  });

                    return {
                      runtimes,
                      total_environments: runtimes.reduce((sum, r) => sum + r.environments.length, 0),
                      scanned_at: new Date().toISOString(),
                    };
                  }

                  function mapBackupRecord(raw: Record<string, any>): BackupManifest {
                    return {
                      id: String(raw.backupId || raw.id || ''),
                      name: String(raw.name || raw.backupName || 'Backup'),
                      device_name: String(raw.device?.hostname || raw.deviceName || 'this-device'),
                      os_name: String(raw.distribution?.name || raw.operatingSystem || 'Linux'),
                      os_version: String(raw.distribution?.version || ''),
                      architecture: String(raw.architecture || ''),
                      created_at: String(raw.createdAt || new Date().toISOString()),
                      local_status: 'saved',
                      cloud_status: raw.cloudSynced ? 'synced' : 'not_synced',
                      status: raw.cloudSynced ? 'completed' : 'completed_local',
                      app_count: Number(raw.appCount ?? raw.applicationCount ?? (raw.applications?.length || 0)),
                      environment_count: Number(raw.environmentCount ?? (raw.environments?.count || 0)),
                      size_bytes: Number(raw.sizeBytes ?? raw.archiveSize ?? 0),
                      local_path: raw.manifestPath,
                      includes: {
                        apps: true,
                        runtimes: true,
                        environments: true,
                        settings: true,
                        configs: [],
                      },
                      exclusions: Array.isArray(raw.exclusions) ? raw.exclusions : [],
                      applications: Array.isArray(raw.applications) ? raw.applications.map(mapApp) : undefined,
                    };
                  }

                  function mapOperationToActivity(op: Record<string, any>): ActivityEntry {
                    const typeMap: Record<string, ActivityCategory> = {
                      backup: 'backups',
                      restore: 'restorations',
                      update: 'updates',
                      install: 'applications',
                      uninstall: 'applications',
                    };
                    const statusMap: Record<string, ActivityEntry['status']> = {
                      completed: 'success',
                      running: 'in_progress',
                      cancelled: 'warning',
                      interrupted: 'warning',
                      failed: 'failure',
                    };
                    return {
                      id: String(op.operationId),
                      timestamp: String(op.completedAt || op.startedAt),
                      category: typeMap[op.type] || 'applications',
                      title: String(op.message || `${op.type} operation`),
                      status: statusMap[op.status] || 'in_progress',
                      detail: op.errorMessage || op.stage,
                      source: 'engine',
                    };
                  }

                  export const engineClient = {
                      ping: () =>
                        engineInvoke<{
                          engineVersion: string;
                          protocolVersion: number;
                          debianBased: boolean;
                          defaultExclusions: string[];
                        }>('ping'),

                      async getSystemInfo(): Promise<SystemInfo> {
                        const raw = await engineInvoke<Record<string, any>>('detect_system');
                    return mapSystemInfo(raw);
                  },

                    async getPackageManagers(): Promise<PackageManagerStatus[]> {
                      const scan = await engineInvoke<{ managers: Record<string, any>[] }>('scan_applications', { limit: 1 });
                      return (scan.managers || []).map(mapManager);
                    },

                      async listApplications(limit = 300): Promise < AppsScanResult > {
                        const raw = await engineInvoke<{
                          applications: Record<string, any>[];
                          managers: Record<string, any>[];
                          totalPackages: number;
                          scannedAt: string;
                        }>('scan_applications', { limit });
                        return {
                          applications: (raw.applications || []).map(mapApp),
                          managers: (raw.managers || []).map(mapManager),
                          total_packages: Number(raw.totalPackages || 0),
                          scanned_at: raw.scannedAt,
                        };
                      },

                        async checkUpdates(): Promise < { updates: PackageUpdate[]; checked_at: string } > {
                          const raw = await engineInvoke<{ updates: Record<string, any>[]; checkedAt: string }>('check_updates');
                          return {
                            updates: (raw.updates || []).map((u) => ({
                              id: `${u.packageManager}:${u.packageIdentifier}`,
                              name: String(u.name || u.packageIdentifier),
                              package_manager: u.packageManager,
                              current_version: String(u.currentVersion || 'unknown'),
                              new_version: String(u.candidateVersion || 'latest'),
                              status: 'available',
                              warnings: u.warnings || [],
                              additional_installs: u.additionalInstalls || [],
                              removals: u.removals || [],
                            })),
                            checked_at: raw.checkedAt,
                          };
                        },

                          async listEnvironments(): Promise < EnvironmentsScanResult > {
                            const raw = await engineInvoke<Record<string, any>>('detect_environments');
                            return mapEnvironments(raw);
                          },

                            async createPythonVenv(name: string, parentDir ?: string) {
                    return engineInvoke<{ name: string; path: string; version: string; created: boolean }>('create_python_venv', {
                      name,
                      parentDir,
                    });
                  },

  async listLocalBackups(): Promise < BackupManifest[] > {
                    const raw = await engineInvoke<{ backups: Record<string, any>[] }>('list_local_backups');
                    return(raw.backups || []).map(mapBackupRecord);
            },

  async createBackup(params: {
              operation_id?: string;
              name: string;
              include_apps: boolean;
              include_runtimes: boolean;
              include_environments: boolean;
              include_settings: boolean;
              include_configs: string[];
              exclusions: string[];
                            encryption_passphrase ?: string;
          }): Promise < BackupManifest & { cancelled?: boolean } > {
            const raw = await engineInvoke<Record<string, any>>('create_backup', {
              operationId: params.operation_id,
              name: params.name,
              includeApps: params.include_apps,
              includeRuntimes: params.include_runtimes || params.include_environments,
              selectedConfigs: params.include_configs,
              extraExclusions: params.exclusions,
              encryptionPassphrase: params.encryption_passphrase,
            });
            if(raw.status === 'cancelled') {
            return { ...mapBackupRecord({ name: params.name }), cancelled: true };
          }
          return {
            ...mapBackupRecord({ ...(raw.manifest || {}), cloudSynced: raw.cloudSynced, manifestPath: raw.manifestPath }),
            cancelled: false,
          };
        },

        deleteLocalBackup: (id: string) =>
          engineInvoke<{ deleted: boolean; backupId: string }>('delete_local_backup', { backupId: id }),

          async planRestore(params: { backup?: BackupManifest; backup_id?: string }): Promise < RestorePlan > {
            const raw = await engineInvoke<Record<string, any>>('plan_restore', {
              backupId: params.backup_id || params.backup?.id,
            });
            return {
              backup_id: String(raw.backupId || ''),
              backup_name: String(raw.backupName || ''),
              generated_at: String(raw.generatedAt || new Date().toISOString()),
              applications_to_install: (raw.applicationsToInstall || []).map(mapApp),
              applications_already_installed: (raw.applicationsAlreadyInstalled || []).map(mapApp),
              applications_newer_versions: (raw.applicationsNewerOrDifferent || []).map((a: any) => ({
                ...mapApp(a),
                current_version: a.currentVersion,
              })),
              unavailable_applications: (raw.unavailableApplications || []).map((a: any) => ({
                ...mapApp(a),
                reason: a.reason,
              })),
              runtimes_to_install: (raw.runtimesToInstall || []).map((r: any) => ({
                runtime: r.runtime,
                version: r.targetVersion,
              })),
              environments_to_reconstruct: (raw.environmentsToReconstruct || []).map((e: any) => ({
                id: `${e.runtime}-${e.name}`,
                runtime: e.runtime,
                name: e.name,
                version: e.version || 'unknown',
                active: false,
                install_location: '',
                manager: e.strategy || 'venv',
                projects: [],
                packages_count: 0,
              })),
              configs_to_restore: (raw.configurationsToRestore || []).map((c: any) => String(c.sourcePath || c.label || c)),
              conflicts: (raw.warnings || []).map((w: string) => ({
                type: 'compatibility',
                target: 'system',
                message: w,
              })),
            };
          },

            async executeRestore(params: {
              operation_id?: string;
              plan: RestorePlan;
              confirmed: boolean;
              dry_run: boolean;
            }): Promise < RestoreReport > {
              const raw = await engineInvoke<Record<string, any>>('execute_restore', {
                operationId: params.operation_id,
                confirmed: params.confirmed,
                authorized: params.confirmed && !params.dry_run,
                dryRun: params.dry_run,
                plan: {
                  backupId: params.plan.backup_id,
                  applicationsToInstall: params.plan.applications_to_install.map((a) => ({
                    packageManager: a.package_manager,
                    packageIdentifier: a.name,
                  })),
                  runtimesToInstall: params.plan.runtimes_to_install.map((r) => ({
                    runtime: r.runtime,
                    targetVersion: r.version,
                  })),
                  environmentsToReconstruct: params.plan.environments_to_reconstruct.map((e) => ({
                    runtime: e.runtime,
                    name: e.name,
                    dependencies: [],
                  })),
                },
              });
              return {
                operation_id: String(raw.operationId || ''),
                status: raw.status || 'completed',
                dry_run: Boolean(raw.dryRun),
                restored_applications: (raw.restoredApplications || []).map((a: any) => `${a.packageManager}:${a.packageIdentifier}`),
                reconstructed_environments: (raw.reconstructedEnvironments || []).map((e: any) => String(e.name || e)),
                restored_configs: raw.configurations?.restored || [],
                skipped_applications: raw.skippedApplications || [],
                failed_operations: (raw.failedOperations || []).map((f: any) => ({
                  name: String(f.target || f.stage || 'operation'),
                  reason: String(f.reason || f.errorCode || 'failed'),
                })),
                finished_at: String(raw.finishedAt || new Date().toISOString()),
              };
            },

              async getHealthSummary(): Promise < HealthSummary > {
                const raw = await engineInvoke<Record<string, any>>('system_health', { checkUpdates: true });
                return {
                  system: mapSystemInfo(raw.system || {}),
                  managers: (raw.packageManagers || []).map(mapManager),
                  installed_package_count: Number(raw.installedPackageCount || 0),
                  pending_updates_count: Number(raw.pendingUpdatesCount || 0),
                  backup_health: {
                    local_backup_count: Number(raw.backupHealth?.localBackupCount || 0),
                    last_local_backup_at: raw.backupHealth?.lastBackupAt || null,
                    total_local_bytes: Number(raw.backupHealth?.totalLocalBytes || 0),
                    status: raw.backupHealth?.status || 'needs_backup',
                  },
                  recent_errors: (raw.recentErrors || []).map((e: any) => ({
                    type: 'event' as const,
                    operation_id: String(e.operationId || ''),
                    timestamp: String(e.completedAt || new Date().toISOString()),
                    stage: 'error',
                    progress: 0,
                    message: String(e.message || e.errorCode || 'Engine error'),
                  })),
                  collected_at: String(raw.collectedAt || new Date().toISOString()),
                };
              },

                async getLocalActivity(): Promise < ActivityEntry[] > {
                  const raw = await engineInvoke<{ operations: Record<string, any>[] }>('list_operations', { limit: 100 });
                  return(raw.operations || []).map(mapOperationToActivity);
                },

                  cancelOperation: async (operationId: string) => {
                    if (isTauriRuntime()) {
                      return tauriInvoke<boolean>('engine_cancel', { operationId });
                    }
                    return engineInvoke<{ cancelled: boolean }>('cancel_operation', { operationId });
                  },
};
