import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/state-panels';
import { useCloudActivity, useLocalActivity } from '@/hooks/usePaktoData';
import type { ActivityCategory } from '@/types';

const CATEGORIES: { id: 'all' | ActivityCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'applications', label: 'Applications' },
  { id: 'updates', label: 'Updates' },
  { id: 'backups', label: 'Backups' },
  { id: 'restorations', label: 'Restorations' },
  { id: 'environments', label: 'Environments' },
  { id: 'troubleshooting', label: 'Troubleshooting' },
];

export function ActivityHistoryPage() {
  const localQuery = useLocalActivity();
  const cloudQuery = useCloudActivity();
  const [category, setCategory] = useState<'all' | ActivityCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'warning' | 'failure' | 'in_progress'>('all');

  const items = useMemo(() => {
    const merged = [...(localQuery.data ?? []), ...(cloudQuery.data ?? [])];
    merged.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return merged.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      return true;
    });
  }, [localQuery.data, cloudQuery.data, category, statusFilter]);

  const StatusIcon = (status: string) => {
    if (status === 'success') return <CheckCircle2 className="h-4 w-4 text-success shrink-0" />;
    if (status === 'warning') return <AlertTriangle className="h-4 w-4 text-warning shrink-0" />;
    if (status === 'in_progress') return <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />;
    return <XCircle className="h-4 w-4 text-destructive shrink-0" />;
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">Activity History</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Unified timeline of local engine operations and cloud synchronization events
        </p>
      </div>

      <Card className="p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors ${
                  category === c.id
                    ? 'bg-surface-ink text-surface-ink-foreground'
                    : 'bg-surface-subtle text-muted-foreground hover:text-foreground'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            aria-label="Filter by status"
            className="h-8 rounded-full border border-border bg-card px-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="all">All states</option>
            <option value="success">Success</option>
            <option value="warning">Warning</option>
            <option value="failure">Failure</option>
            <option value="in_progress">In progress</option>
          </select>
        </div>
      </Card>

      {items.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No activity matches your filters"
          description="Operations like backups, restores, and authorized diagnostic commands will appear here automatically."
        />
      ) : (
        <Card>
          <CardContent className="divide-y divide-border/60 p-0">
            {items.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5">{StatusIcon(item.status)}</div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">{item.title}</p>
                    {item.detail && <p className="mt-0.5 text-[11px] text-muted-foreground">{item.detail}</p>}
                    <div className="mt-1.5 flex items-center gap-2 text-[10px] text-muted-foreground">
                      <Badge variant="outline">{item.category}</Badge>
                      <span>{item.source === 'engine' ? 'Local engine' : 'Cloud API'}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <Activity className="h-3.5 w-3.5" />
                  <span>{new Date(item.timestamp).toLocaleString()}</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
