import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AppWindow,
  ArchiveRestore,
  ArrowUpCircle,
  Boxes,
  CheckCircle2,
  Clock,
  Cpu,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  UploadCloud,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CloudSyncNotice, EngineDisconnectedPanel, EmptyState } from '@/components/ui/state-panels';
import {
  useApplicationsScan,
  useCloudBackups,
  useEnvironmentsScan,
  useLocalActivity,
  useLocalBackups,
  useSystemInfo,
  useUpdatesCheck,
} from '@/hooks/usePaktoData';
import { useApp } from '@/stores/appStore';
import { formatBytes, formatRelativeTime, formatUptime } from '@/utils/cn';
import { toast } from 'sonner';

export function OverviewPage() {
  const navigate = useNavigate();
  const { engineStatus, authMode } = useApp();
  const isEngineLive = engineStatus.state === 'connected';

  const sysQuery = useSystemInfo();
  const appsQuery = useApplicationsScan();
  const updatesQuery = useUpdatesCheck();
  const envsQuery = useEnvironmentsScan();
  const localBackupsQuery = useLocalBackups();
  const cloudBackupsQuery = useCloudBackups();
  const activityQuery = useLocalActivity();

  const lastBackup = useMemo(() => {
    const all = [...(localBackupsQuery.data ?? []), ...(cloudBackupsQuery.data ?? [])];
    all.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return all[0] ?? null;
  }, [localBackupsQuery.data, cloudBackupsQuery.data]);

  const pmChartData = useMemo(() => {
    return (appsQuery.data?.managers ?? []).map((m) => ({
      name: m.name,
      packages: m.package_count,
      available: m.available,
    }));
  }, [appsQuery.data]);

  const recentApps = useMemo(() => {
    return (appsQuery.data?.applications ?? []).slice(0, 6);
  }, [appsQuery.data]);

  const resourceChartData = useMemo(() => {
    const s = sysQuery.data;
    if (!s) return [];
    return [
      { label: 'CPU', pct: s.cpu.utilization_percent },
      { label: 'Memory', pct: s.memory.used_percent },
      { label: 'Storage', pct: s.storage.used_percent },
    ];
  }, [sysQuery.data]);

  const handleQuickScan = async () => {
    await Promise.all([appsQuery.refetch(), envsQuery.refetch(), sysQuery.refetch()]);
    toast.success('Rescanned local applications, runtimes, and system metrics');
  };

  return (
    <div className="space-y-5">
      {/* Page Title & Action Strip (Quantara-inspired strip paired with ForSelle minimalism) */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-foreground">Overview</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {sysQuery.data
              ? `${sysQuery.data.hostname} · ${sysQuery.data.distro_name}`
              : 'Real-time Linux application, environment & backup telemetry'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void handleQuickScan()} disabled={!isEngineLive}>
            <RefreshCw className="h-3.5 w-3.5" />
            Scan applications
          </Button>
          <Button variant="outline" size="sm" onClick={() => void updatesQuery.refetch()} disabled={!isEngineLive}>
            <ArrowUpCircle className="h-3.5 w-3.5" />
            Check updates
          </Button>
          <Button variant="primary" size="sm" onClick={() => navigate('/backups?new=1')}>
            <UploadCloud className="h-3.5 w-3.5" />
            Backup My Environment
          </Button>
        </div>
      </div>

      {authMode !== 'cloud' && <CloudSyncNotice />}
      {!isEngineLive && <EngineDisconnectedPanel />}

      {/* Row 1: ForSelle Signature KPI Row (First Card Solid Ink Black) */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          variant="hero"
          icon={AppWindow}
          label="Installed Applications"
          value={isEngineLive ? (appsQuery.data?.total_packages ?? '—') : '—'}
          sublabel={
            appsQuery.data
              ? `${appsQuery.data.managers.filter((m) => m.available).length} package managers active`
              : isEngineLive
              ? 'Scanning local packages...'
              : 'Engine offline'
          }
          onClick={() => navigate('/applications')}
        />
        <KpiCard
          icon={ArrowUpCircle}
          label="Pending Updates"
          value={isEngineLive ? (updatesQuery.data?.updates.length ?? '—') : '—'}
          sublabel={updatesQuery.data ? `Checked ${formatRelativeTime(updatesQuery.data.checked_at)}` : 'Awaiting scan'}
          onClick={() => navigate('/updates')}
        />
        <KpiCard
          icon={Boxes}
          label="Dev Environments"
          value={isEngineLive ? (envsQuery.data?.total_environments ?? '—') : '—'}
          sublabel={
            envsQuery.data
              ? `Node, Python & Java runtimes`
              : 'Awaiting runtime discovery'
          }
          onClick={() => navigate('/environments')}
        />
        <KpiCard
          icon={ArchiveRestore}
          label="Last Successful Backup"
          value={lastBackup ? formatRelativeTime(lastBackup.created_at) : 'None'}
          sublabel={lastBackup ? `${lastBackup.app_count} apps · ${formatBytes(lastBackup.size_bytes)}` : 'Create your first backup'}
          onClick={() => navigate('/backups')}
        />
      </div>

      {/* Row 2: Main Analytics Bento (Matches ForSelle 3-Column Rhythm) */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Package Manager Distribution with ForSelle diagonal-hatched azure bar fill */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Package Distribution</CardTitle>
              <CardDescription>Real counts across APT, Snap, Flatpak &amp; AppImage</CardDescription>
            </div>
            <Badge variant="outline">{appsQuery.data?.total_packages ?? 0} total</Badge>
          </CardHeader>
          <CardContent className="pt-2">
            {pmChartData.length === 0 ? (
              <div className="flex h-[220px] items-center justify-center text-xs text-muted-foreground">
                {isEngineLive ? 'Scanning package managers...' : 'Connect local engine to inspect packages'}
              </div>
            ) : (
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={pmChartData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <pattern
                        id="paktoHatchBar"
                        patternUnits="userSpaceOnUse"
                        width="8"
                        height="8"
                        patternTransform="rotate(45)"
                      >
                        <rect width="8" height="8" fill="#3BA7EE" />
                        <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(255,255,255,0.38)" strokeWidth="2.5" />
                      </pattern>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: 'hsl(var(--primary) / 0.08)', radius: 10 }}
                      contentStyle={{
                        backgroundColor: 'hsl(var(--surface-ink))',
                        color: '#fff',
                        borderRadius: '999px',
                        border: 'none',
                        padding: '6px 14px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="packages" radius={[10, 10, 4, 4]} maxBarSize={52}>
                      {pmChartData.map((entry, idx) => (
                        <Cell key={entry.name} fill={idx === 0 ? 'url(#paktoHatchBar)' : '#86C9F7'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Environment Overview */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <div>
              <CardTitle>Environments</CardTitle>
              <CardDescription>Node.js, Python &amp; Java active runtimes</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/environments">View all</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {envsQuery.data?.runtimes ? (
              envsQuery.data.runtimes.map((rt) => (
                <Link
                  key={rt.runtime}
                  to="/environments"
                  className="flex items-center justify-between rounded-xl border border-border/70 bg-surface-subtle/70 px-3.5 py-3 transition-colors hover:border-primary/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">{rt.label}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {rt.version_manager}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {rt.environments.length} environment{rt.environments.length === 1 ? '' : 's'} detected
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                    {rt.active_version || 'Not installed'}
                  </span>
                </Link>
              ))
            ) : (
              <div className="flex h-[196px] items-center justify-center text-xs text-muted-foreground">
                {isEngineLive ? 'Discovering runtimes...' : 'Connect local engine to discover runtimes'}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Backup Overview — ForSelle Signature Hatched Blue Growth Panel */}
        <Card className="lg:col-span-3 flex flex-col justify-between">
          <CardHeader className="pb-2">
            <div>
              <CardTitle>Backup Health</CardTitle>
              <CardDescription>Snapshot status &amp; footprint</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="text-[32px] font-semibold tracking-tight tabular-nums leading-none">
                {lastBackup ? formatBytes(lastBackup.size_bytes) : '0 B'}
              </div>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                {lastBackup ? `Last snapshot ${formatRelativeTime(lastBackup.created_at)}` : 'No snapshots saved yet'}
              </p>
            </div>

            {/* ForSelle Signature Diagonal-Hatched Azure Capsule */}
            <div className="relative h-14 w-full overflow-hidden rounded-2xl border border-primary/20 bg-hatched-blue flex items-center justify-between px-4 text-white">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wider text-white/85">Apps Protected</p>
                <p className="text-lg font-bold tabular-nums leading-tight">{lastBackup?.app_count ?? 0}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-medium uppercase tracking-wider text-white/85">Envs</p>
                <p className="text-lg font-bold tabular-nums leading-tight">{lastBackup?.environment_count ?? 0}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" variant="primary" className="w-full" onClick={() => navigate('/backups?new=1')}>
                Backup
              </Button>
              <Button size="sm" variant="outline" className="w-full" onClick={() => navigate('/restore')}>
                Restore
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 3: System Info, Recent Activity, Quick Actions */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardHeader>
            <div>
              <CardTitle>System Information</CardTitle>
              <CardDescription>Host Linux telemetry from local engine</CardDescription>
            </div>
            <Badge variant={isEngineLive ? 'success' : 'secondary'}>
              {isEngineLive ? 'Live' : 'Offline'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {sysQuery.data ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-surface-subtle p-3">
                    <p className="text-[10px] text-muted-foreground">Distribution</p>
                    <p className="mt-0.5 font-semibold truncate">{sysQuery.data.distro_name}</p>
                  </div>
                  <div className="rounded-xl bg-surface-subtle p-3">
                    <p className="text-[10px] text-muted-foreground">Kernel</p>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold truncate">{sysQuery.data.kernel}</p>
                  </div>
                  <div className="rounded-xl bg-surface-subtle p-3">
                    <p className="text-[10px] text-muted-foreground">Architecture</p>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold">{sysQuery.data.architecture}</p>
                  </div>
                  <div className="rounded-xl bg-surface-subtle p-3">
                    <p className="text-[10px] text-muted-foreground">Uptime</p>
                    <p className="mt-0.5 font-semibold">{formatUptime(sysQuery.data.uptime_seconds)}</p>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {resourceChartData.map((r) => (
                    <div key={r.label} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground flex items-center gap-1.5">
                          {r.label === 'CPU' ? <Cpu className="h-3 w-3" /> : r.label === 'Storage' ? <HardDrive className="h-3 w-3" /> : <Activity className="h-3 w-3" />}
                          {r.label}
                        </span>
                        <span className="font-semibold tabular-nums">{r.pct}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${Math.min(100, r.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex h-[180px] items-center justify-center text-xs text-muted-foreground">
                No host telemetry until local engine connects
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Activity */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>Installations, updates, backups &amp; restorations</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/activity">Full log</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {(activityQuery.data?.length ?? 0) === 0 ? (
              <EmptyState
                icon={Clock}
                title="No recorded activity yet"
                description="Create a backup or run an authorized diagnostic command to see live events here."
              />
            ) : (
              <div className="space-y-2.5">
                {activityQuery.data!.slice(0, 5).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-surface-subtle/50 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          entry.status === 'success'
                            ? 'text-success'
                            : entry.status === 'warning'
                            ? 'text-warning'
                            : 'text-destructive'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-foreground truncate">{entry.title}</p>
                        {entry.detail && <p className="text-[11px] text-muted-foreground truncate">{entry.detail}</p>}
                      </div>
                    </div>
                    <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                      {formatRelativeTime(entry.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <div>
              <CardTitle>Quick Actions</CardTitle>
              <CardDescription>One-click desktop workflows</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {[
              { label: 'Scan applications', icon: AppWindow, onClick: () => void handleQuickScan() },
              { label: 'Check updates', icon: ArrowUpCircle, onClick: () => navigate('/updates') },
              { label: 'Backup environment', icon: UploadCloud, onClick: () => navigate('/backups?new=1') },
              { label: 'Restore environment', icon: ArchiveRestore, onClick: () => navigate('/restore') },
              { label: 'AI Troubleshooter', icon: Sparkles, onClick: () => navigate('/troubleshooter') },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  type="button"
                  onClick={action.onClick}
                  className="flex w-full items-center gap-3 rounded-xl border border-border/70 bg-surface-subtle/60 px-3.5 py-2.5 text-left text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary-soft/40"
                >
                  <Icon className="h-4 w-4 text-primary shrink-0" />
                  <span>{action.label}</span>
                </button>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Row 4: ForSelle Signature Black-Header Table — Top / Recent Applications */}
      {recentApps.length > 0 && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Discovered Applications</CardTitle>
              <CardDescription>Largest installed packages returned by your local engine</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link to="/applications">Open inventory</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-ink text-surface-ink-foreground text-[11px] font-semibold">
                    <th className="rounded-l-xl px-4 py-2.5">Application</th>
                    <th className="px-4 py-2.5">Version</th>
                    <th className="px-4 py-2.5">Manager</th>
                    <th className="px-4 py-2.5">Section</th>
                    <th className="rounded-r-xl px-4 py-2.5 text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 text-xs">
                  {recentApps.map((app) => (
                    <tr key={app.id} className="hover:bg-accent/50 transition-colors">
                      <td className="px-4 py-3 font-medium text-foreground flex items-center gap-2">
                        <Terminal className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span className="truncate">{app.display_name}</span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">{app.version}</td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">{app.package_manager.toUpperCase()}</Badge>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{app.section}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-foreground">
                        {app.size_bytes > 0 ? formatBytes(app.size_bytes) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Subtle Security Footer Note */}
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground px-1">
        <ShieldCheck className="h-3.5 w-3.5 text-success shrink-0" />
        <span>
          Pakto enforces explicit user approval before running troubleshooting commands and never stores cloud R2 secrets on your desktop.
        </span>
      </div>
    </div>
  );
}
