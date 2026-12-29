import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Laptop,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, Switch } from '@/components/ui/controls';
import { Badge } from '@/components/ui/badge';
import { useApiHealth } from '@/hooks/usePaktoData';
import { settingsUrlsSchema } from '@/schemas';
import { configStore, DEFAULT_BACKUP_EXCLUSIONS, type ThemeMode, useApp } from '@/stores/appStore';

export function SettingsPage() {
  const navigate = useNavigate();
  const {
    theme,
    setTheme,
    user,
    authMode,
    logout,
    apiBaseUrl,
    setApiBaseUrl,
    engineStatus,
    refreshEngineStatus,
  } = useApp();
  const apiHealth = useApiHealth();

  const [apiInput, setApiInput] = useState(apiBaseUrl);
  const [exclusions, setExclusions] = useState<string[]>(() => configStore.getExclusions());
  const [newPattern, setNewPattern] = useState('');
  const [schedule, setSchedule] = useState(() => configStore.getBackupSchedule());
  const [updatePrefs, setUpdatePrefs] = useState(() => configStore.getUpdatePrefs());

  const saveUrls = () => {
    const parsed = settingsUrlsSchema.safeParse({ apiBaseUrl: apiInput });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || 'Enter a valid API URL');
      return;
    }
    setApiBaseUrl(parsed.data.apiBaseUrl);
    void apiHealth.refetch();
    toast.success('API endpoint saved');
  };

  const addExclusion = () => {
    const pat = newPattern.trim();
    if (!pat || exclusions.includes(pat)) return;
    const next = [...exclusions, pat];
    setExclusions(next);
    configStore.setExclusions(next);
    setNewPattern('');
    toast.success('Added exclusion pattern');
  };

  const removeExclusion = (pat: string) => {
    const next = exclusions.filter((x) => x !== pat);
    setExclusions(next);
    configStore.setExclusions(next);
  };

  const saveSchedule = (patch: Partial<typeof schedule>) => {
    const next = { ...schedule, ...patch };
    setSchedule(next);
    configStore.setBackupSchedule(next);
    toast.success('Backup schedule updated');
  };

  const saveUpdatePrefs = (patch: Partial<typeof updatePrefs>) => {
    const next = { ...updatePrefs, ...patch };
    setUpdatePrefs(next);
    configStore.setUpdatePrefs(next);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">Settings</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Configure account sync, API/engine endpoints, backup exclusions, and appearance
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Account & Connected Devices */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Account &amp; Devices</CardTitle>
              <CardDescription>Cloud identity and workstation pairing</CardDescription>
            </div>
            <Badge variant={authMode === 'cloud' ? 'success' : 'secondary'}>
              {authMode === 'cloud' ? 'Signed in' : 'Local mode'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="rounded-xl bg-surface-subtle p-3.5">
              <p className="font-semibold text-foreground">{user?.name || 'Local Workstation User'}</p>
              <p className="text-[11px] text-muted-foreground">{user?.email || 'Cloud synchronization not signed in'}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" asChild>
                <Link to="/devices">
                  <Laptop className="h-3.5 w-3.5" />
                  Connected devices
                </Link>
              </Button>
              {authMode === 'cloud' ? (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => void logout().then(() => navigate('/welcome'))}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout
                </Button>
              ) : (
                <Button size="sm" variant="primary" asChild>
                  <Link to="/login">Sign in to Pakto Cloud</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Theme */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>Light mode is recommended as the default</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTheme(mode)}
                  className={`rounded-xl border px-3 py-3 text-xs font-semibold capitalize transition-all ${theme === mode
                      ? 'border-surface-ink bg-surface-ink text-surface-ink-foreground'
                      : 'border-border bg-surface-subtle text-foreground hover:border-primary/40'
                    }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Endpoints */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Backend API &amp; Local Engine</CardTitle>
              <CardDescription>Configurable endpoints for Pakto Express API and Python IPC dev bridge</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="api-url">Pakto Express API Base URL</Label>
                <Badge variant={apiHealth.data?.ok ? 'success' : 'secondary'}>
                  {apiHealth.data?.ok ? `OK (${apiHealth.data.latency_ms}ms)` : 'Offline'}
                </Badge>
              </div>
              <Input id="api-url" value={apiInput} onChange={(e) => setApiInput(e.target.value)} className="font-mono text-[11px]" />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Local Engine Sidecar (Protocol v1)</Label>
                <Badge variant={engineStatus.state === 'connected' ? 'success' : 'secondary'}>
                  {engineStatus.state}
                </Badge>
              </div>
              <div className="flex h-9 items-center justify-between rounded-xl border border-border bg-surface-subtle px-3 font-mono text-[11px] text-muted-foreground">
                <span>stdio IPC (Tauri v2 sidecar)</span>
                <span>{apiHealth.data?.r2Configured ? 'R2 Ready' : 'R2 Unset'} · {apiHealth.data?.aiConfigured ? 'AI Ready' : 'AI Unset'}</span>
              </div>
            </div>
            <div className="md:col-span-2 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="primary" onClick={saveUrls}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Save endpoints
              </Button>
              <Button size="sm" variant="outline" onClick={() => void refreshEngineStatus()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Test engine
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Backup Scheduling */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Backup Scheduling</CardTitle>
              <CardDescription>Automated snapshot cadence &amp; retention</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium">Enable scheduled backups</span>
              <Switch checked={schedule.enabled} onCheckedChange={(v) => saveSchedule({ enabled: v })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Frequency</Label>
                <select
                  value={schedule.frequency}
                  onChange={(e) => saveSchedule({ frequency: e.target.value as typeof schedule.frequency })}
                  className="flex h-9 w-full rounded-xl border border-input bg-card px-3 text-xs"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="manual">Manual only</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Retention count</Label>
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={schedule.retentionCount}
                  onChange={(e) => saveSchedule({ retentionCount: Number(e.target.value) || 10 })}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Update & Privacy Preferences */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Updates &amp; Privacy</CardTitle>
              <CardDescription>Control package polling and security notifications</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {[
              { label: 'Automatically check for updates', key: 'autoCheck' as const },
              { label: 'Include Snap packages in scans', key: 'includeSnap' as const },
              { label: 'Include Flatpak apps in scans', key: 'includeFlatpak' as const },
              { label: 'Notify on security-critical updates', key: 'notifyOnSecurity' as const },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between py-0.5">
                <span>{item.label}</span>
                <Switch
                  checked={updatePrefs[item.key]}
                  onCheckedChange={(v) => saveUpdatePrefs({ [item.key]: v })}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Sensitive-File Backup Exclusions */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Backup Exclusions &amp; Security</CardTitle>
              <CardDescription>Glob patterns excluded from every backup manifest and archive</CardDescription>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setExclusions(DEFAULT_BACKUP_EXCLUSIONS);
                configStore.setExclusions(DEFAULT_BACKUP_EXCLUSIONS);
                toast.info('Reset exclusions to defaults');
              }}
            >
              Reset defaults
            </Button>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex gap-2">
              <Input
                placeholder="Add glob pattern, e.g. ~/Secrets/** or **/*.sqlite"
                value={newPattern}
                onChange={(e) => setNewPattern(e.target.value)}
                className="font-mono text-[11px]"
              />
              <Button size="sm" variant="primary" onClick={addExclusion}>
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {exclusions.map((pat) => (
                <span
                  key={pat}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-2.5 py-1 font-mono text-[11px]"
                >
                  <Shield className="h-3 w-3 text-success" />
                  {pat}
                  <button
                    type="button"
                    onClick={() => removeExclusion(pat)}
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Remove ${pat}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
