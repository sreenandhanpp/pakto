export type PackageManagerId = 'apt' | 'snap' | 'flatpak' | 'appimage';

export type EngineErrorCode =
  | 'ENGINE_UNAVAILABLE'
  | 'ENGINE_STARTUP_FAILED'
  | 'PERMISSION_DENIED'
  | 'OPERATION_FAILED'
  | 'OPERATION_CANCELLED'
  | 'NETWORK_UNAVAILABLE'
  | 'CLOUD_SYNC_FAILED'
  | 'AUTH_REQUIRED';

export interface EngineStatus {
  state: 'starting' | 'connected' | 'unavailable' | 'error';
  protocol_version?: string | null;
  engine_version?: string | null;
  mode: 'tauri-sidecar' | 'disconnected';
  message?: string | null;
}

export interface EngineEvent {
  type: 'event';
  operation_id: string;
  timestamp: string;
  stage: string;
  progress: number;
  message: string;
  current_item?: string;
  completed?: number;
  failed?: number;
  remaining?: number;
}

export interface SystemInfo {
  hostname: string;
  distro_id: string;
  distro_name: string;
  distro_version: string;
  kernel: string;
  architecture: string;
  uptime_seconds: number;
  cpu: {
    model: string;
    cores: number;
    load_1m: number;
    load_5m: number;
    load_15m: number;
    utilization_percent: number;
  };
  memory: {
    total_bytes: number;
    used_bytes: number;
    available_bytes: number;
    used_percent: number;
  };
  storage: {
    mount: string;
    total_bytes: number;
    used_bytes: number;
    free_bytes: number;
    used_percent: number;
  };
  collected_at: string;
}

export interface PackageManagerStatus {
  id: PackageManagerId;
  name: string;
  available: boolean;
  binary: string | null;
  package_count: number;
  status: 'healthy' | 'degraded' | 'unavailable';
  detail: string;
}

export interface InstalledApp {
  id: string;
  name: string;
  display_name: string;
  version: string;
  package_manager: PackageManagerId;
  status: 'installed' | 'updating' | 'uninstalling';
  section: string;
  description: string;
  size_bytes: number;
  install_location: string;
  update_available: boolean;
  latest_version: string | null;
  duplicate_ids?: string[];
}

export interface AppsScanResult {
  applications: InstalledApp[];
  managers: PackageManagerStatus[];
  total_packages: number;
  scanned_at: string;
}

export interface PackageUpdate {
  id: string;
  name: string;
  package_manager: PackageManagerId;
  current_version: string;
  new_version: string;
  status: 'available' | 'updating' | 'completed' | 'failed';
  warnings: string[];
  additional_installs: string[];
  removals: string[];
}

export interface ProjectManifest {
  name: string;
  path: string;
  manifest: string;
  dependencies_count: number;
}

export interface DevEnvironment {
  id: string;
  runtime: 'node' | 'python' | 'java';
  name: string;
  version: string;
  active: boolean;
  install_location: string;
  manager: string;
  projects: ProjectManifest[];
  packages_count: number;
}

export interface RuntimeGroup {
  runtime: 'node' | 'python' | 'java';
  label: string;
  active_version: string | null;
  version_manager: string;
  environments: DevEnvironment[];
  projects: ProjectManifest[];
}

export interface EnvironmentsScanResult {
  runtimes: RuntimeGroup[];
  total_environments: number;
  scanned_at: string;
}

export interface BackupManifest {
  id: string;
  name: string;
  device_id?: string;
  device_name: string;
  os_name: string;
  os_version: string;
  architecture: string;
  created_at: string;
  local_status: 'saved' | 'missing';
  cloud_status: 'synced' | 'pending' | 'failed' | 'not_synced';
  status: 'completed' | 'completed_local' | 'sync_failed' | 'in_progress' | 'failed';
  app_count: number;
  environment_count: number;
  size_bytes: number;
  local_path?: string;
  includes: {
    apps: boolean;
    runtimes: boolean;
    environments: boolean;
    settings: boolean;
    configs: string[];
  };
  exclusions: string[];
  applications?: InstalledApp[];
  runtimes?: RuntimeGroup[];
  configs?: string[];
}

export interface RestoreConflict {
  type: string;
  target: string;
  message: string;
}

export interface RestorePlan {
  backup_id: string;
  backup_name: string;
  generated_at: string;
  applications_to_install: InstalledApp[];
  applications_already_installed: InstalledApp[];
  applications_newer_versions: (InstalledApp & { current_version?: string })[];
  unavailable_applications: (InstalledApp & { reason?: string })[];
  runtimes_to_install: { runtime: string; version: string }[];
  environments_to_reconstruct: DevEnvironment[];
  configs_to_restore: string[];
  conflicts: RestoreConflict[];
}

export interface RestoreReport {
  operation_id: string;
  status: 'completed' | 'partial' | 'cancelled' | 'failed';
  dry_run: boolean;
  restored_applications: string[];
  reconstructed_environments: string[];
  restored_configs: string[];
  skipped_applications: string[];
  failed_operations: { name: string; reason: string }[];
  finished_at: string;
}

export interface ConnectedDevice {
  id: string;
  name: string;
  distro: string;
  version: string;
  architecture: string;
  last_sync_at: string | null;
  last_backup_at: string | null;
  backup_count?: number;
  is_current?: boolean;
}

export interface HealthSummary {
  system: SystemInfo;
  managers: PackageManagerStatus[];
  installed_package_count: number;
  pending_updates_count: number;
  backup_health: {
    local_backup_count: number;
    last_local_backup_at: string | null;
    total_local_bytes: number;
    status: 'healthy' | 'needs_backup' | 'warning';
  };
  recent_errors: EngineEvent[];
  collected_at: string;
}

export type ActivityCategory =
  | 'applications'
  | 'updates'
  | 'backups'
  | 'restorations'
  | 'environments'
  | 'troubleshooting';

export interface ActivityEntry {
  id: string;
  timestamp: string;
  category: ActivityCategory;
  title: string;
  status: 'success' | 'warning' | 'failure' | 'in_progress';
  detail?: string;
  source: 'engine' | 'cloud';
}

export interface TroubleshootMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  structured?: {
    summary: string;
    probable_cause: string;
    solution: string;
    risk_level: 'low' | 'medium' | 'high';
    commands: { command: string; explanation: string; risk: 'low' | 'medium' | 'high' }[];
    relevant_logs: string[];
  };
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  email_verified: boolean;
  avatar_url?: string;
  created_at?: string;
}
