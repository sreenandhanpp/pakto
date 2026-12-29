import { useState } from 'react';
import {
  CheckCircle2,
  CloudOff,
  Loader2,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox, Label, Progress, Switch } from '@/components/ui/controls';
import { Badge } from '@/components/ui/badge';
import { engineClient } from '@/services/engine/engineClient';
import { apiClient } from '@/services/api/apiClient';
import { normalizeError } from '@/services/errors';
import { backupConfigSchema } from '@/schemas';
import { configStore, useApp } from '@/stores/appStore';

const OPTIONAL_USER_CONFIGS = [
  '~/.gitconfig',
  '~/.bashrc',
  '~/.zshrc',
  '~/.config/Code/User/settings.json',
  '~/.config/nvim',
];

export function BackupWizardDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { authMode, latestEvents } = useApp();

  const [step, setStep] = useState<'config' | 'running' | 'done'>('config');
  const [name, setName] = useState(`Workstation Snapshot ${new Date().toISOString().slice(0, 10)}`);
  const [includeApps, setIncludeApps] = useState(true);
  const [includeRuntimes, setIncludeRuntimes] = useState(true);
  const [includeEnvironments, setIncludeEnvironments] = useState(true);
  const [includeSettings, setIncludeSettings] = useState(true);
  const [selectedConfigs, setSelectedConfigs] = useState<string[]>(['~/.gitconfig']);
  const [syncToCloud, setSyncToCloud] = useState(authMode === 'cloud');
  const [opId, setOpId] = useState<string | null>(null);
  const [localResult, setLocalResult] = useState<{
    name: string;
    app_count: number;
    environment_count: number;
    cloudStatus: 'synced' | 'skipped' | 'failed';
    cloudMessage?: string;
  } | null>(null);

  const exclusions = configStore.getExclusions();
  const activeEvent = opId ? latestEvents.find((e) => e.operation_id === opId) : undefined;

  const toggleConfig = (cfg: string) => {
    setSelectedConfigs((prev) => (prev.includes(cfg) ? prev.filter((c) => c !== cfg) : [...prev, cfg]));
  };

  const resetAndClose = () => {
    setStep('config');
    setOpId(null);
    setLocalResult(null);
    onOpenChange(false);
  };

  const handleStartBackup = async () => {
    const parsed = backupConfigSchema.safeParse({
      name,
      include_apps: includeApps,
      include_runtimes: includeRuntimes,
      include_environments: includeEnvironments,
      include_settings: includeSettings,
      include_configs: selectedConfigs,
      exclusions,
      sync_to_cloud: syncToCloud && authMode === 'cloud',
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || 'Check backup configuration');
      return;
    }

    const newOpId = crypto.randomUUID();
    setOpId(newOpId);
    setStep('running');

    try {
      const manifest = await engineClient.createBackup({
        operation_id: newOpId,
        name: parsed.data.name,
        include_apps: parsed.data.include_apps,
        include_runtimes: parsed.data.include_runtimes,
        include_environments: parsed.data.include_environments,
        include_settings: parsed.data.include_settings,
        include_configs: parsed.data.include_configs,
        exclusions: parsed.data.exclusions,
      });

      if (manifest.cancelled) {
        toast.warning('Backup cancelled safely');
        resetAndClose();
        return;
      }

      // Explicitly distinguish local archive success vs cloud sync success
      let cloudStatus: 'synced' | 'skipped' | 'failed' = 'skipped';
      let cloudMessage: string | undefined;

      if (parsed.data.sync_to_cloud) {
        try {
          const blob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
          await apiClient.uploadManifestAndArchive(manifest, blob);
          cloudStatus = 'synced';
          toast.success('Local backup created and synced to Cloudflare R2');
        } catch (cloudErr) {
          cloudStatus = 'failed';
          cloudMessage = normalizeError(cloudErr, 'CLOUD_SYNC_FAILED').message;
          toast.warning('Local backup saved, but cloud synchronization failed.');
        }
      } else {
        toast.success('Local backup snapshot saved successfully');
      }

      setLocalResult({
        name: manifest.name,
        app_count: manifest.app_count,
        environment_count: manifest.environment_count,
        cloudStatus,
        cloudMessage,
      });
      setStep('done');
      await queryClient.invalidateQueries({ queryKey: ['engine', 'local-backups'] });
      await queryClient.invalidateQueries({ queryKey: ['api', 'cloud-backups'] });
      await queryClient.invalidateQueries({ queryKey: ['engine', 'activity'] });
    } catch (err) {
      toast.error(normalizeError(err).message);
      setStep('config');
    }
  };

  const handleCancel = async () => {
    if (opId) {
      await engineClient.cancelOperation(opId).catch(() => null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (!o && step !== 'running' ? resetAndClose() : onOpenChange(o))}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UploadCloud className="h-4 w-4 text-primary" />
            Backup My Environment
          </DialogTitle>
          <DialogDescription>
            {step === 'config' && 'Select what to snapshot. Sensitive keys and secrets are automatically excluded.'}
            {step === 'running' && 'Scanning local workstation and building backup archive...'}
            {step === 'done' && 'Backup completed. Review local and cloud sync states below.'}
          </DialogDescription>
        </DialogHeader>

        {step === 'config' && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="bkp-name">Backup name</Label>
              <Input id="bkp-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>

            <div className="space-y-2">
              <Label>Include in snapshot</Label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Applications', checked: includeApps, set: setIncludeApps },
                  { label: 'Dev Runtimes', checked: includeRuntimes, set: setIncludeRuntimes },
                  { label: 'Dev Environments', checked: includeEnvironments, set: setIncludeEnvironments },
                  { label: 'App Settings', checked: includeSettings, set: setIncludeSettings },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className="flex items-center gap-2.5 rounded-xl border border-border bg-surface-subtle/60 px-3 py-2.5 cursor-pointer hover:border-primary/40"
                  >
                    <Checkbox checked={opt.checked} onCheckedChange={(v) => opt.set(Boolean(v))} />
                    <span className="font-medium text-foreground">{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Selected user configuration paths</Label>
              <div className="flex flex-wrap gap-1.5">
                {OPTIONAL_USER_CONFIGS.map((cfg) => {
                  const active = selectedConfigs.includes(cfg);
                  return (
                    <button
                      key={cfg}
                      type="button"
                      onClick={() => toggleConfig(cfg)}
                      className={`rounded-full border px-3 py-1 font-mono text-[10px] transition-colors ${active
                          ? 'border-surface-ink bg-surface-ink text-surface-ink-foreground'
                          : 'border-border bg-card text-muted-foreground hover:text-foreground'
                        }`}
                    >
                      {cfg}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sensitive-file exclusions */}
            <div className="rounded-xl border border-success/25 bg-success-soft/45 p-3 space-y-2">
              <div className="flex items-center gap-2 text-success font-semibold">
                <ShieldCheck className="h-4 w-4" />
                <span>Sensitive-file exclusions enforced ({exclusions.length} patterns)</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {exclusions.slice(0, 8).map((pat) => (
                  <span key={pat} className="rounded bg-card/90 border border-border/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {pat}
                  </span>
                ))}
                {exclusions.length > 8 && (
                  <span className="text-[10px] text-muted-foreground px-1">+{exclusions.length - 8} more</span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border bg-surface-subtle/60 px-3.5 py-3">
              <div>
                <p className="font-semibold text-foreground">Sync archive to Pakto Cloud (R2)</p>
                <p className="text-[11px] text-muted-foreground">
                  {authMode === 'cloud'
                    ? 'Uploads via backend-issued pre-signed URL after local save.'
                    : 'Sign in first to enable cloud sync. Local snapshot will still be saved.'}
                </p>
              </div>
              <Switch
                checked={syncToCloud && authMode === 'cloud'}
                disabled={authMode !== 'cloud'}
                onCheckedChange={setSyncToCloud}
              />
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={resetAndClose}>Cancel</Button>
              <Button variant="primary" onClick={() => void handleStartBackup()}>
                Start backup
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 'running' && (
          <div className="space-y-4 py-4">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-semibold">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                {activeEvent?.stage?.replace(/_/g, ' ') || 'Initializing scan'}
              </span>
              <span className="font-semibold tabular-nums">{Math.round(activeEvent?.progress ?? 10)}%</span>
            </div>
            <Progress value={activeEvent?.progress ?? 10} />
            <p className="text-xs text-muted-foreground">
              {activeEvent?.message || 'Collecting system inventory from Python sidecar...'}
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={() => void handleCancel()}>
                Cancel safely
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 'done' && localResult && (
          <div className="space-y-4 py-2 text-xs">
            <div className="flex items-center gap-3 rounded-xl border border-success/25 bg-success-soft/50 p-4">
              <CheckCircle2 className="h-5 w-5 text-success shrink-0" />
              <div>
                <p className="font-semibold text-foreground">Local snapshot saved: {localResult.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  {localResult.app_count} applications · {localResult.environment_count} environments captured
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border bg-surface-subtle p-3.5">
              <div className="flex items-center gap-2.5">
                {localResult.cloudStatus === 'synced' ? (
                  <CheckCircle2 className="h-4 w-4 text-success" />
                ) : (
                  <CloudOff className="h-4 w-4 text-warning" />
                )}
                <div>
                  <p className="font-semibold text-foreground">Cloud Synchronization</p>
                  <p className="text-[11px] text-muted-foreground">
                    {localResult.cloudStatus === 'synced'
                      ? 'Uploaded to Cloudflare R2 via pre-signed URL.'
                      : localResult.cloudStatus === 'failed'
                        ? localResult.cloudMessage || 'Cloud upload failed. Your local archive is intact.'
                        : 'Local-only snapshot (cloud sync was not enabled).'}
                  </p>
                </div>
              </div>
              <Badge
                variant={
                  localResult.cloudStatus === 'synced'
                    ? 'success'
                    : localResult.cloudStatus === 'failed'
                      ? 'warning'
                      : 'secondary'
                }
              >
                {localResult.cloudStatus === 'synced'
                  ? 'Synced'
                  : localResult.cloudStatus === 'failed'
                    ? 'Sync failed'
                    : 'Local only'}
              </Badge>
            </div>

            <DialogFooter>
              <Button variant="primary" onClick={resetAndClose}>Done</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
