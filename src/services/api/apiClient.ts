import { configStore } from '@/stores/appStore';
import { isTauriRuntime, PaktoError } from '@/services/errors';
import type {
  ActivityEntry,
  BackupManifest,
  ConnectedDevice,
  InstalledApp,
  RuntimeGroup,
  TroubleshootMessage,
  UserProfile,
} from '@/types';

const ACCESS_TOKEN_KEY = 'pakto.access_token';
const REFRESH_TOKEN_KEY = 'pakto.refresh_token';

async function readSecret(key: string): Promise<string | null> {
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<string | null>('secure_token_get', { key });
    } catch {
      return null;
    }
  }
  return key === ACCESS_TOKEN_KEY
    ? configStore.getFallbackAccessToken()
    : configStore.getFallbackRefreshToken();
}

async function writeSecret(key: string, value: string | null): Promise<void> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    if (value) await invoke('secure_token_set', { key, value });
    else await invoke('secure_token_delete', { key });
    return;
  }
  if (key === ACCESS_TOKEN_KEY) configStore.setFallbackAccessToken(value);
  else configStore.setFallbackRefreshToken(value);
}

export async function clearAuthTokens() {
  await writeSecret(ACCESS_TOKEN_KEY, null);
  await writeSecret(REFRESH_TOKEN_KEY, null);
}

  async function tryRefreshTokens(): Promise<string | null> {
    const refreshToken = await readSecret(REFRESH_TOKEN_KEY);
    if (!refreshToken) return null;
    const baseUrl = configStore.getApiBaseUrl();
    try {
      const res = await fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        await clearAuthTokens();
        return null;
      }
      const data = (await res.json()) as { accessToken?: string; refreshToken?: string };
      if (!data.accessToken) return null;
      await writeSecret(ACCESS_TOKEN_KEY, data.accessToken);
      if (data.refreshToken) await writeSecret(REFRESH_TOKEN_KEY, data.refreshToken);
      return data.accessToken;
    } catch {
      return null;
    }
  }

  async function apiRequest<T>(
    path: string,
    init: RequestInit = {},
    authRequired = true,
    allowRetry = true
  ): Promise<T> {
    const baseUrl = configStore.getApiBaseUrl();
    const token = await readSecret(ACCESS_TOKEN_KEY);

    if (authRequired && !token) {
      throw new PaktoError('AUTH_REQUIRED', 'Sign in to your Pakto account to access cloud sync.');
    }

    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, { ...init, headers });
    } catch (err) {
      throw new PaktoError(
        'NETWORK_UNAVAILABLE',
        `Cannot connect to Pakto API at ${baseUrl}. Check your network or API URL in Settings.`,
        { details: err instanceof Error ? err.message : String(err) }
      );
    }

    if (res.status === 401 && authRequired && allowRetry) {
      const refreshed = await tryRefreshTokens();
      if (refreshed) {
        return apiRequest<T>(path, init, authRequired, false);
      }
      throw new PaktoError('AUTH_REQUIRED', 'Your session expired. Please sign in again.', { status: 401 });
    }

    if (res.status === 401) {
      throw new PaktoError('AUTH_REQUIRED', 'Your session expired. Please sign in again.', { status: 401 });
    }
    if (res.status === 403) {
      throw new PaktoError('PERMISSION_DENIED', 'You do not have permission for this action.', { status: 403 });
    }

    const body = (await res.json().catch(() => null)) as
      | { error?: { code?: string; message?: string }; message?: string }
      | T
      | null;
    if (!res.ok) {
      const errMsg =
      body && typeof body === 'object' && 'error' in body && body.error && typeof body.error === 'object'
        ? String(body.error.message || body.error.code)
        : body && typeof body === 'object' && 'message' in body
          ? String(body.message)
          : `API request failed (${res.status})`;
      throw new PaktoError('OPERATION_FAILED', errMsg, { status: res.status });
    }
    return body as T;
  }

function mapCloudUser(raw: Record<string, any>): UserProfile {
    return {
      id: String(raw.id || raw._id || ''),
      email: String(raw.email || ''),
      name: String(raw.name || ''),
      email_verified: Boolean(raw.emailVerified ?? raw.email_verified),
      avatar_url: raw.avatar || undefined,
      created_at: raw.createdAt || undefined,
    };
  }

  function mapCloudDevice(raw: Record<string, any>): ConnectedDevice {
    return {
      id: String(raw.deviceId || raw._id || ''),
      name: String(raw.deviceName || raw.name || 'Linux Device'),
      distro: String(raw.distribution || 'Linux'),
      version: String(raw.distributionVersion || ''),
      architecture: String(raw.architecture || ''),
      last_sync_at: raw.lastSeen || null,
      last_backup_at: raw.lastBackup || null,
      is_current: raw.deviceId === configStore.getDeviceId(),
    };
  }

  function mapCloudBackup(raw: Record<string, any>): BackupManifest {
    return {
      id: String(raw._id || raw.id || ''),
      name: String(raw.backupName || raw.name || 'Cloud Backup'),
      device_id: raw.deviceId,
      device_name: String(raw.deviceId || 'device'),
      os_name: String(raw.operatingSystem || 'Linux'),
      os_version: '',
      architecture: String(raw.architecture || ''),
      created_at: String(raw.createdAt || new Date().toISOString()),
      local_status: 'missing',
      cloud_status: raw.status === 'completed' ? 'synced' : raw.status === 'failed' ? 'failed' : 'pending',
      status: raw.status === 'completed' ? 'completed' : raw.status === 'failed' ? 'sync_failed' : 'in_progress',
      app_count: Number(raw.applicationCount || 0),
      environment_count: Number(raw.environmentCount || 0),
      size_bytes: Number(raw.archiveSize || 0),
      includes: { apps: true, runtimes: true, environments: true, settings: true, configs: [] },
      exclusions: [],
    };
  }

  export const apiClient = {
        // Authentication (matches pakto-backend /api/v1/auth/*)
        async login(email: string, password: string): Promise < { user: UserProfile; accessToken: string } > {
          const data = await apiRequest<{
            user: Record<string, any>;
            accessToken: string;
            refreshToken?: string;
          }>(
            '/auth/login',
            { method: 'POST', body: JSON.stringify({ email, password, deviceId: configStore.getDeviceId() }) },
            false
          );
      await writeSecret(ACCESS_TOKEN_KEY, data.accessToken);
      if (data.refreshToken) await writeSecret(REFRESH_TOKEN_KEY, data.refreshToken);
      return { user: mapCloudUser(data.user), accessToken: data.accessToken };
    },

        async register(payload: { name: string; email: string; password: string }): Promise < { user: UserProfile } > {
          const data = await apiRequest<{
            user: Record<string, any>;
            accessToken?: string;
            refreshToken?: string;
          }>(
            '/auth/register',
            { method: 'POST', body: JSON.stringify({ ...payload, deviceId: configStore.getDeviceId() }) },
            false
          );
      if (data.accessToken) await writeSecret(ACCESS_TOKEN_KEY, data.accessToken);
      if (data.refreshToken) await writeSecret(REFRESH_TOKEN_KEY, data.refreshToken);
      return { user: mapCloudUser(data.user) };
    },

    forgotPassword: (email: string) =>
      apiRequest<{ sent: boolean }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }, false),

    verifyEmail: (email: string, code: string) =>
      apiRequest<{ verified: boolean }>('/auth/verify-email', { method: 'POST', body: JSON.stringify({ email, code }) }, false),

    async me(): Promise<UserProfile> {
      const raw = await apiRequest<Record<string, any>>('/auth/me');
      return mapCloudUser(raw);
    },

    async logout() {
      try {
        await apiRequest('/auth/logout', { method: 'POST' }, true);
      } catch {
        // always clear local credentials
      } finally {
        await clearAuthTokens();
      }
    },

    // Devices (matches pakto-backend /api/v1/devices/*)
    async listDevices(): Promise<ConnectedDevice[]> {
      const res = await apiRequest<{ devices: Record<string, any>[] }>('/devices');
      return (res.devices || []).map(mapCloudDevice);
    },

    async registerDevice(payload: {
      name: string;
      distro: string;
      version: string;
      architecture: string;
    }): Promise<ConnectedDevice> {
      const raw = await apiRequest<Record<string, any>>('/devices/register', {
        method: 'POST',
        body: JSON.stringify({
          deviceId: configStore.getDeviceId(),
          deviceName: payload.name,
          distribution: payload.distro,
          distributionVersion: payload.version,
          architecture: payload.architecture,
        }),
      });
      const mapped = mapCloudDevice(raw);
      configStore.setDeviceId(mapped.id);
      return mapped;
    },

    async renameDevice(deviceId: string, name: string): Promise<ConnectedDevice> {
      const raw = await apiRequest<Record<string, any>>(`/devices/${encodeURIComponent(deviceId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ deviceName: name }),
      });
      return mapCloudDevice(raw);
    },

    disconnectDevice: (deviceId: string) =>
      apiRequest<{ deleted: boolean }>(`/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' }),

    // Applications & Environments sync (matches pakto-backend)
    syncApplications: (deviceId: string, applications: InstalledApp[]) =>
        apiRequest<{ syncedCount: number }> ('/applications/sync', {
          method: 'POST',
          body: JSON.stringify({
            deviceId,
            applications: applications.map((a) => ({
              applicationName: a.display_name,
              packageIdentifier: a.name,
              version: a.version,
              packageManager: a.package_manager,
              category: a.section,
            })),
          }),
        }),

        syncEnvironments: (deviceId: string, runtimes: RuntimeGroup[]) =>
          apiRequest<{ syncedCount: number }> ('/environments/sync', {
            method: 'POST',
            body: JSON.stringify({
              deviceId,
              environments: runtimes.flatMap((rt) =>
                rt.environments.map((e) => ({
                  environmentName: e.name,
                  environmentType: e.manager,
                  runtime: rt.runtime,
                  runtimeVersion: e.version,
                  installationPath: e.install_location,
                }))
              ),
            }),
          }),

            // Backups — exact 3-step R2 workflow matching pakto-backend /api/v1/backups/*
            async listBackups(): Promise<BackupManifest[]> {
              const res = await apiRequest<{ items: Record<string, any>[] }>('/backups');
              return (res.items || []).map(mapCloudBackup);
            },

            async getBackup(id: string): Promise<BackupManifest> {
              const raw = await apiRequest<Record<string, any>>(`/backups/${encodeURIComponent(id)}`);
              return mapCloudBackup(raw);
            },

            async renameBackup(id: string, name: string): Promise<BackupManifest> {
              const raw = await apiRequest<Record<string, any>>(`/backups/${encodeURIComponent(id)}`, {
                method: 'PATCH',
                body: JSON.stringify({ backupName: name }),
              });
              return mapCloudBackup(raw);
            },

            deleteBackup: (id: string) =>
              apiRequest<{ deleted: boolean }>(`/backups/${encodeURIComponent(id)}`, { method: 'DELETE' }),

            async uploadManifestAndArchive(manifest: BackupManifest, archiveBlob?: Blob): Promise<BackupManifest> {
              const created = await apiRequest<Record<string, any>>('/backups', {
                method: 'POST',
                body: JSON.stringify({
                  deviceId: manifest.device_id || configStore.getDeviceId(),
                  backupName: manifest.name,
                  backupType: 'full_environment',
                  manifest,
                  hasArchive: Boolean(archiveBlob),
                  applicationCount: manifest.app_count,
                  environmentCount: manifest.environment_count,
                  configurationCount: manifest.includes?.configs?.length || 0,
                  operatingSystem: manifest.os_name,
                  architecture: manifest.architecture || 'x86_64',
                }),
              });

              if (!archiveBlob) {
                return mapCloudBackup(created);
              }

              const backupId = String(created._id);
              const session = await apiRequest<{ mode: 'single' | 'multipart'; uploadUrl?: string }>(
                `/backups/${encodeURIComponent(backupId)}/upload-session`,
                {
                  method: 'POST',
                  body: JSON.stringify({
                    filename: `${backupId}.tar.gz.enc`,
                    contentType: archiveBlob.type || 'application/octet-stream',
                    sizeBytes: archiveBlob.size,
                    multipart: false,
                  }),
                }
              );

              if (!session.uploadUrl) {
                throw new PaktoError('CLOUD_SYNC_FAILED', 'Backend did not return a pre-signed upload URL.');
              }

              const putRes = await fetch(session.uploadUrl, {
                method: 'PUT',
                headers: { 'Content-Type': archiveBlob.type || 'application/octet-stream' },
                body: archiveBlob,
              });
                if (!putRes.ok) {
                  throw new PaktoError('CLOUD_SYNC_FAILED', `R2 upload failed (${putRes.status}). Local backup remains safe.`);
                }

                const verified = await apiRequest<{ verified: boolean; backup: Record<string, any> }>(
                  `/backups/${encodeURIComponent(backupId)}/upload-complete`,
                  {
                    method: 'POST',
                    body: JSON.stringify({ expectedSizeBytes: archiveBlob.size }),
                  }
                );
                return mapCloudBackup(verified.backup);
              },

                  requestDownloadUrl: (backupId: string) =>
                    apiRequest<{ downloadUrl: string; expiresIn: number }>(`/backups/${encodeURIComponent(backupId)}/download-url`, {
                      method: 'POST',
                    }),

                  // Activities (matches pakto-backend /api/v1/activities)
                  async listActivities(): Promise<ActivityEntry[]> {
                    const res = await apiRequest<{ items: Record<string, any>[] }>('/activities');
                    return (res.items || []).map((a) => ({
                      id: String(a._id || a.id),
                      timestamp: String(a.timestamp),
                      category: (a.operationType || 'applications') as ActivityEntry['category'],
                      title: String(a.description || ''),
                      status: a.status,
                      detail: a.deviceId ? `Device: ${a.deviceId}` : undefined,
                      source: 'cloud',
                    }));
                  },

                      // AI Troubleshooting (matches pakto-backend /api/v1/ai/diagnose)
                      async askTroubleshooter(
                        prompt: string,
                        context?: { distribution?: string; packageManager?: string; logs?: string[] }
                      ): Promise<TroubleshootMessage['structured']> {
                        const raw = await apiRequest<{
                          summary: string;
                          probableCause: string;
                          suggestedFix: string;
                          commands: Array<{ command: string; explanation: string; riskLevel: 'low' | 'medium' | 'high' }>;
                          riskLevel: 'low' | 'medium' | 'high';
                        }>('/ai/diagnose', {
                          method: 'POST',
                          body: JSON.stringify({
                            distribution: context?.distribution || 'Ubuntu',
                            packageManager: context?.packageManager || 'apt',
                            errorMessage: prompt,
                            logs: context?.logs || [],
                          }),
    });
                  return {
                    summary: raw.summary,
                    probable_cause: raw.probableCause,
                    solution: raw.suggestedFix,
                    risk_level: raw.riskLevel,
                    commands: (raw.commands || []).map((c) => ({
                      command: c.command,
                      explanation: c.explanation,
                      risk: c.riskLevel,
                    })),
                    relevant_logs: context?.logs || [],
                  };
                },

                  // Health probe
                    async checkApiHealth(): Promise<{
                      ok: boolean;
                      latency_ms?: number;
                      r2Configured?: boolean;
                      aiConfigured?: boolean;
                      message?: string;
                    }> {
                      const base = configStore.getApiBaseUrl();
                      const start = performance.now();
                      try {
                        const controller = new AbortController();
                        const timer = setTimeout(() => controller.abort(), 3000);
                        const res = await fetch(`${base}/health`, { signal: controller.signal });
                        clearTimeout(timer);
                        const data = (await res.json().catch(() => ({}))) as { r2Configured?: boolean; aiConfigured?: boolean };
                        return {
                          ok: res.ok,
                          latency_ms: Math.round(performance.now() - start),
                          r2Configured: Boolean(data.r2Configured),
                          aiConfigured: Boolean(data.aiConfigured),
                          message: res.ok ? `Connected (${res.status})` : `HTTP ${res.status}`,
                        };
                      } catch {
                        return { ok: false, message: `Unreachable at ${base}` };
                      }
                    },
                  };
