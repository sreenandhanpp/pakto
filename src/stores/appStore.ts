import { createContext, useContext } from 'react';
import type { EngineEvent, EngineStatus, UserProfile } from '@/types';

export type ThemeMode = 'light' | 'dark' | 'system';

const STORAGE_KEYS = {
  theme: 'pakto.theme',
  apiUrl: 'pakto.apiUrl',
  exclusions: 'pakto.exclusions',
  authMode: 'pakto.authMode', // 'cloud' | 'local'
  user: 'pakto.user',
  accessToken: 'pakto.accessToken',
  refreshToken: 'pakto.refreshToken',
  deviceId: 'pakto.deviceId',
  schedule: 'pakto.backupSchedule',
  updatePrefs: 'pakto.updatePrefs',
} as const;

export const DEFAULT_API_URL =
  import.meta.env.VITE_PAKTO_API_URL || 'http://localhost:4000/api/v1';

export const DEFAULT_BACKUP_EXCLUSIONS = [
  '~/.ssh/*',
  '~/.gnupg/*',
  '~/.aws/*',
  '~/.azure/*',
  '~/.config/gcloud/*',
  '~/.kube/config',
  '~/.docker/config.json',
  '**/.env',
  '**/.env.*',
  '**/*.pem',
  '**/*.key',
  '**/id_rsa*',
  '**/id_ed25519*',
  '~/.config/google-chrome/*/Cookies',
  '~/.config/google-chrome/*/Login Data',
  '~/.mozilla/firefox/*/cookies.sqlite',
  '~/.mozilla/firefox/*/logins.json',
  '~/.local/share/keyrings/*',
  '**/*.kdbx',
  '**/.git-credentials',
  '**/.npmrc',
  '**/.pypirc',
];

export const configStore = {
  getTheme(): ThemeMode {
    const v = localStorage.getItem(STORAGE_KEYS.theme);
    return v === 'dark' || v === 'system' ? v : 'light';
  },
  setTheme(mode: ThemeMode) {
    localStorage.setItem(STORAGE_KEYS.theme, mode);
  },
  getApiBaseUrl(): string {
    return localStorage.getItem(STORAGE_KEYS.apiUrl) || DEFAULT_API_URL;
  },
  setApiBaseUrl(url: string) {
    localStorage.setItem(STORAGE_KEYS.apiUrl, url.replace(/\/+$/, ''));
  },
    getDeviceId(): string {
      let id = localStorage.getItem(STORAGE_KEYS.deviceId);
      if (!id) {
        id = `dev_${crypto.randomUUID().slice(0, 12)}`;
        localStorage.setItem(STORAGE_KEYS.deviceId, id);
      }
      return id;
    },
      setDeviceId(id: string) {
        localStorage.setItem(STORAGE_KEYS.deviceId, id);
      },
      getExclusions(): string[] {
        try {
          const raw = localStorage.getItem(STORAGE_KEYS.exclusions);
          if (!raw) return DEFAULT_BACKUP_EXCLUSIONS;
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed : DEFAULT_BACKUP_EXCLUSIONS;
        } catch {
          return DEFAULT_BACKUP_EXCLUSIONS;
        }
      },
      setExclusions(patterns: string[]) {
        localStorage.setItem(STORAGE_KEYS.exclusions, JSON.stringify(patterns));
      },
      getAuthMode(): 'cloud' | 'local' {
        return localStorage.getItem(STORAGE_KEYS.authMode) === 'cloud' ? 'cloud' : 'local';
      },
      setAuthMode(mode: 'cloud' | 'local') {
        localStorage.setItem(STORAGE_KEYS.authMode, mode);
      },
      getCachedUser(): UserProfile | null {
        try {
          const raw = localStorage.getItem(STORAGE_KEYS.user);
          return raw ? (JSON.parse(raw) as UserProfile) : null;
        } catch {
          return null;
        }
      },
      setCachedUser(user: UserProfile | null) {
        if (user) localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
        else localStorage.removeItem(STORAGE_KEYS.user);
      },
        getFallbackAccessToken(): string | null {
          return sessionStorage.getItem(STORAGE_KEYS.accessToken);
        },
          setFallbackAccessToken(token: string | null) {
            if (token) sessionStorage.setItem(STORAGE_KEYS.accessToken, token);
            else sessionStorage.removeItem(STORAGE_KEYS.accessToken);
          },
          getFallbackRefreshToken(): string | null {
            return sessionStorage.getItem(STORAGE_KEYS.refreshToken);
          },
          setFallbackRefreshToken(token: string | null) {
            if (token) sessionStorage.setItem(STORAGE_KEYS.refreshToken, token);
            else sessionStorage.removeItem(STORAGE_KEYS.refreshToken);
          },
          getBackupSchedule(): { enabled: boolean; frequency: 'daily' | 'weekly' | 'manual'; time: string; retentionCount: number } {
            try {
              const raw = localStorage.getItem(STORAGE_KEYS.schedule);
              if (raw) return JSON.parse(raw);
            } catch {
              // fall through
            }
            return { enabled: false, frequency: 'weekly', time: '02:00', retentionCount: 10 };
          },
          setBackupSchedule(v: { enabled: boolean; frequency: 'daily' | 'weekly' | 'manual'; time: string; retentionCount: number }) {
            localStorage.setItem(STORAGE_KEYS.schedule, JSON.stringify(v));
          },
          getUpdatePrefs(): { autoCheck: boolean; includeSnap: boolean; includeFlatpak: boolean; notifyOnSecurity: boolean } {
            try {
              const raw = localStorage.getItem(STORAGE_KEYS.updatePrefs);
              if (raw) return JSON.parse(raw);
            } catch {
              // fall through
            }
            return { autoCheck: true, includeSnap: true, includeFlatpak: true, notifyOnSecurity: true };
          },
          setUpdatePrefs(v: { autoCheck: boolean; includeSnap: boolean; includeFlatpak: boolean; notifyOnSecurity: boolean }) {
            localStorage.setItem(STORAGE_KEYS.updatePrefs, JSON.stringify(v));
          },
        };

        export interface AppContextValue {
          theme: ThemeMode;
          setTheme: (mode: ThemeMode) => void;
          resolvedTheme: 'light' | 'dark';
          user: UserProfile | null;
          authMode: 'cloud' | 'local';
          setSession: (user: UserProfile | null, mode: 'cloud' | 'local') => void;
          logout: () => Promise<void>;
          engineStatus: EngineStatus;
          refreshEngineStatus: () => Promise<void>;
          latestEvents: EngineEvent[];
          clearEvents: () => void;
          apiBaseUrl: string;
          setApiBaseUrl: (url: string) => void;
        }

        export const AppContext = createContext<AppContextValue | null>(null);

        export function useApp() {
          const ctx = useContext(AppContext);
          if (!ctx) throw new Error('useApp must be used inside AppProvider');
          return ctx;
        }
