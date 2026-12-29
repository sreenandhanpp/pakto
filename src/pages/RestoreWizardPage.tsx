import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox, Progress, Switch } from '@/components/ui/controls';
import { EngineDisconnectedPanel, EmptyState } from '@/components/ui/state-panels';
import { useCloudBackups, useLocalBackups } from '@/hooks/usePaktoData';
import { engineClient } from '@/services/engine/engineClient';
import { normalizeError } from '@/services/errors';
import { useApp } from '@/stores/appStore';
import { formatBytes } from '@/utils/cn';
import type { BackupManifest, RestorePlan, RestoreReport } from '@/types';

const STEPS = [
  'Select backup',
  'Retrieve details',
  'Compare system',
  'Select items',
  'Restore plan',
  'Confirm',
  'Progress',
  'Report',
];

export function RestoreWizardPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { engineStatus, latestEvents } = useApp();
  const isEngineLive = engineStatus.state === 'connected';

  const localQuery = useLocalBackups();
  const cloudQuery = useCloudBackups();

  const backups = useMemo(() => {
    const map = new Map<string, BackupManifest>();
    for (const b of localQuery.data ?? []) map.set(b.id, b);
    for (const b of cloudQuery.data ?? []) map.set(b.id, b);
    return Array.from(map.values());
  }, [localQuery.data, cloudQuery.data]);

  const initialId = params.get('backup') || '';
  const [step, setStep] = useState(0);
  const [selectedBackupId, setSelectedBackupId] = useState<string>(initialId);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<RestorePlan | null>(null);
  const [includeApps, setIncludeApps] = useState(true);
  const [includeRuntimes, setIncludeRuntimes] = useState(true);
  const [includeEnvs, setIncludeEnvs] = useState(true);
  const [includeConfigs, setIncludeConfigs] = useState(true);
  const [dryRun, setDryRun] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [opId, setOpId] = useState<string | null>(null);
  const [report, setReport] = useState<RestoreReport | null>(null);

  const selectedBackup = backups.find((b) => b.id === selectedBackupId) ?? null;
  const activeEvent = opId ? latestEvents.find((e) => e.operation_id === opId) : undefined;

  const generatePlan = async () => {
    if (!selectedBackup) return;
    setLoading(true);
    try {
      const result = await engineClient.planRestore({ backup: selectedBackup, backup_id: selectedBackup.id });
      setPlan(result);
      setStep(2);
    } catch (err) {
      toast.error(normalizeError(err).message);
    } finally {
      setLoading(false);
    }
  };

  const executeRestore = async () => {
    if (!plan || !confirmed) return;
    const newOpId = crypto.randomUUID();
    setOpId(newOpId);
    setStep(6);
    setLoading(true);
    try {
      const filteredPlan: RestorePlan = {
        ...plan,
        applications_to_install: includeApps ? plan.applications_to_install : [],
        runtimes_to_install: includeRuntimes ? plan.runtimes_to_install : [],
        environments_to_reconstruct: includeEnvs ? plan.environments_to_reconstruct : [],
        configs_to_restore: includeConfigs ? plan.configs_to_restore : [],
      };
      const result = await engineClient.executeRestore({
        operation_id: newOpId,
        plan: filteredPlan,
        confirmed: true,
        dry_run: dryRun,
      });
      setReport(result);
      setStep(7);
      if (result.status === 'completed') toast.success('Restoration completed');
      else if (result.status === 'cancelled') toast.warning('Restoration cancelled safely');
      else toast.warning('Restoration finished with warnings or failed items');
    } catch (err) {
      toast.error(normalizeError(err).message);
      setStep(5);
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    if (opId) await engineClient.cancelOperation(opId).catch(() => null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon-sm" onClick={() => navigate('/backups')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight">Restoration Wizard</h1>
            <p className="text-xs text-muted-foreground">Step {step + 1} of {STEPS.length} — {STEPS[step]}</p>
          </div>
        </div>
      </div>

      {/* 8-Step Progress Bar */}
      <Card className="p-4">
        <div className="grid grid-cols-4 md:grid-cols-8 gap-2">
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              disabled={idx > step || step === 6}
              onClick={() => idx < step && setStep(idx)}
              className={`rounded-xl px-2 py-2 text-center transition-colors ${
                idx === step
                  ? 'bg-surface-ink text-surface-ink-foreground font-semibold'
                  : idx < step
                  ? 'bg-primary-soft text-primary font-medium'
                  : 'bg-surface-subtle text-muted-foreground'
              }`}
            >
              <span className="block text-[10px] opacity-75">{idx + 1}</span>
              <span className="block text-[10px] truncate">{label}</span>
            </button>
          ))}
        </div>
      </Card>

      {!isEngineLive ? (
        <EngineDisconnectedPanel />
      ) : (
        <Card className="p-6">
          {/* Step 1: Select device or backup */}
          {step === 0 && (
            <div className="space-y-4">
              <CardHeader className="p-0">
                <div>
                  <CardTitle>Select a backup to restore</CardTitle>
                  <CardDescription>Choose any local snapshot or compatible cross-device cloud backup</CardDescription>
                </div>
              </CardHeader>
              {backups.length === 0 ? (
                <EmptyState
                  icon={ArchiveRestore}
                  title="No backups available"
                  description="Create a backup first from Backup & Restore before launching restoration."
                  action={<Button onClick={() => navigate('/backups?new=1')}>Create backup</Button>}
                />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {backups.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBackupId(b.id)}
                      className={`rounded-2xl border p-4 text-left transition-all ${
                        selectedBackupId === b.id
                          ? 'border-primary bg-primary-soft/40 ring-2 ring-primary/20'
                          : 'border-border bg-surface-subtle/50 hover:border-primary/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground truncate">{b.name}</span>
                        <Badge variant="outline">{b.architecture}</Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {b.device_name} · {b.os_name} · {b.app_count} apps · {b.environment_count} envs · {formatBytes(b.size_bytes)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
              <div className="flex justify-end">
                <Button variant="primary" disabled={!selectedBackup} onClick={() => setStep(1)}>
                  Next: Retrieve details
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* Step 2: Retrieve backup details */}
          {step === 1 && selectedBackup && (
            <div className="space-y-4">
              <CardTitle>Backup Details</CardTitle>
              <div className="grid gap-3 sm:grid-cols-3 text-xs">
                <div className="rounded-xl bg-surface-subtle p-3.5">
                  <p className="text-[10px] text-muted-foreground">Source Device</p>
                  <p className="mt-1 font-semibold">{selectedBackup.device_name}</p>
                </div>
                <div className="rounded-xl bg-surface-subtle p-3.5">
                  <p className="text-[10px] text-muted-foreground">Operating System</p>
                  <p className="mt-1 font-semibold">{selectedBackup.os_name} {selectedBackup.os_version}</p>
                </div>
                <div className="rounded-xl bg-surface-subtle p-3.5">
                  <p className="text-[10px] text-muted-foreground">Archive Footprint</p>
                  <p className="mt-1 font-semibold">{formatBytes(selectedBackup.size_bytes)}</p>
                </div>
              </div>
              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(0)}>Back</Button>
                <Button variant="primary" onClick={() => void generatePlan()} disabled={loading}>
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Compare with current system
                </Button>
              </div>
            </div>
          )}

          {/* Step 3: Compare backed-up environment with current Linux system */}
          {step === 2 && plan && (
            <div className="space-y-4">
              <CardTitle>Comparison Summary</CardTitle>
              <div className="grid gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded-xl border border-primary/25 bg-primary-soft/40 p-4">
                  <p className="text-muted-foreground">To install</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">{plan.applications_to_install.length}</p>
                </div>
                <div className="rounded-xl border border-success/25 bg-success-soft/40 p-4">
                  <p className="text-muted-foreground">Already installed</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">{plan.applications_already_installed.length}</p>
                </div>
                <div className="rounded-xl border border-border bg-surface-subtle p-4">
                  <p className="text-muted-foreground">Different / newer</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">{plan.applications_newer_versions.length}</p>
                </div>
                <div className="rounded-xl border border-warning/25 bg-warning-soft/40 p-4">
                  <p className="text-muted-foreground">Conflicts / unavailable</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {plan.unavailable_applications.length + plan.conflicts.length}
                  </p>
                </div>
              </div>
              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(1)}>Back</Button>
                <Button variant="primary" onClick={() => setStep(3)}>Next: Select what to restore</Button>
              </div>
            </div>
          )}

          {/* Step 4: Select what to restore */}
          {step === 3 && plan && (
            <div className="space-y-4 text-xs">
              <CardTitle>Select Components to Restore</CardTitle>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {[
                  { label: `Applications (${plan.applications_to_install.length} to install)`, checked: includeApps, set: setIncludeApps },
                  { label: `Development Runtimes (${plan.runtimes_to_install.length})`, checked: includeRuntimes, set: setIncludeRuntimes },
                  { label: `Environments (${plan.environments_to_reconstruct.length})`, checked: includeEnvs, set: setIncludeEnvs },
                  { label: `User Configs (${plan.configs_to_restore.length})`, checked: includeConfigs, set: setIncludeConfigs },
                ].map((opt) => (
                  <label key={opt.label} className="flex items-center gap-3 rounded-xl border border-border bg-surface-subtle/60 p-3.5 cursor-pointer">
                    <Checkbox checked={opt.checked} onCheckedChange={(v) => opt.set(Boolean(v))} />
                    <span className="font-medium text-foreground">{opt.label}</span>
                  </label>
                ))}
              </div>
              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(2)}>Back</Button>
                <Button variant="primary" onClick={() => setStep(4)}>View restoration plan</Button>
              </div>
            </div>
          )}

          {/* Step 5: Detailed Restoration Plan */}
          {step === 4 && plan && (
            <div className="space-y-4 text-xs">
              <CardTitle>Restoration Plan</CardTitle>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-border p-3.5 space-y-2">
                  <p className="font-semibold">Applications to install ({plan.applications_to_install.length})</p>
                  <p className="text-[11px] text-muted-foreground max-h-24 overflow-y-auto">
                    {plan.applications_to_install.map((a) => a.display_name).join(', ') || 'None'}
                  </p>
                </div>
                <div className="rounded-xl border border-border p-3.5 space-y-2">
                  <p className="font-semibold">Already installed ({plan.applications_already_installed.length})</p>
                  <p className="text-[11px] text-muted-foreground max-h-24 overflow-y-auto">
                    {plan.applications_already_installed.slice(0, 20).map((a) => a.display_name).join(', ') || 'None'}
                  </p>
                </div>
                <div className="rounded-xl border border-border p-3.5 space-y-2">
                  <p className="font-semibold">Applications with newer/different versions ({plan.applications_newer_versions.length})</p>
                  <p className="text-[11px] text-muted-foreground">
                    {plan.applications_newer_versions.slice(0, 12).map((a) => a.display_name).join(', ') || 'None'}
                  </p>
                </div>
                <div className="rounded-xl border border-border p-3.5 space-y-2">
                  <p className="font-semibold">Unavailable applications ({plan.unavailable_applications.length})</p>
                  <p className="text-[11px] text-muted-foreground">
                    {plan.unavailable_applications.map((a) => `${a.display_name} (${a.reason})`).join(', ') || 'None'}
                  </p>
                </div>
                <div className="rounded-xl border border-border p-3.5 space-y-2">
                  <p className="font-semibold">Runtimes &amp; Environments</p>
                  <p className="text-[11px] text-muted-foreground">
                    {plan.runtimes_to_install.length} runtimes to install · {plan.environments_to_reconstruct.length} environments to reconstruct
                  </p>
                </div>
                <div className="rounded-xl border border-border p-3.5 space-y-2">
                  <p className="font-semibold">Configs to restore ({plan.configs_to_restore.length})</p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {plan.configs_to_restore.join(', ') || 'None selected'}
                  </p>
                </div>
              </div>

              {plan.conflicts.length > 0 && (
                <div className="rounded-xl border border-warning/30 bg-warning-soft/50 p-3.5 space-y-1">
                  <p className="font-semibold text-warning flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" /> Potential conflicts ({plan.conflicts.length})
                  </p>
                  {plan.conflicts.map((c, idx) => (
                    <p key={idx} className="text-[11px]">{c.message}</p>
                  ))}
                </div>
              )}

              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(3)}>Back</Button>
                <Button variant="primary" onClick={() => setStep(5)}>Proceed to confirmation</Button>
              </div>
            </div>
          )}

          {/* Step 6: Confirm restoration */}
          {step === 5 && (
            <div className="space-y-4 text-xs">
              <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft/50 p-4 text-warning">
                <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Warning before system modification</p>
                  <p className="mt-1 text-[11px]">
                    Restoring applications and configs can overwrite matching files or require elevated package-manager privileges. Review your dry-run mode carefully.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-border bg-surface-subtle p-4">
                <div>
                  <p className="font-semibold text-foreground">Dry-run simulation mode (recommended first)</p>
                  <p className="text-[11px] text-muted-foreground">Validates the restore plan without invoking elevated package installs.</p>
                </div>
                <Switch checked={dryRun} onCheckedChange={setDryRun} />
              </div>

              <label className="flex items-center gap-3 rounded-xl border border-border p-4 cursor-pointer">
                <Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(Boolean(v))} />
                <span className="font-medium text-foreground">
                  I reviewed the restoration plan and authorize Pakto to execute it.
                </span>
              </label>

              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(4)}>Back</Button>
                <Button variant="primary" disabled={!confirmed} onClick={() => void executeRestore()}>
                  Execute restoration
                </Button>
              </div>
            </div>
          )}

          {/* Step 7: Live Execution Progress */}
          {step === 6 && (
            <div className="space-y-4 py-6">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-semibold">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  {activeEvent?.stage?.replace(/_/g, ' ') || 'Running restoration'}
                </span>
                <span className="font-semibold tabular-nums">{Math.round(activeEvent?.progress ?? 0)}%</span>
              </div>
              <Progress value={activeEvent?.progress ?? 0} />
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl bg-surface-subtle p-3">
                  <p className="text-[10px] text-muted-foreground">Completed</p>
                  <p className="font-semibold tabular-nums">{activeEvent?.completed ?? 0}</p>
                </div>
                <div className="rounded-xl bg-surface-subtle p-3">
                  <p className="text-[10px] text-muted-foreground">Failed</p>
                  <p className="font-semibold tabular-nums text-destructive">{activeEvent?.failed ?? 0}</p>
                </div>
                <div className="rounded-xl bg-surface-subtle p-3">
                  <p className="text-[10px] text-muted-foreground">Remaining</p>
                  <p className="font-semibold tabular-nums">{activeEvent?.remaining ?? 0}</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Current: {activeEvent?.current_item || activeEvent?.message || 'Preparing...'}
              </p>
              <div className="flex justify-end">
                <Button variant="outline" onClick={() => void handleCancel()}>Cancel safely</Button>
              </div>
            </div>
          )}

          {/* Step 8: Final Restoration Report */}
          {step === 7 && report && (
            <div className="space-y-4 text-xs">
              <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-subtle p-4">
                {report.failed_operations.length === 0 ? (
                  <CheckCircle2 className="h-6 w-6 text-success shrink-0" />
                ) : (
                  <XCircle className="h-6 w-6 text-warning shrink-0" />
                )}
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Restoration {report.status} {report.dry_run ? '(Dry Run)' : ''}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Finished {new Date(report.finished_at).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-success-soft/45 p-3.5">
                  <p className="text-muted-foreground">Restored apps</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">{report.restored_applications.length}</p>
                </div>
                <div className="rounded-xl bg-primary-soft/45 p-3.5">
                  <p className="text-muted-foreground">Environments</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">{report.reconstructed_environments.length}</p>
                </div>
                <div className="rounded-xl bg-surface-subtle p-3.5">
                  <p className="text-muted-foreground">Skipped</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">{report.skipped_applications.length}</p>
                </div>
                <div className="rounded-xl bg-destructive/10 p-3.5">
                  <p className="text-muted-foreground">Failed</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-destructive">{report.failed_operations.length}</p>
                </div>
              </div>

              {report.failed_operations.length > 0 && (
                <div className="rounded-xl border border-destructive/25 p-3.5 space-y-2">
                  <p className="font-semibold text-destructive">Failed operations</p>
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {report.failed_operations.map((f, i) => (
                      <p key={i} className="text-[11px]">
                        <span className="font-semibold">{f.name}:</span> {f.reason}
                      </p>
                    ))}
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setStep(5)}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry failed operations
                  </Button>
                </div>
              )}

              <CardContent className="p-0 flex justify-end gap-2">
                <Button variant="outline" onClick={() => navigate('/backups')}>Back to Backups</Button>
                <Button variant="primary" onClick={() => navigate('/')}>Go to Overview</Button>
              </CardContent>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
