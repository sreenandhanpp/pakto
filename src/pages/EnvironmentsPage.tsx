import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArchiveRestore,
  ArrowLeft,
  Boxes,
  CheckCircle2,
  FolderGit2,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/controls';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlays';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EngineDisconnectedPanel, EmptyState, LoadingCardRows } from '@/components/ui/state-panels';
import { useEnvironmentsScan } from '@/hooks/usePaktoData';
import { useApp } from '@/stores/appStore';
import { createVenvSchema } from '@/schemas';
import type { RuntimeGroup } from '@/types';

function RuntimeSection({
  group,
  onCreateVenv,
}: {
  group: RuntimeGroup;
  onCreateVenv: () => void;
}) {
  const navigate = useNavigate();

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">Active Version</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-foreground">
            {group.active_version || 'Not installed'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">Version Manager</p>
          <p className="mt-1.5 text-xl font-semibold text-foreground">{group.version_manager}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">Detected Environments</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums text-foreground">{group.environments.length}</p>
        </Card>
      </div>

      {group.environments.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title={`No ${group.label} environments detected`}
          description={`Install ${group.label} or create a virtual environment to manage it here.`}
          action={
            group.runtime === 'python' ? (
              <Button size="sm" variant="primary" onClick={onCreateVenv}>
                <Plus className="h-3.5 w-3.5" /> Create virtualenv
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {group.environments.map((env) => (
            <Card key={env.id} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-foreground">{env.name}</h3>
                      {env.active && <Badge variant="success">Active</Badge>}
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                      v{env.version} · {env.manager}
                    </p>
                  </div>
                  <Badge variant="outline">{env.packages_count} pkgs</Badge>
                </div>
                <div className="mt-3 rounded-xl bg-surface-subtle px-3 py-2 font-mono text-[11px] text-muted-foreground break-all">
                  {env.install_location}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="outline" asChild>
                    <Link to={`/environments/${env.runtime}/${encodeURIComponent(env.id)}`}>Details</Link>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => toast.info(`Switching active ${group.label} version requires shell profile integration via the local engine.`)}
                  >
                    Switch
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => navigate('/backups?new=1')}>
                    Backup
                  </Button>
                </div>
                {env.manager === 'venv' && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => toast.warning(`Confirm removal of ${env.name} in the local engine.`)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {group.projects.length > 0 && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Associated Project Manifests</CardTitle>
              <CardDescription>Detected workspace manifests referencing {group.label}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {group.projects.map((p) => (
              <div
                key={p.manifest}
                className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-surface-subtle/60 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FolderGit2 className="h-4 w-4 text-primary shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">{p.name}</p>
                    <p className="font-mono text-[10px] text-muted-foreground truncate">{p.manifest}</p>
                  </div>
                </div>
                <Badge variant="secondary">{p.dependencies_count} deps</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function EnvironmentsPage() {
  const { engineStatus } = useApp();
  const isEngineLive = engineStatus.state === 'connected';
  const { data, isLoading, isFetching, refetch } = useEnvironmentsScan();
  const [venvOpen, setVenvOpen] = useState(false);
  const [venvName, setVenvName] = useState('');
  const [venvVersion, setVenvVersion] = useState('3.12');
  const [venvPath, setVenvPath] = useState('');

  const handleCreateVenv = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = createVenvSchema.safeParse({ name: venvName, pythonVersion: venvVersion, projectPath: venvPath || undefined });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || 'Check virtualenv name');
      return;
    }
    setVenvOpen(false);
    toast.info(`Queued Python venv "${parsed.data.name}" (${parsed.data.pythonVersion}). Local engine creation hook ready.`);
    setVenvName('');
    setVenvPath('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Environments</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Manage Node.js, Python virtual environments, and installed Java JDKs
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={!isEngineLive || isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Rescan runtimes
          </Button>
          <Button variant="primary" size="sm" onClick={() => setVenvOpen(true)} disabled={!isEngineLive}>
            <Plus className="h-3.5 w-3.5" />
            New Python venv
          </Button>
        </div>
      </div>

      {!isEngineLive ? (
        <EngineDisconnectedPanel />
      ) : isLoading ? (
        <LoadingCardRows count={3} />
      ) : (
        <Tabs defaultValue="node">
          <TabsList>
            <TabsTrigger value="node">Node.js</TabsTrigger>
            <TabsTrigger value="python">Python</TabsTrigger>
            <TabsTrigger value="java">Java</TabsTrigger>
          </TabsList>
          {(data?.runtimes ?? []).map((rt) => (
            <TabsContent key={rt.runtime} value={rt.runtime}>
              <RuntimeSection group={rt} onCreateVenv={() => setVenvOpen(true)} />
            </TabsContent>
          ))}
        </Tabs>
      )}

      <Dialog open={venvOpen} onOpenChange={setVenvOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Python Virtual Environment</DialogTitle>
            <DialogDescription>Configure a new isolated venv using your local Python interpreter.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateVenv} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="venv-name">Environment name</Label>
              <Input id="venv-name" placeholder=".venv-api" value={venvName} onChange={(e) => setVenvName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="venv-ver">Python version</Label>
              <Input id="venv-ver" value={venvVersion} onChange={(e) => setVenvVersion(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="venv-path">Project path (optional)</Label>
              <Input id="venv-path" placeholder="~/Projects/my-service" value={venvPath} onChange={(e) => setVenvPath(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setVenvOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Create environment</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function EnvironmentDetailsPage() {
  const { runtime, id } = useParams();
  const navigate = useNavigate();
  const { data } = useEnvironmentsScan();

  const decodedId = id ? decodeURIComponent(id) : '';
  const group = data?.runtimes.find((r) => r.runtime === runtime);
  const env = group?.environments.find((e) => e.id === decodedId);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button variant="outline" size="icon-sm" onClick={() => navigate('/environments')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">{env?.name || decodedId || 'Environment Details'}</h1>
          <p className="text-xs text-muted-foreground">
            {group?.label || runtime} runtime configuration &amp; linked projects
          </p>
        </div>
      </div>

      {!env ? (
        <EmptyState
          icon={Terminal}
          title="Environment not found"
          description="Rescan runtimes from the Environments page to refresh local metadata."
          action={<Button onClick={() => navigate('/environments')}>Back to Environments</Button>}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className={`h-4 w-4 ${env.active ? 'text-success' : 'text-muted-foreground'}`} />
                <span className="text-sm font-semibold">{env.active ? 'Active system version' : 'Installed environment'}</span>
              </div>
              <Badge variant="outline">{env.manager}</Badge>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-surface-subtle p-3">
                <p className="text-[10px] text-muted-foreground">Version</p>
                <p className="mt-0.5 font-mono font-semibold">{env.version}</p>
              </div>
              <div className="rounded-xl bg-surface-subtle p-3">
                <p className="text-[10px] text-muted-foreground">Package Count</p>
                <p className="mt-0.5 font-semibold tabular-nums">{env.packages_count}</p>
              </div>
              <div className="col-span-2 rounded-xl bg-surface-subtle p-3">
                <p className="text-[10px] text-muted-foreground">Install Location</p>
                <p className="mt-0.5 font-mono text-[11px] break-all">{env.install_location}</p>
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-semibold">Actions</h3>
            <Button className="w-full justify-start" variant="primary" onClick={() => navigate('/backups?new=1')}>
              <ArchiveRestore className="h-4 w-4" />
              Backup environment
            </Button>
            <Button className="w-full justify-start" variant="outline" onClick={() => navigate('/restore')}>
              Restore from snapshot
            </Button>
          </Card>
        </div>
      )}
    </div>
  );
}
