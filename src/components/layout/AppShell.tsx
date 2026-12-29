import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AppWindow,
  ArchiveRestore,
  ArrowUpCircle,
  Bell,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Laptop,
  LayoutDashboard,
  LogOut,
  Moon,
  Search,
  Settings,
  Sparkles,
  Stethoscope,
  Sun,
  User,
} from 'lucide-react';
import { PaktoLogo } from '@/components/layout/PaktoLogo';
import { CommandSearchDialog } from '@/components/layout/CommandSearchDialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/overlays';
import { useApp } from '@/stores/appStore';
import { cn, formatRelativeTime } from '@/utils/cn';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/applications', label: 'Applications', icon: AppWindow },
  { to: '/updates', label: 'Updates', icon: ArrowUpCircle },
  { to: '/environments', label: 'Environments', icon: Boxes },
  { to: '/backups', label: 'Backup & Restore', icon: ArchiveRestore },
  { to: '/troubleshooter', label: 'AI Troubleshooter', icon: Sparkles },
  { to: '/health', label: 'System Health', icon: Stethoscope },
  { to: '/activity', label: 'Activity History', icon: Activity },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const TOP_PILL_NAV = [
  { to: '/', label: 'Overview', end: true },
  { to: '/applications', label: 'Apps' },
  { to: '/updates', label: 'Updates' },
  { to: '/environments', label: 'Environments' },
  { to: '/backups', label: 'Backup & Restore' },
];

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const {
    resolvedTheme,
    setTheme,
    user,
    authMode,
    logout,
    engineStatus,
    refreshEngineStatus,
    latestEvents,
    clearEvents,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const engineDotClass =
    engineStatus.state === 'connected'
      ? 'bg-emerald-500'
      : engineStatus.state === 'starting'
        ? 'bg-amber-400 animate-pulse'
        : 'bg-rose-500';

  const engineLabel =
    engineStatus.state === 'connected'
      ? 'Engine Live'
      : engineStatus.state === 'starting'
        ? 'Connecting...'
        : 'Engine Offline';

  const handleLogout = async () => {
    await logout();
    navigate('/welcome');
  };

  return (
    <div className="flex h-full min-h-screen w-full bg-background text-foreground">
      {/* Slim Floating Left Navigation Rail — houses all 9 routes consistently */}
      <aside
        className={cn(
          'hidden md:flex shrink-0 flex-col border-r border-border/70 bg-card/90 backdrop-blur-sm transition-[width] duration-200',
          collapsed ? 'w-[76px]' : 'w-[228px]'
        )}
      >
        <div className="flex h-[68px] items-center justify-between px-4">
          <Link to="/" className="focus:outline-none">
            <PaktoLogo collapsed={collapsed} />
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isBackupActive =
              item.to === '/backups' &&
              (location.pathname.startsWith('/backups') || location.pathname.startsWith('/restore'));
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-full px-3 py-2.5 text-[13px] font-medium transition-all duration-150',
                    collapsed && 'justify-center px-0',
                    isActive || isBackupActive
                      ? 'bg-surface-ink text-surface-ink-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {/* Bottom Devices & Engine quick card */}
        <div className="p-3 pt-1 space-y-2 border-t border-border/60">
          <NavLink
            to="/devices"
            title={collapsed ? 'Connected Devices' : undefined}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors',
                collapsed && 'justify-center px-0',
                isActive ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )
            }
          >
            <Laptop className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">Connected Devices</span>}
          </NavLink>

          <button
            type="button"
            onClick={() => void refreshEngineStatus()}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-xl border border-border/80 bg-surface-subtle px-3 py-2 text-left transition-colors hover:bg-accent',
              collapsed && 'justify-center px-0'
            )}
            title={engineStatus.message || engineLabel}
          >
            <span className={cn('h-2 w-2 shrink-0 rounded-full', engineDotClass)} />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold leading-none text-foreground truncate">{engineLabel}</p>
                <p className="mt-1 text-[10px] leading-none text-muted-foreground truncate">
                  {engineStatus.mode === 'tauri-sidecar'
                        ? 'Tauri sidecar IPC v1'
                        : 'Click to reconnect'}
                </p>
              </div>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* ForSelle-inspired Floating Top Header */}
        <header className="sticky top-0 z-30 flex h-[68px] shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-background/85 px-4 lg:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 md:hidden">
            <Link to="/">
              <PaktoLogo />
            </Link>
          </div>

          {/* ForSelle Center Floating Pill Navigation */}
          <div className="hidden lg:flex items-center rounded-full border border-border/80 bg-card p-1 shadow-pill">
            {TOP_PILL_NAV.map((item) => {
              const isBackupActive =
                item.to === '/backups' &&
                (location.pathname.startsWith('/backups') || location.pathname.startsWith('/restore'));
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'rounded-full px-4 py-1.5 text-[13px] font-medium transition-all duration-150 whitespace-nowrap',
                      isActive || isBackupActive
                        ? 'bg-surface-ink text-surface-ink-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )
                  }
                >
                  {item.label}
                </NavLink>
              );
            })}
          </div>

          {/* Right Action Cluster */}
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-border/80 bg-card px-3 text-xs text-muted-foreground shadow-pill transition-colors hover:text-foreground hover:border-border"
              aria-label="Global search"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden sm:inline-flex rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                ⌘K
              </kbd>
            </button>

            <Button
              variant="outline"
              size="icon"
              className="rounded-full bg-card shadow-pill"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle theme"
              title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {/* Notifications Popover */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="relative rounded-full bg-card shadow-pill"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {latestEvents.length > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary" />
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-80 p-0 overflow-hidden">
                <div className="flex items-center justify-between border-b border-border px-4 py-3">
                  <span className="text-xs font-semibold">Engine Notifications</span>
                  {latestEvents.length > 0 && (
                    <button
                      type="button"
                      onClick={clearEvents}
                      className="text-[11px] text-primary hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-border/60">
                  {latestEvents.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                      No recent engine notifications yet.
                    </div>
                  ) : (
                    latestEvents.slice(0, 12).map((evt, idx) => (
                      <div key={`${evt.operation_id}-${idx}`} className="px-4 py-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant={evt.stage === 'completed' ? 'success' : evt.stage === 'cancelled' ? 'warning' : 'primary'}>
                            {evt.stage.replace(/_/g, ' ')}
                          </Badge>
                          <span className="text-[10px] text-muted-foreground">{formatRelativeTime(evt.timestamp)}</span>
                        </div>
                        <p className="text-foreground">{evt.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </PopoverContent>
            </Popover>

            {/* User Profile Pill */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-border/80 bg-card pl-1.5 pr-3 text-xs font-medium shadow-pill transition-colors hover:bg-accent"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-ink text-surface-ink-foreground text-[11px] font-semibold">
                    {user?.name ? user.name.slice(0, 1).toUpperCase() : <User className="h-3.5 w-3.5" />}
                  </span>
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {user?.name || (authMode === 'cloud' ? 'Account' : 'Local mode')}
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  {user?.email || 'Not signed in to cloud'}
                </DropdownMenuLabel>
                <div className="px-2.5 pb-1.5">
                  <Badge variant={authMode === 'cloud' ? 'success' : 'secondary'}>
                    {authMode === 'cloud' ? 'Cloud Sync Active' : 'Local Engine Only'}
                  </Badge>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate('/devices')}>
                  <Laptop className="h-3.5 w-3.5" />
                  Connected Devices
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate('/settings')}>
                  <Settings className="h-3.5 w-3.5" />
                  Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {authMode === 'cloud' ? (
                  <DropdownMenuItem onClick={() => void handleLogout()} className="text-destructive focus:text-destructive">
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => navigate('/login')}>
                    <User className="h-3.5 w-3.5" />
                    Sign in to Pakto Cloud
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 overflow-y-auto px-4 py-5 lg:px-6 lg:py-6">
          <div className="mx-auto w-full max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>

      <CommandSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}
