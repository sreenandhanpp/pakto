import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AppWindow,
  ArchiveRestore,
  ArrowUpCircle,
  Boxes,
  History,
  Laptop,
  LayoutDashboard,
  Search,
  Settings,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useApplicationsScan, useLocalBackups } from '@/hooks/usePaktoData';

const QUICK_ROUTES = [
  { label: 'Overview', to: '/', icon: LayoutDashboard, group: 'Navigation' },
  { label: 'Applications', to: '/applications', icon: AppWindow, group: 'Navigation' },
  { label: 'Updates', to: '/updates', icon: ArrowUpCircle, group: 'Navigation' },
  { label: 'Environments', to: '/environments', icon: Boxes, group: 'Navigation' },
  { label: 'Backup & Restore', to: '/backups', icon: ArchiveRestore, group: 'Navigation' },
  { label: 'Restore Wizard', to: '/restore', icon: ArchiveRestore, group: 'Workflows' },
  { label: 'Connected Devices', to: '/devices', icon: Laptop, group: 'Workflows' },
  { label: 'AI Troubleshooter', to: '/troubleshooter', icon: Sparkles, group: 'Navigation' },
  { label: 'System Health', to: '/health', icon: Stethoscope, group: 'Navigation' },
  { label: 'Activity History', to: '/activity', icon: History, group: 'Navigation' },
  { label: 'Settings', to: '/settings', icon: Settings, group: 'Navigation' },
];

export function CommandSearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { data: appsData } = useApplicationsScan();
  const { data: backups } = useLocalBackups();

  const q = query.trim().toLowerCase();

  const matchedRoutes = useMemo(
    () => QUICK_ROUTES.filter((r) => !q || r.label.toLowerCase().includes(q)),
    [q]
  );

  const matchedApps = useMemo(() => {
    if (!q || !appsData?.applications) return [];
    return appsData.applications
      .filter((a) => a.display_name.toLowerCase().includes(q) || a.package_manager.toLowerCase().includes(q))
      .slice(0, 6);
  }, [appsData, q]);

  const matchedBackups = useMemo(() => {
    if (!q || !backups) return [];
    return backups.filter((b) => b.name.toLowerCase().includes(q)).slice(0, 4);
  }, [backups, q]);

  const go = (to: string) => {
    navigate(to);
    onOpenChange(false);
    setQuery('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-0 gap-0 overflow-hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>Search Pakto</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, installed app, or backup..."
            className="border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
          />
          <kbd className="hidden sm:inline-flex items-center rounded-md border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2 space-y-3">
          {matchedRoutes.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Pages &amp; Workflows
              </p>
              <div className="space-y-0.5">
                {matchedRoutes.map((route) => {
                  const Icon = route.icon;
                  return (
                    <button
                      key={route.to}
                      type="button"
                      onClick={() => go(route.to)}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-accent"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-muted-foreground" />
                        {route.label}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{route.group}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedApps.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Installed Applications
              </p>
              <div className="space-y-0.5">
                {matchedApps.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => go(`/applications?q=${encodeURIComponent(app.display_name)}`)}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs hover:bg-accent"
                  >
                    <span className="font-medium text-foreground truncate">{app.display_name}</span>
                    <Badge variant="outline">{app.package_manager.toUpperCase()}</Badge>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedBackups.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Backups
              </p>
              <div className="space-y-0.5">
                {matchedBackups.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => go('/backups')}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs hover:bg-accent"
                  >
                    <span className="flex items-center gap-2 font-medium text-foreground truncate">
                      <Activity className="h-3.5 w-3.5 text-primary" />
                      {b.name}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{b.app_count} apps</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedRoutes.length === 0 && matchedApps.length === 0 && matchedBackups.length === 0 && (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No matching pages, apps, or backups for “{query}”.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
