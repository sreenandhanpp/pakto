import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpCircle,
  CheckCircle2,
  History,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/controls';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlays';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  EngineDisconnectedPanel,
  EmptyState,
  LoadingCardRows,
  OperationProgressCard,
} from '@/components/ui/state-panels';
import { useLocalActivity, useUpdatesCheck } from '@/hooks/usePaktoData';
import { useApp } from '@/stores/appStore';
import { formatRelativeTime } from '@/utils/cn';
import type { PackageUpdate } from '@/types';

export function UpdatesPage() {
  const { engineStatus, latestEvents } = useApp();
  const isEngineLive = engineStatus.state === 'connected';
  const { data, isLoading, isFetching, refetch } = useUpdatesCheck();
  const activityQuery = useLocalActivity();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewPackages, setPreviewPackages] = useState<PackageUpdate[] | null>(null);

  const updates = data?.updates ?? [];
  const updateHistory = (activityQuery.data ?? []).filter((a) => a.category === 'updates');
  const activeEvent = latestEvents.find((e) => e.stage.includes('update'));

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAll = () => {
    if (selectedIds.length === updates.length) setSelectedIds([]);
    else setSelectedIds(updates.map((u) => u.id));
  };

  const openPreview = (list: PackageUpdate[]) => {
    if (list.length === 0) {
      toast.info('Select at least one update to preview.');
      return;
    }
    setPreviewPackages(list);
  };

  const executePreviewedUpdates = () => {
    const count = previewPackages?.length ?? 0;
    setPreviewPackages(null);
    toast.warning(
      `Elevation required: upgrading ${count} package(s) requires pkexec/sudo approval via the local engine.`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Updates</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {data
              ? `${updates.length} available · last checked ${formatRelativeTime(data.checked_at)}`
              : 'Monitor and preview package upgrades across managers'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={!isEngineLive || isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Check for updates
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!isEngineLive || selectedIds.length === 0}
            onClick={() => openPreview(updates.filter((u) => selectedIds.includes(u.id)))}
          >
            Update selected ({selectedIds.length})
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!isEngineLive || updates.length === 0}
            onClick={() => openPreview(updates)}
          >
            <ArrowUpCircle className="h-3.5 w-3.5" />
            Update all
          </Button>
        </div>
      </div>

      {activeEvent && <OperationProgressCard title="Package Update Progress" event={activeEvent} />}

      {!isEngineLive ? (
        <EngineDisconnectedPanel />
      ) : (
        <Tabs defaultValue="available">
          <TabsList>
            <TabsTrigger value="available">Available ({updates.length})</TabsTrigger>
            <TabsTrigger value="history">Update history ({updateHistory.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="available">
            {isLoading ? (
              <LoadingCardRows count={3} />
            ) : updates.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="System is up to date"
                description="No upgradable packages were reported by APT or Flatpak right now."
                action={
                  <Button variant="outline" size="sm" onClick={() => void refetch()}>
                    Re-check now
                  </Button>
                }
              />
            ) : (
              <Card>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-surface-ink text-surface-ink-foreground text-[11px] font-semibold">
                        <th className="w-10 px-4 py-3 first:rounded-tl-2xl">
                          <Checkbox
                            checked={selectedIds.length === updates.length && updates.length > 0}
                            onCheckedChange={toggleAll}
                            aria-label="Select all updates"
                            className="border-white/40 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                          />
                        </th>
                        <th className="px-4 py-3">Package</th>
                        <th className="px-4 py-3">Manager</th>
                        <th className="px-4 py-3">Version change</th>
                        <th className="px-4 py-3 last:rounded-tr-2xl">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60 text-xs">
                      {updates.map((upd) => (
                        <tr key={upd.id} className="hover:bg-accent/40">
                          <td className="px-4 py-3">
                            <Checkbox
                              checked={selectedIds.includes(upd.id)}
                              onCheckedChange={() => toggleId(upd.id)}
                              aria-label={`Select ${upd.name}`}
                            />
                          </td>
                          <td className="px-4 py-3 font-semibold text-foreground">{upd.name}</td>
                          <td className="px-4 py-3">
                            <Badge variant="outline">{upd.package_manager.toUpperCase()}</Badge>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px]">
                            <span className="text-muted-foreground">{upd.current_version}</span>
                            <ArrowRight className="mx-1.5 inline h-3 w-3 text-primary" />
                            <span className="font-semibold text-foreground">{upd.new_version}</span>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="primary">{upd.status}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="history">
            {updateHistory.length === 0 ? (
              <EmptyState
                icon={History}
                title="No update history recorded"
                description="Completed updates performed through Pakto will appear here."
              />
            ) : (
              <Card>
                <CardContent className="divide-y divide-border/60 p-0">
                  {updateHistory.map((item) => (
                    <div key={item.id} className="flex items-center justify-between px-5 py-3.5 text-xs">
                      <div>
                        <p className="font-medium text-foreground">{item.title}</p>
                        {item.detail && <p className="text-[11px] text-muted-foreground">{item.detail}</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge variant={item.status === 'success' ? 'success' : 'warning'}>{item.status}</Badge>
                        <span className="text-[11px] text-muted-foreground">{formatRelativeTime(item.timestamp)}</span>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      )}

      {/* Update Preview Modal */}
      <Dialog open={!!previewPackages} onOpenChange={(o) => !o && setPreviewPackages(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Update Preview</DialogTitle>
            <DialogDescription>
              Review affected packages, version changes, and warnings before authorizing the upgrade.
            </DialogDescription>
          </DialogHeader>
          {previewPackages && (
            <div className="space-y-4 text-xs">
              <div className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning-soft/50 p-3 text-warning">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>System package upgrades modify installed binaries and require local engine elevation.</span>
              </div>
              <div className="max-h-60 overflow-y-auto rounded-xl border border-border divide-y divide-border/60">
                {previewPackages.map((pkg) => (
                  <div key={pkg.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">{pkg.name}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {pkg.current_version} → {pkg.new_version}
                      </p>
                    </div>
                    <Badge variant="outline">{pkg.package_manager.toUpperCase()}</Badge>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-surface-subtle p-3">
                  <p className="text-[10px] text-muted-foreground">Additional installs</p>
                  <p className="mt-1 font-semibold">
                    {previewPackages.reduce((acc, p) => acc + p.additional_installs.length, 0)}
                  </p>
                </div>
                <div className="rounded-xl bg-surface-subtle p-3">
                  <p className="text-[10px] text-muted-foreground">Packages to remove</p>
                  <p className="mt-1 font-semibold">
                    {previewPackages.reduce((acc, p) => acc + p.removals.length, 0)}
                  </p>
                </div>
              </div>
              {previewPackages.some((p) => p.warnings.length > 0) && (
                <div className="rounded-xl border border-warning/30 bg-warning-soft/40 p-3 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5 text-warning">
                    <AlertTriangle className="h-3.5 w-3.5" /> Warnings
                  </p>
                  {previewPackages.flatMap((p) => p.warnings).map((w, i) => (
                    <p key={i} className="text-[11px]">{w}</p>
                  ))}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewPackages(null)}>Cancel</Button>
            <Button variant="primary" onClick={executePreviewedUpdates}>
              Confirm &amp; run updates
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
