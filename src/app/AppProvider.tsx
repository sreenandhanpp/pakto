import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppContext, configStore, type ThemeMode } from '@/stores/appStore';
import { getEngineStatus, restartEngine, subscribeEngineEvents } from '@/services/engine/engineClient';
import { apiClient, clearAuthTokens } from '@/services/api/apiClient';
import type { EngineEvent, EngineStatus, UserProfile } from '@/types';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(() => configStore.getTheme());
  const [user, setUser] = useState<UserProfile | null>(() => configStore.getCachedUser());
  const [authMode, setAuthMode] = useState<'cloud' | 'local'>(() => configStore.getAuthMode());
  const [apiBaseUrl, setApiBaseUrlState] = useState<string>(() => configStore.getApiBaseUrl());
  const [latestEvents, setLatestEvents] = useState<EngineEvent[]>([]);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>({
    state: 'starting',
    mode: 'disconnected',
    message: 'Probing local Python engine...',
  });

  const resolvedTheme: 'light' | 'dark' = useMemo(() => {
    if (theme === 'system') {
      return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
    }
    return theme;
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [resolvedTheme]);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
    configStore.setTheme(mode);
  }, []);

  const setApiBaseUrl = useCallback((url: string) => {
    const cleaned = url.replace(/\/+$/, '');
    setApiBaseUrlState(cleaned);
    configStore.setApiBaseUrl(cleaned);
  }, []);

  const setSession = useCallback((nextUser: UserProfile | null, mode: 'cloud' | 'local') => {
    setUser(nextUser);
    setAuthMode(mode);
    configStore.setCachedUser(nextUser);
    configStore.setAuthMode(mode);
  }, []);

  const logout = useCallback(async () => {
    if (authMode === 'cloud') {
      await apiClient.logout();
    } else {
      await clearAuthTokens();
    }
    setUser(null);
    setAuthMode('local');
    configStore.setCachedUser(null);
    configStore.setAuthMode('local');
  }, [authMode]);

  const refreshEngineStatus = useCallback(async () => {
    setEngineStatus((prev) => ({ ...prev, state: 'starting', message: 'Connecting to local Python engine...' }));
    const next = await getEngineStatus();
    if (next.state === 'unavailable') {
      const restarted = await restartEngine().catch(() => next);
      setEngineStatus(restarted);
      return;
    }
    setEngineStatus(next);
  }, []);

  useEffect(() => {
    void refreshEngineStatus();
    let unsub: (() => void) | undefined;
    void subscribeEngineEvents((evt) => {
      setLatestEvents((prev) => [evt, ...prev].slice(0, 50));
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      if (unsub) unsub();
    };
  }, [refreshEngineStatus]);

  const clearEvents = useCallback(() => setLatestEvents([]), []);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      resolvedTheme,
      user,
      authMode,
      setSession,
      logout,
      engineStatus,
      refreshEngineStatus,
      latestEvents,
      clearEvents,
      apiBaseUrl,
      setApiBaseUrl,
    }),
    [
      theme,
      setTheme,
      resolvedTheme,
      user,
      authMode,
      setSession,
      logout,
      engineStatus,
      refreshEngineStatus,
      latestEvents,
      clearEvents,
      apiBaseUrl,
      setApiBaseUrl,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
