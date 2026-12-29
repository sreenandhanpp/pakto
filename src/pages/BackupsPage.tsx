import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArchiveRestore,
  Boxes,
  Cloud,
  Edit3,
  Eye,
  GitCompare,
  HardDrive,
  Laptop,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { KpiCard } from '@/components/dashboard/KpiCard';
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
import { CloudSyncNotice, EngineDisconnectedPanel, EmptyState } from '@/components/ui/state-panels';
import { BackupWizardDialog } from '@/components/backups/BackupWizardDialog';
import { useCloudBackups, useConnectedDevices, useLocalBackups } from '@/hooks/usePaktoData';
import { engineClient } from '@/services/engine/engineClient';
import { apiClient } from '@/services/api/apiClient';
import { useApp } from '@/stores/appStore';
import { formatBytes, formatRelativeTime } from '@/utils/cn';
import type { BackupManifest } from '@/types';

export function BackupsPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { engineStatus, authMode } = useApp();
  const isEngineLive = engineStatus.state === 'connected';

  const localQuery = useLocalBackups();
  const cloudQuery = useCloudBackups();
  const devicesQuery = useConnectedDevices();

  const [wizardOpen, setWizardOpen] = useState(params.get('new') === '1');
  const [viewBackup, setViewBackup] = useState<BackupManifest | null>(null);
  const [renameTarget, setRenameTarget] = useState<BackupManifest | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<BackupManifest | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const backups = useMemo(() => {
    const map = new Map<string, BackupManifest>();
    for (const b of localQuery.data ?? []) map.set(b.id, b);
    for (const b of cloudQuery.data ?? []) map.set(b.id, b);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [localQuery.data, cloudQuery.data]);

  const totalBytes = backups.reduce((sum, b) => sum + (b.size_bytes || 0), 0);
  const lastBackup = backups[0] ?? null;

  const handleRename = async () => {
    if (!renameTarget || !renameValue.trim()) return;
    try {
        if (authMode === 'cloud' && !renameTarget.local_path) {
          await apiClient.renameBackup(renameTarget.id, renameValue.trim());
          toast.success('Cloud backup renamed');
        } else {
          toast.info('Local manifest filenames are immutable checksum records. Rename the cloud-synced copy in Pakto Cloud.');
        }
        setRenameTarget(null);
        await queryClient.invalidateQueries({ queryKey: ['engine', 'local-backups'] });
        await queryClient.invalidateQueries({ queryKey: ['api', 'cloud-backups'] });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Rename failed');
      }
    };

    const handleDelete = async () => {
      if (!deleteTarget) return;
      try {
        if (deleteTarget.local_path) {
          await engineClient.deleteLocalBackup(deleteTarget.id);
        } else if (authMode === 'cloud') {
          await apiClient.deleteBackup(deleteTarget.id);
        }
        toast.success('Backup deleted');
        setDeleteTarget(null);
        await queryClient.invalidateQueries({ queryKey: ['engine', 'local-backups'] });
        await queryClient.invalidateQueries({ queryKey: ['api', 'cloud-backups'] });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Delete failed');
      }
    };

    const toggleCompare = (id: string) => {
      setCompareIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 2 ? [prev[1], id] : [...prev, id]
      );
    };

    const compared = compareIds.length === 2 ? backups.filter((b) => compareIds.includes(b.id)) : [];

    return (
      <div className="space-y-5">
        {/* Premium Hero Action Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight">Backup &amp; Restore</h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Protected snapshots of your Linux applications, runtimes &amp; development environments
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="lg" asChild>
              <Link to="/devices">
                <Laptop className="h-4 w-4" />
                Devices
              </Link>
            </Button>
            <Button variant="outline" size="lg" asChild>
              <Link to="/restore">
                <ArchiveRestore className="h-4 w-4" />
                Restore Wizard
              </Link>
            </Button>
            <Button variant="primary" size="lg" onClick={() => setWizardOpen(true)} disabled={!isEngineLive}>
              <UploadCloud className="h-4 w-4" />
              Backup My Environment
            </Button>
          </div>
        </div>

        {authMode !== 'cloud' && <CloudSyncNotice />}
        {!isEngineLive && <EngineDisconnectedPanel compact />}

        {/* Backup Dashboard KPIs */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <KpiCard
            variant="hero"
            icon={ArchiveRestore}
            label="Last Backup"
            value={lastBackup ? formatRelativeTime(lastBackup.created_at) : 'None'}
            sublabel={lastBackup ? lastBackup.name : 'Create a snapshot'}
          />
          <KpiCard
            icon={HardDrive}
            label="Storage Used"
            value={formatBytes(totalBytes)}
            sublabel={`${backups.length} snapshot${backups.length === 1 ? '' : 's'}`}
          />
          <KpiCard
            icon={Cloud}
            label="Apps Backed Up"
            value={lastBackup?.app_count ?? 0}
            sublabel="Latest snapshot"
          />
          <KpiCard
            icon={Boxes}
            label="Environments"
            value={lastBackup?.environment_count ?? 0}
            sublabel="Node, Python & Java"
          />
          <KpiCard
            icon={Laptop}
            label="Connected Devices"
            value={devicesQuery.data?.length ?? (isEngineLive ? 1 : 0)}
            sublabel={authMode === 'cloud' ? 'Cloud linked' : 'Local host'}
            onClick={() => navigate('/devices')}
          />
        </div>

        {/* Inline comparison strip when 2 backups selected */}
        {compared.length === 2 && (
          <Card className="border-primary/30 bg-primary-soft/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <GitCompare className="h-4 w-4 text-primary" />
                <span>Comparing:</span>
                <Badge variant="default">{compared[0].name}</Badge>
                <span className="text-muted-foreground">vs</span>
                <Badge variant="primary">{compared[1].name}</Badge>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span>Apps delta: <strong>{compared[1].app_count - compared[0].app_count}</strong></span>
                <span>Envs delta: <strong>{compared[1].environment_count - compared[0].environment_count}</strong></span>
                <Button size="sm" variant="ghost" onClick={() => setCompareIds([])}>Clear</Button>
              </div>
            </div>
          </Card>
        )}

        {/* Backup History Cards */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <span className="inline-block h-2.5 w-2.5 rounded-[3px] bg-foreground" />
              Backup History
            </h2>
            <span className="text-xs text-muted-foreground">{backups.length} available</span>
          </div>

          {backups.length === 0 ? (
            <EmptyState
              icon={ArchiveRestore}
              title="No backups yet"
              description="Click Backup My Environment to capture your installed applications, runtimes, and selected config files."
              action={
                <Button variant="primary" onClick={() => setWizardOpen(true)} disabled={!isEngineLive}>
                  <UploadCloud className="h-4 w-4" />
                  Backup My Environment
                </Button>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {backups.map((b) => (
                <Card key={b.id} className="p-5 flex flex-col justify-between gap-4 hover:shadow-card-hover transition-shadow">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-foreground truncate">{b.name}</h3>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {b.device_name} · {new Date(b.created_at).toLocaleString()}
                        </p>
                      </div>
                      <Badge
                        variant={
                          b.cloud_status === 'synced'
                            ? 'success'
                            : b.cloud_status === 'failed'
                              ? 'warning'
                              : 'secondary'
                        }
                      >
                        {b.cloud_status === 'synced'
                          ? 'Cloud synced'
                          : b.cloud_status === 'failed'
                            ? 'Sync failed'
                            : 'Local saved'}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="rounded-xl bg-surface-subtle p-2.5">
                        <p className="text-[10px] text-muted-foreground">Apps</p>
                        <p className="mt-0.5 font-semibold tabular-nums">{b.app_count}</p>
                      </div>
                      <div className="rounded-xl bg-surface-subtle p-2.5">
                        <p className="text-[10px] text-muted-foreground">Envs</p>
                        <p className="mt-0.5 font-semibold tabular-nums">{b.environment_count}</p>
                      </div>
                      <div className="rounded-xl bg-surface-subtle p-2.5">
                        <p className="text-[10px] text-muted-foreground">Size</p>
                        <p className="mt-0.5 font-semibold tabular-nums">{formatBytes(b.size_bytes)}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
                      <Badge variant="outline">{b.os_name} {b.os_version}</Badge>
                      <Badge variant="outline" className="font-mono">{b.architecture}</Badge>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                    <div className="flex items-center gap-1">
                      <Button size="icon-sm" variant="ghost" onClick={() => setViewBackup(b)} title="View details">
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => {
                          setRenameTarget(b);
                          setRenameValue(b.name);
                        }}
                        title="Rename"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant={compareIds.includes(b.id) ? 'default' : 'ghost'}
                        onClick={() => toggleCompare(b.id)}
                        title="Compare"
                      >
                        <GitCompare className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleteTarget(b)}
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => navigate(`/restore?backup=${encodeURIComponent(b.id)}`)}
                    >
                      Restore
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>

        <BackupWizardDialog open={wizardOpen} onOpenChange={setWizardOpen} />

        {/* View Backup Details */}
        <Dialog open={!!viewBackup} onOpenChange={(o) => !o && setViewBackup(null)}>
          <DialogContent>
            {viewBackup && (
              <>
                <DialogHeader>
                  <DialogTitle>{viewBackup.name}</DialogTitle>
                  <DialogDescription>
                    {viewBackup.device_name} · {viewBackup.os_name} ({viewBackup.architecture})
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-surface-subtle p-3">
                      <p className="text-[10px] text-muted-foreground">Local Status</p>
                      <p className="font-semibold capitalize">{viewBackup.local_status}</p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle p-3">
                      <p className="text-[10px] text-muted-foreground">Cloud Sync</p>
                      <p className="font-semibold capitalize">{viewBackup.cloud_status.replace('_', ' ')}</p>
                    </div>
                  </div>
                  <div className="rounded-xl bg-surface-subtle p-3">
                    <p className="text-[10px] text-muted-foreground mb-1">Sensitive-file exclusions applied</p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {viewBackup.exclusions?.join(', ') || 'Default exclusions'}
                    </p>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setViewBackup(null)}>Close</Button>
                  <Button
                    variant="primary"
                    onClick={() => {
                      navigate(`/restore?backup=${encodeURIComponent(viewBackup.id)}`);
                      setViewBackup(null);
                    }}
                  >
                    Open Restore Wizard
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* Rename Backup Dialog */}
        <Dialog open={!!renameTarget} onOpenChange={(o) => !o && setRenameTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Rename backup</DialogTitle>
              <DialogDescription>Update the display label for this snapshot.</DialogDescription>
            </DialogHeader>
            <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} />
            <DialogFooter>
              <Button variant="outline" onClick={() => setRenameTarget(null)}>Cancel</Button>
              <Button variant="primary" onClick={() => void handleRename()}>Save name</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Delete Backup Dialog */}
        <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="text-destructive">Delete backup snapshot?</DialogTitle>
              <DialogDescription>
                This permanently removes “{deleteTarget?.name}” from its storage location.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
              <Button variant="destructive" onClick={() => void handleDelete()}>Delete backup</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }
