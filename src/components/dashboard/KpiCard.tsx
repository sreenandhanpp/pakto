import { MoreHorizontal } from 'lucide-react';
import { cn } from '@/utils/cn';

export function KpiCard({
  label,
  value,
  sublabel,
  icon: Icon,
  variant = 'default',
  onClick,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  variant?: 'hero' | 'default';
  onClick?: () => void;
}) {
  const isHero = variant === 'hero';
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative flex w-full items-center gap-4 rounded-2xl border p-5 text-left transition-all duration-150',
        isHero
          ? 'border-transparent bg-surface-ink text-surface-ink-foreground shadow-card hover:opacity-95'
          : 'border-border/80 bg-card text-foreground shadow-card hover:shadow-card-hover hover:border-border',
        onClick ? 'cursor-pointer' : 'cursor-default'
      )}
    >
      <div
        className={cn(
          'flex h-12 w-12 shrink-0 items-center justify-center rounded-full border transition-transform duration-150 group-hover:scale-105',
          isHero
            ? 'border-white/25 bg-white/5 text-white'
            : 'border-border bg-surface-subtle text-foreground'
        )}
      >
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <span
            className={cn(
              'text-[26px] font-semibold leading-none tracking-tight tabular-nums truncate',
              isHero ? 'text-white' : 'text-foreground'
            )}
          >
            {value}
          </span>
          <MoreHorizontal
            className={cn('h-4 w-4 shrink-0', isHero ? 'text-white/60' : 'text-primary/80')}
          />
        </div>
        <p className={cn('mt-1.5 text-xs font-medium truncate', isHero ? 'text-white/75' : 'text-muted-foreground')}>
          {label}
        </p>
        {sublabel && (
          <p className={cn('mt-0.5 text-[11px] truncate', isHero ? 'text-white/55' : 'text-muted-foreground/80')}>
            {sublabel}
          </p>
        )}
      </div>
    </button>
  );
}
