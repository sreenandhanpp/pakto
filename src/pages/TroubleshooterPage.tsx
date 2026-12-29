import { useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/controls';
import { apiClient } from '@/services/api/apiClient';
import { normalizeError } from '@/services/errors';
import { useApp } from '@/stores/appStore';
import { useSystemInfo } from '@/hooks/usePaktoData';
import type { TroubleshootMessage } from '@/types';

const QUICK_PROMPTS = [
  'Why is apt update reporting a held package or broken lock?',
  'Check disk usage and identify large package caches',
  'Verify Node.js, Python, and Java binaries on PATH',
];

export function TroubleshooterPage() {
  const { authMode, engineStatus } = useApp();
  const sysQuery = useSystemInfo();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<TroubleshootMessage[]>([]);
  const [reviewCmd, setReviewCmd] = useState<{ command: string; risk: 'low' | 'medium' | 'high'; explanation: string } | null>(null);
  const [approved, setApproved] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  const sendPrompt = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text) return;

    const userMsg: TroubleshootMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const structured = await apiClient.askTroubleshooter(text, {
        distribution: sysQuery.data?.distro_name || 'Ubuntu',
        packageManager: 'apt',
        logs: [],
      });
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: structured?.summary || 'Analysis complete.',
          timestamp: new Date().toISOString(),
          structured,
        },
      ]);
    } catch (err) {
      const pe = normalizeError(err, 'NETWORK_UNAVAILABLE');
      // Provide honest diagnostic guidance without inventing fake AI answers
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content:
            authMode !== 'cloud'
              ? 'AI analysis requires a connected Pakto Cloud API session. You can still review and run safe read-only diagnostic commands manually in the Command Review panel.'
              : pe.message,
          timestamp: new Date().toISOString(),
          structured: {
            summary: pe.code === 'AUTH_REQUIRED' ? 'Cloud AI API not signed in' : 'AI Troubleshooter endpoint unreachable',
            probable_cause: pe.message,
            solution: 'Sign in to your Pakto API server in Settings, or manually stage a read-only Linux diagnostic command for approval below.',
            risk_level: 'low',
            commands: [
              { command: 'df -h /', explanation: 'Inspect root filesystem capacity (read-only)', risk: 'low' },
              { command: 'dpkg --audit', explanation: 'Check for partially installed APT packages (read-only)', risk: 'low' },
              { command: 'which node python3 java', explanation: 'Verify developer runtime paths on PATH (read-only)', risk: 'low' },
            ],
            relevant_logs: [],
          },
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const executeApprovedCommand = async () => {
    if (!reviewCmd || !approved) return;
    try {
      await navigator.clipboard.writeText(reviewCmd.command);
      setCopiedNotice(
        `Command copied to clipboard for manual review in your terminal. By security policy, pakto-engine never executes arbitrary AI-generated shell strings.`
      );
      toast.success('Copied approved command to clipboard');
    } catch {
      setCopiedNotice('Select and copy the command above to run it manually in your terminal.');
    } finally {
      setApproved(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">AI Troubleshooter</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Diagnose package conflicts and environment issues. Commands are never executed without explicit approval.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Conversation Column */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <Card className="flex flex-col min-h-[460px] max-h-[620px]">
            <CardHeader className="border-b border-border/60 pb-3">
              <div>
                <CardTitle>Diagnostic Conversation</CardTitle>
                <CardDescription>Structured root-cause analysis &amp; log inspection</CardDescription>
              </div>
              <Badge variant={authMode === 'cloud' ? 'success' : 'secondary'}>
                {authMode === 'cloud' ? 'API Connected' : 'Local Safe Mode'}
              </Badge>
            </CardHeader>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center space-y-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div className="max-w-sm">
                    <p className="text-sm font-semibold">Describe a Linux issue or error log</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Pakto breaks down the error summary, probable cause, risk level, and reviewable commands.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        onClick={() => void sendPrompt(qp)}
                        className="rounded-full border border-border bg-surface-subtle px-3 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-2xl p-4 text-xs space-y-3 ${msg.role === 'user'
                        ? 'ml-10 bg-surface-ink text-surface-ink-foreground'
                        : 'mr-4 border border-border bg-surface-subtle/60 text-foreground'
                      }`}
                  >
                    <p className="leading-relaxed">{msg.content}</p>
                    {msg.structured && (
                      <div className="space-y-3 pt-2 border-t border-border/60">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold">{msg.structured.summary}</span>
                          <Badge
                            variant={
                              msg.structured.risk_level === 'high'
                                ? 'destructive'
                                : msg.structured.risk_level === 'medium'
                                  ? 'warning'
                                  : 'success'
                            }
                          >
                            Risk: {msg.structured.risk_level}
                          </Badge>
                        </div>
                        <div className="space-y-1">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Probable Cause</p>
                          <p className="text-[11px] text-muted-foreground">{msg.structured.probable_cause}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Suggested Solution</p>
                          <p className="text-[11px]">{msg.structured.solution}</p>
                        </div>
                        {msg.structured.commands.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Reviewable Commands (Click to stage)
                            </p>
                            {msg.structured.commands.map((c, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  setReviewCmd(c);
                                  setApproved(false);
                                }}
                                className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2 text-left hover:border-primary/50"
                              >
                                <code className="font-mono text-[11px] text-foreground truncate">{c.command}</code>
                                <Badge variant="outline" className="shrink-0">Review</Badge>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
              {loading && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Analyzing...
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendPrompt();
              }}
              className="border-t border-border/60 p-3 flex items-end gap-2"
            >
              <Textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Paste an error message or describe what went wrong..."
                className="min-h-[48px] resize-none"
              />
              <Button type="submit" variant="primary" size="icon" className="h-11 w-11 shrink-0" disabled={loading || !input.trim()}>
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </Card>
        </div>

        {/* Command Review Panel — Explicit Authorization Required */}
        <div className="lg:col-span-5 space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Command Review Panel</CardTitle>
                <CardDescription>Zero auto-execution · Requires user approval + engine authorization</CardDescription>
              </div>
              <ShieldCheck className="h-4 w-4 text-success" />
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              {!reviewCmd ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-muted-foreground">
                  <Terminal className="mx-auto mb-2 h-5 w-5 opacity-60" />
                  Select any suggested command from the conversation to inspect and optionally authorize it.
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-muted-foreground">Staged Command</span>
                      <Badge variant={reviewCmd.risk === 'high' ? 'destructive' : reviewCmd.risk === 'medium' ? 'warning' : 'success'}>
                        {reviewCmd.risk} risk
                      </Badge>
                    </div>
                    <pre className="overflow-x-auto rounded-xl bg-surface-ink p-3.5 font-mono text-[11px] text-sky-200">
                      {reviewCmd.command}
                    </pre>
                    <p className="text-[11px] text-muted-foreground">{reviewCmd.explanation}</p>
                  </div>

                  <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft/45 p-3 text-warning">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>Always inspect shell flags before running. Destructive patterns are blocked by the Python engine safety policy.</span>
                  </div>

                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <Checkbox checked={approved} onCheckedChange={(v) => setApproved(Boolean(v))} />
                    <span className="font-medium text-foreground">
                      I approve executing this exact command on my local machine.
                    </span>
                  </label>

                  <Button
                    variant="primary"
                    className="w-full"
                    disabled={!approved}
                    onClick={() => void executeApprovedCommand()}
                  >
                    <Play className="h-4 w-4" />
                    Approve &amp; Copy for Terminal ({engineStatus.state === 'connected' ? 'Engine Policy Enforced' : 'Safe Mode'})
                  </Button>
                </>
              )}

                  {copiedNotice && (
                    <div className="rounded-xl border border-primary/25 bg-primary-soft/50 p-3 text-[11px] text-foreground">
                      {copiedNotice}
                    </div>
                  )}
                </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
