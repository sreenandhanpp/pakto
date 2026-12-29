import { useQuery } from '@tanstack/react-query';
import { engineClient } from '@/services/engine/engineClient';
import { apiClient } from '@/services/api/apiClient';
import { useApp } from '@/stores/appStore';

export function useSystemInfo() {
  const { engineStatus } = useApp();
  return useQuery({
    queryKey: ['engine', 'system-info'],
    queryFn: engineClient.getSystemInfo,
    enabled: engineStatus.state === 'connected',
    staleTime: 30_000,
    retry: 1,
  });
}

export function useApplicationsScan() {
  const { engineStatus } = useApp();
  return useQuery({
    queryKey: ['engine', 'apps'],
    queryFn: () => engineClient.listApplications(300),
    enabled: engineStatus.state === 'connected',
    staleTime: 60_000,
    retry: 1,
  });
}

export function usePackageManagers() {
  const { engineStatus } = useApp();
  return useQuery({
    queryKey: ['engine', 'managers'],
    queryFn: engineClient.getPackageManagers,
    enabled: engineStatus.state === 'connected',
    staleTime: 60_000,
    retry: 1,
  });
}

export function useUpdatesCheck() {
  const { engineStatus } = useApp();
  return useQuery({
    queryKey: ['engine', 'updates'],
    queryFn: engineClient.checkUpdates,
    enabled: engineStatus.state === 'connected',
    staleTime: 120_000,
    retry: 1,
  });
}

export function useEnvironmentsScan() {
  const { engineStatus } = useApp();
  return useQuery({
    queryKey: ['engine', 'environments'],
    queryFn: engineClient.listEnvironments,
    enabled: engineStatus.state === 'connected',
    staleTime: 60_000,
    retry: 1,
  });
}

export function useLocalBackups() {
  const { engineStatus } = useApp();
  return useQuery({
    queryKey: ['engine', 'local-backups'],
    queryFn: engineClient.listLocalBackups,
    enabled: engineStatus.state === 'connected',
    staleTime: 15_000,
    retry: 1,
  });
}

export function useCloudBackups() {
  const { authMode } = useApp();
  return useQuery({
    queryKey: ['api', 'cloud-backups'],
    queryFn: apiClient.listBackups,
    enabled: authMode === 'cloud',
    staleTime: 30_000,
    retry: 1,
  });
}

export function useConnectedDevices() {
  const { authMode } = useApp();
  return useQuery({
    queryKey: ['api', 'devices'],
    queryFn: apiClient.listDevices,
    enabled: authMode === 'cloud',
    staleTime: 30_000,
    retry: 1,
  });
}

export function useHealthSummary() {
  const { engineStatus } = useApp();
  return useQuery({
    queryKey: ['engine', 'health'],
    queryFn: engineClient.getHealthSummary,
    enabled: engineStatus.state === 'connected',
    refetchInterval: 30_000,
    retry: 1,
  });
}

export function useLocalActivity() {
  const { engineStatus } = useApp();
  return useQuery({
    queryKey: ['engine', 'activity'],
    queryFn: engineClient.getLocalActivity,
    enabled: engineStatus.state === 'connected',
    staleTime: 15_000,
    retry: 1,
  });
}

export function useCloudActivity() {
  const { authMode } = useApp();
  return useQuery({
    queryKey: ['api', 'activity'],
    queryFn: apiClient.listActivities,
    enabled: authMode === 'cloud',
    staleTime: 30_000,
    retry: 1,
  });
}

export function useApiHealth() {
  const { apiBaseUrl } = useApp();
  return useQuery({
    queryKey: ['api', 'health', apiBaseUrl],
    queryFn: apiClient.checkApiHealth,
    staleTime: 30_000,
    retry: 0,
  });
}
