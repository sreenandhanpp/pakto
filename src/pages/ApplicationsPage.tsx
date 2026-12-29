import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  AppWindow,
  ArrowUpCircle,
  Download,
  Info,
  LayoutGrid,
  List,
  Package,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/controls';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EngineDisconnectedPanel, EmptyState, LoadingCardRows } from '@/components/ui/state-panels';
import { useApplicationsScan } from '@/hooks/usePaktoData';
import { useApp } from '@/stores/appStore';
import { formatBytes } from '@/utils/cn';
import type { InstalledApp, PackageManagerId } from '@/types';

const MANAGER_FILTERS: { id: 'all' | PackageManagerId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'apt', label: 'APT' },
  { id: 'snap', label: 'Snap' },
  { id: 'flatpak', label: 'Flatpak' },
  { id: 'appimage', label: 'AppImage' },
];

export function ApplicationsPage() {
  const [params] = useSearchParams();
  const { engineStatus } = useApp();
  const isEngineLive = engineStatus.state === 'connected';
  const { data, isLoading, isFetching, refetch } = useApplicationsScan();

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState(params.get('q') || '');
  const [managerFilter, setManagerFilter] = useState<'all' | PackageManagerId>('all');
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  const [sortBy, setSortBy] = useState<'name' | 'size' | 'manager'>('size');
  const [page, setPage] = useState(1);
  const pageSize = 24;

  const [selectedApp, setSelectedApp] = useState<InstalledApp | null>(null);
  const [uninstallTarget, setUninstallTarget] = useState<InstalledApp | null>(null);
  const [installOpen, setInstallOpen] = useState(false);
  const [installName, setInstallName] = useState('');
  const [installManager, setInstallManager] = useState<PackageManagerId>('apt');

  const duplicateCount = useMemo(
    () => (data?.applications ?? []).filter((a) => (a.duplicate_ids?.length ?? 0) > 0).length,
    [data]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = [...(data?.applications ?? [])];
    if (managerFilter !== 'all') {
      rows = rows.filter((a) => a.package_manager === managerFilter);
    }
    if (onlyDuplicates) {
      rows = rows.filter((a) => (a.duplicate_ids?.length ?? 0) > 0);
    }
    if (q) {
      rows = rows.filter(
        (a) =>
          a.display_name.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.section.toLowerCase().includes(q)
      );
    }
    rows.sort((a, b) => {
      if (sortBy === 'name') return a.display_name.localeCompare(b.display_name);
      if (sortBy === 'manager') return a.package_manager.localeCompare(b.package_manager);
      return b.size_bytes - a.size_bytes;
    });
    return rows;
  }, [data, search, managerFilter, onlyDuplicates, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const confirmInstall = () => {
    if (!installName.trim()) {
      toast.error('Enter a package name to install');
      return;
    }
    setInstallOpen(false);
    toast.warning(
      `Elevation required: installing "${installName.trim()}" via ${installManager.toUpperCase()} requires pkexec/sudo approval in your desktop engine.`,
      { duration: 5000 }
    );
    setInstallName('');
  };

  const confirmUninstall = () => {
    if (!uninstallTarget) return;
    const name = uninstallTarget.display_name;
    const mgr = uninstallTarget.package_manager.toUpperCase();
    setUninstallTarget(null);
    toast.warning(
      `Elevation required: removing "${name}" (${mgr}) must be authorized via pkexec/sudo in the local engine.`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Applications</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {data
              ? `${data.total_packages} total packages across APT, Snap, Flatpak & AppImage`
              : 'Unified Linux software inventory'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={!isEngineLive || isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Rescan
          </Button>
          <Button variant="primary" size="sm" onClick={() => setInstallOpen(true)} disabled={!isEngineLive}>
            <Download className="h-3.5 w-3.5" />
            Install application
          </Button>
        </div>
      </div>

      {!isEngineLive ? (
        <EngineDisconnectedPanel />
      ) : (
        <>
          {/* Filter & View Controls */}
          <Card className="p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                <div className="relative flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search packages by name or description..."
                    className="pl-9 h-9"
                  />
                </div>
                <div className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-subtle p-1">
                  {MANAGER_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setManagerFilter(f.id);
                        setPage(1);
                      }}
                      className={`rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                        managerFilter === f.id
                          ? 'bg-surface-ink text-surface-ink-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant={onlyDuplicates ? 'default' : 'outline'}
                  onClick={() => {
                    setOnlyDuplicates((v) => !v);
                    setPage(1);
                  }}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Duplicates ({duplicateCount})
                </Button>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'name' | 'size' | 'manager')}
                  aria-label="Sort applications"
                  className="h-9 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="size">Sort: Size</option>
                  <option value="name">Sort: Name</option>
                  <option value="manager">Sort: Manager</option>
                </select>
                <div className="inline-flex items-center rounded-full border border-border bg-surface-subtle p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`rounded-full p-1.5 ${viewMode === 'grid' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground'}`}
                    aria-label="Grid view"
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`rounded-full p-1.5 ${viewMode === 'list' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground'}`}
                    aria-label="List view"
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </Card>

          {isLoading ? (
            <LoadingCardRows count={4} />
          ) : paginated.length === 0 ? (
            <EmptyState
              icon={AppWindow}
              title="No matching applications"
              description="Try clearing your search query or switching package manager filters."
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearch('');
                    setManagerFilter('all');
                    setOnlyDuplicates(false);
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          ) : viewMode === 'grid' ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {paginated.map((app) => (
                <Card key={app.id} className="flex flex-col justify-between p-4 hover:shadow-card-hover transition-all">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-subtle text-primary">
                        <Package className="h-5 w-5" />
                      </div>
                      <div className="flex flex-wrap justify-end gap-1">
                        <Badge variant="outline">{app.package_manager.toUpperCase()}</Badge>
                        {(app.duplicate_ids?.length ?? 0) > 0 && (
                          <Badge variant="warning">Duplicate</Badge>
                        )}
                      </div>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-foreground truncate" title={app.display_name}>
                      {app.display_name}
                    </h3>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground truncate">v{app.version}</p>
                    <p className="mt-2 line-clamp-2 text-[11px] text-muted-foreground min-h-[2.2em]">
                      {app.description || `Installed in ${app.install_location}`}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3">
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {app.size_bytes > 0 ? formatBytes(app.size_bytes) : app.section}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon-sm" onClick={() => setSelectedApp(app)} title="Details">
                        <Info className="h-3.5 w-3.5" />
                      </Button>
                      {app.update_available && (
                        <Button variant="ghost" size="icon-sm" title="Update available">
                          <ArrowUpCircle className="h-3.5 w-3.5 text-primary" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setUninstallTarget(app)}
                        title="Uninstall"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface-ink text-surface-ink-foreground text-[11px] font-semibold">
                      <th className="px-4 py-3 first:rounded-tl-2xl">Application</th>
                      <th className="px-4 py-3">Version</th>
                      <th className="px-4 py-3">Manager</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Size</th>
                      <th className="px-4 py-3 text-right last:rounded-tr-2xl">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 text-xs">
                    {paginated.map((app) => (
                      <tr key={app.id} className="hover:bg-accent/40 transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-foreground">{app.display_name}</p>
                          <p className="text-[11px] text-muted-foreground truncate max-w-md">{app.description}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">{app.version}</td>
                        <td className="px-4 py-3">
                          <Badge variant="outline">{app.package_manager.toUpperCase()}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          {(app.duplicate_ids?.length ?? 0) > 0 ? (
                            <Badge variant="warning">Duplicate</Badge>
                          ) : (
                            <Badge variant="success">Installed</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-muted-foreground">
                          {app.size_bytes > 0 ? formatBytes(app.size_bytes) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button size="sm" variant="ghost" onClick={() => setSelectedApp(app)}>
                              Details
                            </Button>
                            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setUninstallTarget(app)}>
                              Uninstall
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {/* Pagination */}
          {filtered.length > pageSize && (
            <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
              <span>
                Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of {filtered.length}
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <span className="tabular-nums font-medium text-foreground">
                  {page} / {totalPages}
                </span>
                <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* App Details Dialog */}
      <Dialog open={!!selectedApp} onOpenChange={(o) => !o && setSelectedApp(null)}>
        <DialogContent>
          {selectedApp && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span>{selectedApp.display_name}</span>
                  <Badge variant="outline">{selectedApp.package_manager.toUpperCase()}</Badge>
                </DialogTitle>
                <DialogDescription>{selectedApp.description || 'No description provided by package metadata.'}</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-surface-subtle p-3">
                  <p className="text-[10px] text-muted-foreground">Version</p>
                  <p className="mt-0.5 font-mono font-medium">{selectedApp.version}</p>
                </div>
                <div className="rounded-xl bg-surface-subtle p-3">
                  <p className="text-[10px] text-muted-foreground">Installed Size</p>
                  <p className="mt-0.5 font-medium">{selectedApp.size_bytes > 0 ? formatBytes(selectedApp.size_bytes) : 'Unknown'}</p>
                </div>
                <div className="col-span-2 rounded-xl bg-surface-subtle p-3">
                  <p className="text-[10px] text-muted-foreground">Install Location</p>
                  <p className="mt-0.5 font-mono text-[11px] break-all">{selectedApp.install_location}</p>
                </div>
                {(selectedApp.duplicate_ids?.length ?? 0) > 0 && (
                  <div className="col-span-2 rounded-xl border border-warning/30 bg-warning-soft/50 p-3 text-warning">
                    <p className="font-semibold">Duplicate detected across package managers</p>
                    <p className="mt-1 font-mono text-[11px]">{selectedApp.duplicate_ids?.join(', ')}</p>
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelectedApp(null)}>Close</Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setUninstallTarget(selectedApp);
                    setSelectedApp(null);
                  }}
                >
                  Uninstall
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Install Confirmation Dialog */}
      <Dialog open={installOpen} onOpenChange={setInstallOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Install application</DialogTitle>
            <DialogDescription>
              Specify the package identifier and manager. Installation requires explicit elevation approval.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="install-pkg">Package name / ID</Label>
              <Input
                id="install-pkg"
                placeholder="e.g. ripgrep, org.gnome.TextEditor, code"
                value={installName}
                onChange={(e) => setInstallName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="install-mgr">Package manager</Label>
              <select
                id="install-mgr"
                value={installManager}
                onChange={(e) => setInstallManager(e.target.value as PackageManagerId)}
                className="flex h-9 w-full rounded-xl border border-input bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="apt">APT</option>
                <option value="snap">Snap</option>
                <option value="flatpak">Flatpak</option>
                <option value="appimage">AppImage</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInstallOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={confirmInstall}>Confirm &amp; install</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Uninstall Confirmation Dialog */}
      <Dialog open={!!uninstallTarget} onOpenChange={(o) => !o && setUninstallTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-4 w-4" />
              Confirm uninstallation
            </DialogTitle>
            <DialogDescription>
              This will remove the selected application from your Linux workstation.
            </DialogDescription>
          </DialogHeader>
          {uninstallTarget && (
            <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-xs space-y-1">
              <p className="font-semibold text-foreground">{uninstallTarget.display_name}</p>
              <p className="font-mono text-[11px] text-muted-foreground">
                {uninstallTarget.package_manager.toUpperCase()} · v{uninstallTarget.version}
              </p>
              <p className="text-[11px] text-muted-foreground pt-1">
                Location: {uninstallTarget.install_location}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setUninstallTarget(null)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmUninstall}>Confirm uninstall</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
