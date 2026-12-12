import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CalendarRange,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  Contact,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserPlus,
  Users,
  X,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth, HR_ROLES, MANAGER_ROLES } from '../lib/auth';
import { api } from '../lib/api';
import type { Notification, Role } from '../lib/types';
import { Avatar, Badge, cx } from './ui';
import { ROLE_LABELS, timeAgo } from '../lib/format';

type NavItem = { to: string; label: string; icon: React.ComponentType<{ className?: string }>; end?: boolean; roles?: Role[] };
type NavGroup = { label: string; items: NavItem[]; roles?: Role[] };

const NAV: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/attendance', label: 'My attendance', icon: Clock },
      { to: '/leave', label: 'My leave', icon: CalendarDays, end: true },
      { to: '/announcements', label: 'Announcements', icon: Megaphone },
      { to: '/employees', label: 'Directory', icon: Contact, end: true },
      { to: '/holidays', label: 'Holidays', icon: Sun },
    ],
  },
  {
    label: 'Team',
    roles: MANAGER_ROLES,
    items: [
      { to: '/team/attendance', label: 'Team attendance', icon: Users },
      { to: '/approvals', label: 'Approvals', icon: CheckCircle2 },
      { to: '/schedule', label: 'Shifts & roster', icon: CalendarRange },
    ],
  },
  {
    label: 'People operations',
    roles: HR_ROLES,
    items: [
      { to: '/employees/new', label: 'Onboard employee', icon: UserPlus },
      { to: '/departments', label: 'Departments', icon: Building2 },
      { to: '/leave/types', label: 'Leave policies', icon: SlidersHorizontal },
    ],
  },
  {
    label: 'Insights',
    roles: MANAGER_ROLES,
    items: [{ to: '/reports', label: 'Reports & analytics', icon: BarChart3 }],
  },
  {
    label: 'Administration',
    roles: ['super_admin'],
    items: [
      { to: '/settings', label: 'Company settings', icon: Settings },
      { to: '/users', label: 'Users & access', icon: ShieldCheck },
      { to: '/audit', label: 'Audit log', icon: ScrollText },
    ],
  },
];

function BrandMark({ className }: { className?: string }) {
  return (
    <div
      className={cx(
        'flex items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 via-brand-500 to-brand-700 font-display text-white shadow-lg shadow-brand-900/30',
        className
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
        <path d="M6 4v16M18 4l-8 8 8 8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return null;
  return (
    <div className="flex h-full flex-col bg-ink-900 text-white">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-white/[0.06] px-5">
        <BrandMark className="h-9 w-9" />
        <div className="min-w-0">
          <p className="font-display text-[15px] font-semibold leading-tight tracking-tight text-white">Karya</p>
          <p className="truncate text-[10.5px] font-medium uppercase tracking-[0.12em] text-slate-400">People & attendance</p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV.filter((g) => !g.roles || g.roles.includes(user.role)).map((group) => (
          <div key={group.label}>
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{group.label}</p>
            <div className="space-y-0.5">
              {group.items
                .filter((item) => !item.roles || item.roles.includes(user.role))
                .map((item) => {
                  const active = item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={onNavigate}
                      className={cx('nav-item', active && 'nav-item-active')}
                    >
                      <item.icon className={cx('h-[18px] w-[18px]', active ? 'text-brand-300' : 'text-slate-400')} />
                      <span className="flex-1">{item.label}</span>
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />}
                    </NavLink>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-white/[0.06] p-3">
        <Link
          to="/profile"
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-xl p-2 transition hover:bg-white/[0.06]"
        >
          <Avatar name={user.name} color={user.avatarColor} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-white">{user.name}</p>
            <p className="truncate text-[11px] text-slate-400">{ROLE_LABELS[user.role]}</p>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-500" />
        </Link>
        <p className="mt-2 px-2 text-[10px] text-slate-600">Karya HRMS · v1.0</p>
      </div>
    </div>
  );
}

function GlobalSearch() {
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const { data, isFetching } = useQuery({
    queryKey: ['global-search', term],
    queryFn: () => api.get<{ data: Array<{ id: number; fullName: string; empCode: string; departmentName?: string; designationTitle?: string; avatarColor: string }> }>('/employees', { search: term, pageSize: 6 }),
    enabled: term.trim().length >= 2,
    staleTime: 30_000,
  });

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  return (
    <div className="relative hidden w-full max-w-sm md:block" ref={ref}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        value={term}
        onChange={(e) => {
          setTerm(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search people, departments…"
        className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-9 pr-3 text-[13px] text-slate-700 placeholder:text-slate-400 transition focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-500/10"
      />
      {open && term.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-11 z-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-pop animate-slide-up">
          {isFetching && <p className="px-4 py-3 text-[12.5px] text-slate-500">Searching…</p>}
          {!isFetching && (data?.data?.length ?? 0) === 0 && (
            <p className="px-4 py-3 text-[12.5px] text-slate-500">No people found for “{term}”.</p>
          )}
          {data?.data?.map((e) => (
            <button
              key={e.id}
              onClick={() => {
                navigate(`/employees/${e.id}`);
                setOpen(false);
                setTerm('');
              }}
              className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-slate-50"
            >
              <Avatar name={e.fullName} color={e.avatarColor} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-slate-800">{e.fullName}</p>
                <p className="truncate text-[11px] text-slate-500">
                  {e.empCode} · {e.designationTitle ?? '—'}
                </p>
              </div>
            </button>
          ))}
          <button
            onClick={() => {
              navigate(`/employees?search=${encodeURIComponent(term)}`);
              setOpen(false);
            }}
            className="w-full border-t border-slate-100 bg-slate-50/60 px-3 py-2 text-left text-[12px] font-medium text-brand-700 hover:bg-slate-100"
          >
            View all results in directory
          </button>
        </div>
      )}
    </div>
  );
}

function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<{ data: Notification[]; unread: number }>('/notifications?limit=30'),
    refetchInterval: 60_000,
  });

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const unread = data?.unread ?? 0;
  const markAll = async () => {
    await api.post('/notifications/read-all');
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['me'] });
    toast.success('All notifications marked as read');
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
        aria-label="Notifications"
      >
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-[340px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-pop animate-slide-up sm:w-[380px]">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <p className="text-[13.5px] font-semibold text-slate-900">Notifications</p>
              {unread > 0 && <Badge tone="red" size="sm">{unread} new</Badge>}
            </div>
            {unread > 0 && (
              <button onClick={markAll} className="flex items-center gap-1 text-[11.5px] font-medium text-brand-600 hover:text-brand-700">
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[380px] overflow-y-auto">
            {(data?.data?.length ?? 0) === 0 && (
              <p className="px-4 py-10 text-center text-[13px] text-slate-500">You're all caught up.</p>
            )}
            {data?.data?.map((n) => (
              <button
                key={n.id}
                onClick={async () => {
                  if (!n.readAt) {
                    await api.post(`/notifications/${n.id}/read`);
                    queryClient.invalidateQueries({ queryKey: ['notifications'] });
                    queryClient.invalidateQueries({ queryKey: ['me'] });
                  }
                  setOpen(false);
                  if (n.link) navigate(n.link);
                }}
                className={cx(
                  'flex w-full items-start gap-3 border-b border-slate-50 px-4 py-3 text-left transition hover:bg-slate-50',
                  !n.readAt && 'bg-brand-50/40'
                )}
              >
                <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-slate-200' : 'bg-brand-500')} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold text-slate-800">{n.title}</span>
                  {n.body && <span className="mt-0.5 block line-clamp-2 text-[12px] leading-5 text-slate-500">{n.body}</span>}
                  <span className="mt-1 block text-[10.5px] font-medium uppercase tracking-wide text-slate-400">{timeAgo(n.createdAt)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);
  if (!user) return null;
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((v) => !v)} className="flex items-center gap-2 rounded-xl p-1 transition hover:bg-slate-100" aria-label="Account menu">
        <Avatar name={user.name} color={user.avatarColor} size="sm" />
        <span className="hidden text-left lg:block">
          <span className="block max-w-[140px] truncate text-[12.5px] font-semibold leading-tight text-slate-800">{user.name}</span>
          <span className="block text-[10.5px] text-slate-500">{ROLE_LABELS[user.role]}</span>
        </span>
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-pop animate-slide-up">
          <div className="px-3 py-2">
            <p className="truncate text-[13px] font-semibold text-slate-800">{user.name}</p>
            <p className="truncate text-[11.5px] text-slate-500">{user.email}</p>
          </div>
          <div className="my-1 h-px bg-slate-100" />
          <button onClick={() => { setOpen(false); navigate('/profile'); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-700 hover:bg-slate-50">
            <Contact className="h-4 w-4 text-slate-400" /> My profile
          </button>
          <button onClick={() => { setOpen(false); navigate('/attendance'); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-700 hover:bg-slate-50">
            <Clock className="h-4 w-4 text-slate-400" /> My attendance
          </button>
          {user.permissions.manageSettings && (
            <button onClick={() => { setOpen(false); navigate('/settings'); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-700 hover:bg-slate-50">
              <Settings className="h-4 w-4 text-slate-400" /> Company settings
            </button>
          )}
          <div className="my-1 h-px bg-slate-100" />
          <button
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate('/login');
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-rose-600 hover:bg-rose-50"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function usePageTitle() {
  const location = useLocation();
  return useMemo(() => {
    for (const group of NAV) {
      for (const item of group.items) {
        if (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to) && item.to !== '/') {
          return item.label;
        }
      }
    }
    if (location.pathname.startsWith('/employees/') && location.pathname !== '/employees/new') return 'Employee profile';
    if (location.pathname.startsWith('/approvals')) return 'Approvals';
    return 'Karya';
  }, [location.pathname]);
}

export default function AppShell() {
  const { me, user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const title = usePageTitle();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen bg-canvas">
      <aside className="sticky top-0 hidden h-screen w-[258px] shrink-0 lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[280px] shadow-pop animate-slide-in">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute -right-11 top-3 flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white backdrop-blur"
              aria-label="Close menu"
            >
              <X className="h-4.5 w-4.5" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <button
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="hidden sm:block">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Vertexa Technologies</p>
            <p className="font-display text-[14px] font-semibold text-slate-900">{title}</p>
          </div>
          <div className="ml-auto flex flex-1 items-center justify-end gap-2 sm:gap-3">
            <GlobalSearch />
            <NotificationsBell />
            <div className="h-6 w-px bg-slate-200" />
            <ProfileMenu />
          </div>
        </header>

        {me?.user && (me.user as unknown as { mustChangePassword?: boolean }).mustChangePassword && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-[12.5px] text-amber-900 sm:px-6 lg:px-8">
            You're using a temporary password. <Link to="/profile" className="font-semibold underline">Set a new password</Link> to secure your account.
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
        <footer className="mx-auto w-full max-w-[1440px] px-4 pb-6 text-[11px] text-slate-400 sm:px-6 lg:px-8">
          Karya HRMS · Data as of {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} · All timestamps in IST
        </footer>
      </div>
    </div>
  );
}
