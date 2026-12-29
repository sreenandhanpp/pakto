import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArchiveRestore, Edit3, Laptop, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CloudSyncNotice } from '@/components/ui/state-panels';
import { useConnectedDevices, useLocalBackups, useSystemInfo } from '@/hooks/usePaktoData';
import { apiClient } from '@/services/api/apiClient';
import { useApp } from '@/stores/appStore';
import { formatRelativeTime } from '@/utils/cn';
import type { ConnectedDevice } from '@/types';

export function DevicesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { authMode } = useApp();
  const sysQuery = useSystemInfo();
  const localBackupsQuery = useLocalBackups();
  const devicesQuery = useConnectedDevices();

  const [renameTarget, setRenameTarget] = useState<ConnectedDevice | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Show current local machine authentically alongside cloud-synced devices
  const localHost: ConnectedDevice | null = sysQuery.data
    ? {
        id: 'local-host',
        name: sysQuery.data.hostname,
        distro: sysQuery.data.distro_name,
        version: sysQuery.data.distro_version,
        architecture: sysQuery.data.architecture,
        last_sync_at: null,
        last_backup_at: localBackupsQuery.data?.[0]?.created_at ?? null,
        backup_count: localBackupsQuery.data?.length ?? 0,
        is_current: true,
      }
    : null;

  const devices: ConnectedDevice[] =
    authMode === 'cloud' && devicesQuery.data?.length
      ? devicesQuery.data
      : localHost
      ? [localHost]
      : [];

  const handleRename = async () => {
    if (!renameTarget || !renameValue.trim()) return;
    if (renameTarget.id === 'local-host') {
      toast.info('Register this device to your Pakto Cloud account to set a custom label.');
      setRenameTarget(null);
      return;
    }
    try {
      await apiClient.renameDevice(renameTarget.id, renameValue.trim());
      toast.success('Device renamed');
      setRenameTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['api', 'devices'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rename failed');
    }
  };

  const handleDisconnect = async (device: ConnectedDevice) => {
    if (device.id === 'local-host') {
      toast.info('The current host cannot be disconnected from local engine mode.');
      return;
    }
    try {
      await apiClient.disconnectDevice(device.id);
      toast.success(`Disconnected ${device.name}`);
      await queryClient.invalidateQueries({ queryKey: ['api', 'devices'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Disconnect failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Connected Devices</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Manage Linux workstations and restore backups across compatible architectures
          </p>
        </div>
        <Button variant="primary" size="sm" asChild>
          <Link to="/register-device">
            <Plus className="h-3.5 w-3.5" />
            Register this device
          </Link>
        </Button>
      </div>

      {authMode !== 'cloud' && <CloudSyncNotice message="Showing this workstation via the local engine. Sign in to view and restore backups from other Linux devices." />}

      {devices.length === 0 ? (
        <Card className="p-10 text-center text-xs text-muted-foreground">
          No devices detected yet. Start the local engine or sign in to Pakto Cloud.
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {devices.map((d) => (
            <Card key={d.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-subtle text-primary">
                      <Laptop className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold truncate">{d.name}</h3>
                      <p className="text-[11px] text-muted-foreground truncate">{d.distro}</p>
                    </div>
                  </div>
                  {d.is_current && <Badge variant="success">This device</Badge>}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-surface-subtle p-2.5">
                    <p className="text-[10px] text-muted-foreground">Version / Arch</p>
                    <p className="mt-0.5 font-mono text-[11px] font-medium">{d.version || '—'} · {d.architecture}</p>
                  </div>
                  <div className="rounded-xl bg-surface-subtle p-2.5">
                    <p className="text-[10px] text-muted-foreground">Last Backup</p>
                    <p className="mt-0.5 font-medium">{formatRelativeTime(d.last_backup_at)}</p>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Last sync: {d.last_sync_at ? formatRelativeTime(d.last_sync_at) : 'Local only'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                <div className="flex items-center gap-1">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    title="Rename device"
                    onClick={() => {
                      setRenameTarget(d);
                      setRenameValue(d.name);
                    }}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </Button>
                  {!d.is_current && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      title="Disconnect device"
                      onClick={() => void handleDisconnect(d)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => navigate('/backups')}>
                    View backups
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => navigate('/restore')}>
                    <ArchiveRestore className="h-3.5 w-3.5" />
                    Restore
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!renameTarget} onOpenChange={(o) => !o && setRenameTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename device</DialogTitle>
            <DialogDescription>Give this workstation a recognizable label across backups.</DialogDescription>
          </DialogHeader>
          <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button variant="primary" onClick={() => void handleRename()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
