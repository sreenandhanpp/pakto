import {
  Activity,
  AppWindow,
  ArchiveRestore,
  ArrowUpCircle,
  Cpu,
  HardDrive,
  MemoryStick,
  RefreshCw,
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
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EngineDisconnectedPanel, LoadingCardRows } from '@/components/ui/state-panels';
import { useHealthSummary } from '@/hooks/usePaktoData';
import { useApp } from '@/stores/appStore';
import { formatBytes, formatRelativeTime } from '@/utils/cn';

export function SystemHealthPage() {
  const { engineStatus } = useApp();
  const isEngineLive = engineStatus.state === 'connected';
  const { data, isLoading, isFetching, refetch } = useHealthSummary();

  const chartData = data
    ? [
        { metric: 'CPU', value: data.system.cpu.utilization_percent },
        { metric: 'Memory', value: data.system.memory.used_percent },
        { metric: 'Storage', value: data.system.storage.used_percent },
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">System Health</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {data
              ? `Collected ${formatRelativeTime(data.collected_at)} · ${data.system.cpu.model}`
              : 'Real-time hardware, package manager & backup diagnostics'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={!isEngineLive || isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh health
        </Button>
      </div>

      {!isEngineLive ? (
        <EngineDisconnectedPanel />
      ) : isLoading || !data ? (
        <LoadingCardRows count={3} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              variant="hero"
              icon={Cpu}
              label="CPU Load Utilization"
              value={`${data.system.cpu.utilization_percent}%`}
              sublabel={`${data.system.cpu.cores} cores · load ${data.system.cpu.load_1m}`}
            />
            <KpiCard
              icon={MemoryStick}
              label="Memory Used"
              value={`${data.system.memory.used_percent}%`}
              sublabel={`${formatBytes(data.system.memory.used_bytes)} / ${formatBytes(data.system.memory.total_bytes)}`}
            />
            <KpiCard
              icon={HardDrive}
              label="Root Storage Used"
              value={`${data.system.storage.used_percent}%`}
              sublabel={`${formatBytes(data.system.storage.free_bytes)} free`}
            />
            <KpiCard
              icon={ArchiveRestore}
              label="Backup Health"
              value={data.backup_health.status === 'healthy' ? 'Healthy' : 'Needs Backup'}
              sublabel={`${data.backup_health.local_backup_count} local snapshot(s)`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardHeader>
                <div>
                  <CardTitle>Resource Utilization</CardTitle>
                  <CardDescription>Live CPU, RAM, and disk footprint</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="metric" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} />
                    <YAxis domain={[0, 100]} unit="%" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'hsl(var(--surface-ink))',
                        color: '#fff',
                        borderRadius: '999px',
                        border: 'none',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="value" radius={[10, 10, 4, 4]} maxBarSize={64}>
                      {chartData.map((item) => (
                        <Cell
                          key={item.metric}
                          fill={item.value > 85 ? '#E5484D' : item.value > 65 ? '#F5A524' : '#3BA7EE'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="lg:col-span-6">
              <CardHeader>
                <div>
                  <CardTitle>Package Manager Health</CardTitle>
                  <CardDescription>Availability &amp; package counts across providers</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.managers.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-surface-subtle/60 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-foreground">{m.name}</p>
                      <p className="text-[11px] text-muted-foreground">{m.detail}</p>
                    </div>
                    <Badge
                      variant={
                        m.status === 'healthy'
                          ? 'success'
                          : m.status === 'degraded'
                          ? 'warning'
                          : 'secondary'
                      }
                    >
                      {m.status}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="p-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <AppWindow className="h-5 w-5 text-primary" />
                <div>
                  <p className="text-xs text-muted-foreground">Installed Packages</p>
                  <p className="text-lg font-semibold tabular-nums">{data.installed_package_count}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-right">
                <div>
                  <p className="text-xs text-muted-foreground">Pending Updates</p>
                  <p className="text-lg font-semibold tabular-nums">{data.pending_updates_count}</p>
                </div>
                <ArrowUpCircle className="h-5 w-5 text-primary" />
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Activity className="h-4 w-4 text-primary" />
                  Recent Engine Errors
                </span>
                <Badge variant={data.recent_errors.length === 0 ? 'success' : 'destructive'}>
                  {data.recent_errors.length}
                </Badge>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {data.recent_errors.length === 0
                  ? 'Zero errors reported in the active engine session.'
                  : data.recent_errors[0].message}
              </p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
