import { AlertTriangle, CloudOff, Cpu, Loader2, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/controls';
import { Badge } from '@/components/ui/badge';
import { useApp } from '@/stores/appStore';
import type { EngineEvent } from '@/types';
import { cn } from '@/utils/cn';

export function EngineDisconnectedPanel({
  title = 'Local Python engine unavailable',
  description,
  compact = false,
}: {
  title?: string;
  description?: string;
  compact?: boolean;
}) {
  const { engineStatus, refreshEngineStatus } = useApp();

  return (
    <Card className={cn('border-dashed border-border', compact ? '' : 'my-2')}>
      <CardContent className={cn('flex flex-col items-center justify-center text-center', compact ? 'p-5' : 'p-10')}>
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface-subtle text-muted-foreground">
          <Cpu className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="mt-1.5 max-w-md text-xs text-muted-foreground leading-relaxed">
          {description ||
            engineStatus.message ||
            'Pakto reads real system metrics, apps, runtimes, and local backups from its Python sidecar engine. No fake telemetry is displayed while disconnected.'}
        </p>
        <div className="mt-3 rounded-xl bg-surface-subtle border border-border/80 px-3 py-2 font-mono text-[11px] text-foreground">
          npm run tauri:dev
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Button size="sm" onClick={() => void refreshEngineStatus()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry engine connection
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link to="/settings">Configure engine URL</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function CloudSyncNotice({ message }: { message?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary-soft/60 px-4 py-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-primary border border-primary/20">
          <CloudOff className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground">Cloud backup sync disconnected</p>
          <p className="text-[11px] text-muted-foreground">
            {message || 'Local engine features work offline. Sign in to sync backups to Cloudflare R2 via the Pakto API.'}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" asChild>
          <Link to="/settings">API settings</Link>
        </Button>
        <Button size="sm" asChild>
          <Link to="/login">Sign in</Link>
        </Button>
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface-subtle text-muted-foreground">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  code,
  message,
  onRetry,
}: {
  code?: string;
  message: string;
  onRetry?: () => void;
}) {
  const Icon = code === 'PERMISSION_DENIED' ? ShieldAlert : code === 'OPERATION_CANCELLED' ? XCircle : AlertTriangle;
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/5 px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <Icon className="h-5 w-5" />
      </div>
      {code && (
        <Badge variant="destructive" className="mb-2 font-mono text-[10px]">
          {code}
        </Badge>
      )}
      <p className="max-w-md text-xs font-medium text-foreground">{message}</p>
      {onRetry && (
        <Button size="sm" variant="outline" className="mt-4" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" />
          Try again
        </Button>
      )}
    </div>
  );
}

export function OperationProgressCard({
  title,
  event,
  onCancel,
}: {
  title: string;
  event?: EngineEvent | null;
  onCancel?: () => void;
}) {
  const progress = event?.progress ?? 0;
  const done = event?.stage === 'completed' || event?.stage === 'cancelled';

  return (
    <Card className="border-primary/25 bg-card">
      <CardContent className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {!done && <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />}
            <span className="text-sm font-semibold truncate">{title}</span>
            {event?.stage && (
              <Badge variant={event.stage === 'cancelled' ? 'warning' : event.stage === 'completed' ? 'success' : 'primary'}>
                {event.stage.replace(/_/g, ' ')}
              </Badge>
            )}
          </div>
          <span className="text-xs font-semibold tabular-nums text-foreground">{Math.round(progress)}%</span>
        </div>
        <Progress value={progress} />
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span className="truncate">{event?.message || 'Waiting for engine event...'}</span>
          {onCancel && !done && (
            <Button size="sm" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function LoadingCardRows({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="h-20 w-full animate-pulse rounded-2xl bg-card border border-border/60" />
      ))}
    </div>
  );
}
