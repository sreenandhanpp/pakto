import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArchiveRestore,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Laptop,
  Loader2,
  MailCheck,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { PaktoLogo } from '@/components/layout/PaktoLogo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/controls';
import { Badge } from '@/components/ui/badge';
import { apiClient } from '@/services/api/apiClient';
import { normalizeError } from '@/services/errors';
import {
  forgotPasswordSchema,
  loginSchema,
  registerDeviceSchema,
  registerSchema,
  verifyEmailSchema,
} from '@/schemas';
import { useApp } from '@/stores/appStore';
import { useSystemInfo } from '@/hooks/usePaktoData';

function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const { apiBaseUrl } = useApp();
  return (
    <div className="min-h-screen bg-background flex flex-col lg:flex-row">
      {/* Left Brand Showcase */}
      <div className="hidden lg:flex lg:w-[46%] flex-col justify-between bg-surface-ink p-12 text-white">
        <PaktoLogo className="[&_span]:text-white" />
        <div className="space-y-6 max-w-md">
          <Badge className="bg-white/10 text-sky-300 border-white/15">
            AI-powered Linux Backup &amp; App Manager
          </Badge>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            Snapshot your Linux apps, runtimes, and dev environments in seconds.
          </h1>
          <p className="text-sm text-white/70 leading-relaxed">
            Restore your complete workstation across Ubuntu, Fedora, Debian, or Arch devices with
            transparent diff plans, sensitive-file exclusions, and zero-trust AI troubleshooting.
          </p>
          <div className="space-y-3 pt-2">
            {[
              { icon: ArchiveRestore, text: 'Cross-device environment restoration wizard' },
              { icon: ShieldCheck, text: 'Automatic exclusions for SSH keys, GPG & .env secrets' },
              { icon: Sparkles, text: 'Approval-gated AI diagnostics via local sidecar IPC' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.text} className="flex items-center gap-3 text-xs text-white/80">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/5">
                    <Icon className="h-4 w-4 text-sky-300" />
                  </span>
                  <span>{item.text}</span>
                </div>
              );
            })}
          </div>
        </div>
        <p className="text-[11px] text-white/45 font-mono truncate">API endpoint: {apiBaseUrl}</p>
      </div>

      {/* Right Form Container */}
      <div className="flex flex-1 flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex justify-center">
            <PaktoLogo />
          </div>
          <div className="text-center lg:text-left">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
          </div>
          <Card className="p-6 shadow-card">{children}</Card>
        </div>
      </div>
    </div>
  );
}

export function WelcomePage() {
  const navigate = useNavigate();
  const { setSession, engineStatus } = useApp();

  const enterLocalMode = () => {
    setSession(null, 'local');
    toast.info('Opened in Local Engine Mode. Cloud backup sync stays disconnected until you sign in.');
    navigate('/');
  };

  return (
    <AuthLayout
      title="Welcome to Pakto"
      subtitle="Choose how you want to start managing this Linux workstation."
    >
      <div className="space-y-4">
        <Button size="lg" className="w-full justify-between" asChild>
          <Link to="/login">
            <span>Sign in to Pakto Cloud</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>

        <Button size="lg" variant="outline" className="w-full justify-between" asChild>
          <Link to="/register">
            <span>Create a new account</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>

        <div className="relative py-2">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-[11px] uppercase">
            <span className="bg-card px-2 text-muted-foreground">or work offline</span>
          </div>
        </div>

        <button
          type="button"
          onClick={enterLocalMode}
          className="flex w-full items-center gap-3 rounded-2xl border border-border bg-surface-subtle p-4 text-left transition-colors hover:border-primary/40 hover:bg-primary-soft/30"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card">
            <Cpu className="h-4 w-4 text-primary" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-foreground">Continue with Local Engine</p>
            <p className="text-[11px] text-muted-foreground">
              Scan apps, runtimes, health &amp; create local backups ({engineStatus.state === 'connected' ? 'engine live' : 'engine standby'}).
            </p>
          </div>
        </button>
      </div>
    </AuthLayout>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const { setSession } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check your input');
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.login(parsed.data.email, parsed.data.password);
      setSession(res.user, 'cloud');
      toast.success(`Signed in as ${res.user.name}`);
      navigate('/register-device');
    } catch (err) {
      setError(normalizeError(err, 'NETWORK_UNAVAILABLE').message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Sign in" subtitle="Access your connected devices and cloud backup profiles.">
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@domain.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="login-password">Password</Label>
            <Link to="/forgot-password" className="text-[11px] font-medium text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Sign in
        </Button>
        <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
          <Link to="/register" className="text-primary hover:underline font-medium">
            Create account
          </Link>
          <Link to="/" className="hover:text-foreground">
            Back to local dashboard
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = registerSchema.safeParse({ name, email, password, confirmPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check your input');
      return;
    }
    setLoading(true);
    try {
      await apiClient.register({ name: parsed.data.name, email: parsed.data.email, password: parsed.data.password });
      toast.success('Account created! Check your email for the verification code.');
      navigate(`/verify-email?email=${encodeURIComponent(parsed.data.email)}`);
    } catch (err) {
      setError(normalizeError(err, 'NETWORK_UNAVAILABLE').message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Create account" subtitle="Back up and restore Linux workstations across devices.">
      <form onSubmit={onSubmit} className="space-y-3.5">
        {error && (
          <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="reg-name">Full name</Label>
          <Input id="reg-name" placeholder="Alex Rivera" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reg-email">Email</Label>
          <Input id="reg-email" type="email" placeholder="alex@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reg-password">Password</Label>
          <Input id="reg-password" type="password" placeholder="Min 8 chars, 1 uppercase, 1 number" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reg-confirm">Confirm password</Label>
          <Input id="reg-confirm" type="password" placeholder="Repeat password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Create account
        </Button>
        <p className="text-center text-xs text-muted-foreground pt-1">
          Already registered?{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Enter a valid email');
      return;
    }
    setLoading(true);
    try {
      await apiClient.forgotPassword(parsed.data.email);
      setSent(true);
    } catch (err) {
      setError(normalizeError(err, 'NETWORK_UNAVAILABLE').message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Reset password" subtitle="We'll send a secure reset link to your email.">
      {sent ? (
        <div className="flex flex-col items-center text-center py-4 space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success">
            <MailCheck className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold">Reset instructions sent</p>
          <p className="text-xs text-muted-foreground">Check {email} for your recovery link.</p>
          <Button asChild className="mt-2">
            <Link to="/login">Return to sign in</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="fp-email">Account email</Label>
            <Input id="fp-email" type="email" placeholder="you@domain.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Send reset link
          </Button>
          <div className="text-center">
            <Link to="/login" className="text-xs text-muted-foreground hover:text-foreground">
              Back to sign in
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState(params.get('email') || '');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = verifyEmailSchema.safeParse({ email, code });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Enter a valid code');
      return;
    }
    setLoading(true);
    try {
      await apiClient.verifyEmail(parsed.data.email, parsed.data.code);
      toast.success('Email verified successfully.');
      navigate('/login');
    } catch (err) {
      setError(normalizeError(err, 'NETWORK_UNAVAILABLE').message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Verify your email" subtitle="Enter the 6-digit verification code sent to your inbox.">
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="ver-email">Email</Label>
          <Input id="ver-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ver-code">Verification code</Label>
          <Input
            id="ver-code"
            className="font-mono tracking-widest text-center text-base"
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Verify email
        </Button>
      </form>
    </AuthLayout>
  );
}

export function RegisterDevicePage() {
  const navigate = useNavigate();
  const { data: sysInfo } = useSystemInfo();
  const [name, setName] = useState('');
  const [distro, setDistro] = useState('');
  const [version, setVersion] = useState('');
  const [architecture, setArchitecture] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (sysInfo) {
      setName((prev) => prev || sysInfo.hostname);
      setDistro((prev) => prev || sysInfo.distro_name);
      setVersion((prev) => prev || sysInfo.distro_version);
      setArchitecture((prev) => prev || sysInfo.architecture);
    }
  }, [sysInfo]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = registerDeviceSchema.safeParse({ name, distro, version, architecture });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Complete device metadata');
      return;
    }
    setLoading(true);
    try {
      await apiClient.registerDevice(parsed.data);
      toast.success(`Registered device "${parsed.data.name}"`);
      navigate('/devices');
    } catch (err) {
      setError(normalizeError(err, 'NETWORK_UNAVAILABLE').message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Register this device"
      subtitle="Link this Linux workstation to your Pakto account for cross-device backups."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-subtle p-3">
          <Laptop className="h-5 w-5 text-primary shrink-0" />
          <p className="text-xs text-muted-foreground">
            {sysInfo
              ? 'Hardware and OS details detected automatically by the local Python engine.'
              : 'Enter this workstation details manually or start the local engine to auto-detect.'}
          </p>
        </div>
        {error && (
          <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="dev-name">Device name</Label>
          <Input id="dev-name" placeholder="thinkpad-ubuntu" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="dev-distro">Distribution</Label>
            <Input id="dev-distro" placeholder="Ubuntu 24.04 LTS" value={distro} onChange={(e) => setDistro(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dev-ver">Version</Label>
            <Input id="dev-ver" placeholder="24.04" value={version} onChange={(e) => setVersion(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dev-arch">Architecture</Label>
          <Input id="dev-arch" placeholder="x86_64" value={architecture} onChange={(e) => setArchitecture(e.target.value)} />
        </div>
        <div className="flex items-center gap-2 pt-1">
          <Button type="submit" className="flex-1" disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Register device
          </Button>
          <Button type="button" variant="outline" onClick={() => navigate('/')}>
            Skip
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
