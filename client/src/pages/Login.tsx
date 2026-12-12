import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles, Users, Clock3, CalendarCheck2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../lib/auth';
import { api, ApiError } from '../lib/api';
import { Button, Input, Field, Spinner } from '../components/ui';
import { ROLE_LABELS } from '../lib/format';

type DemoAccount = { email: string; role: string; name: string; department: string };

export default function Login() {
  const { user, login, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const { data: config } = useQuery({
    queryKey: ['public-config'],
    queryFn: () => api.get<{ companyName: string; tagline: string | null; logoMark: string }>('/public/config'),
    staleTime: 5 * 60_000,
  });
  const { data: demo } = useQuery({
    queryKey: ['demo-accounts'],
    queryFn: () => api.get<{ demoPassword: string; accounts: DemoAccount[] }>('/auth/demo-accounts'),
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (user && !loading) {
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== '/login' ? from : '/', { replace: true });
    }
  }, [user, loading, navigate, location.state]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }
  if (user) return <Navigate to="/" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    if (!email.trim()) return setFieldErrors({ email: 'Enter your work email' });
    if (!password) return setFieldErrors({ password: 'Enter your password' });
    setBusy(true);
    try {
      await login(email.trim(), password);
      toast.success('Welcome back');
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== '/login' ? from : '/', { replace: true });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Sign in failed. Please try again.';
      setError(message);
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors);
    } finally {
      setBusy(false);
    }
  };

  const useDemo = async (account: DemoAccount) => {
    setEmail(account.email);
    setPassword(demo?.demoPassword ?? 'Karya@2026');
    setError('');
    setFieldErrors({});
  };

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Brand panel */}
      <div className="relative hidden w-[52%] flex-col justify-between overflow-hidden bg-ink-900 p-10 text-white lg:flex xl:p-14">
        <div
          className="pointer-events-none absolute inset-0 opacity-90"
          style={{
            background:
              'radial-gradient(900px 520px at 15% 8%, rgba(79,70,229,0.55), transparent 60%), radial-gradient(700px 500px at 95% 90%, rgba(13,148,136,0.35), transparent 65%), radial-gradient(600px 400px at 70% 20%, rgba(245,158,11,0.10), transparent 60%)',
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.5) 1px, transparent 1px)',
            backgroundSize: '52px 52px',
            maskImage: 'radial-gradient(ellipse at 30% 20%, black 20%, transparent 70%)',
          }}
        />

        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15 backdrop-blur">
            <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
              <path d="M6 4v16M18 4l-8 8 8 8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <p className="font-display text-[17px] font-semibold tracking-tight">Karya</p>
            <p className="text-[10.5px] font-medium uppercase tracking-[0.16em] text-white/50">People & attendance</p>
          </div>
        </div>

        <div className="relative max-w-lg">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/[0.07] px-3 py-1 text-[11px] font-medium text-white/70 ring-1 ring-white/10">
            <Sparkles className="h-3 w-3 text-amber-300" /> Built for growing Indian teams
          </p>
          <h1 className="font-display text-[40px] font-semibold leading-[1.08] tracking-tight text-white xl:text-[46px]">
            Every workday,
            <br />
            in perfect order.
          </h1>
          <p className="mt-4 max-w-md text-[14.5px] leading-7 text-white/60">
            Attendance, leave, shifts and people operations for {config?.companyName ?? 'your company'} — in one calm, reliable
            workspace your team will actually enjoy using.
          </p>

          <div className="mt-9 grid grid-cols-3 gap-3">
            {[
              { icon: Users, label: '120+ colleagues', sub: 'One directory' },
              { icon: Clock3, label: 'Live attendance', sub: 'Clock in, anywhere' },
              { icon: CalendarCheck2, label: 'Leave workflows', sub: 'Two-level approval' },
            ].map((f) => (
              <div key={f.label} className="rounded-xl bg-white/[0.05] p-3 ring-1 ring-white/10 backdrop-blur">
                <f.icon className="h-4 w-4 text-brand-300" />
                <p className="mt-2 text-[12px] font-semibold text-white/90">{f.label}</p>
                <p className="text-[10.5px] text-white/45">{f.sub}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <p className="text-[11.5px] leading-5 text-white/55">
            Role-based access, encrypted credentials and a complete audit trail on every sensitive action.
          </p>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex flex-1 flex-col justify-center px-5 py-10 sm:px-10 lg:px-14 xl:px-20">
        <div className="mx-auto w-full max-w-[420px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink-900 text-white">
              <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
                <path d="M6 4v16M18 4l-8 8 8 8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <p className="font-display text-[17px] font-semibold text-slate-900">Karya</p>
              <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400">People & attendance</p>
            </div>
          </div>

          <h2 className="font-display text-[27px] font-semibold tracking-tight text-slate-900">Sign in to your workspace</h2>
          <p className="mt-1.5 text-[13.5px] text-slate-500">
            Use your work email. Need access? Ask your HR administrator.
          </p>

          {error && (
            <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            <Field label="Work email" error={fieldErrors.email} htmlFor="email">
              <Input
                id="email"
                type="email"
                autoComplete="username"
                placeholder="you@vertexa.in"
                icon={<Mail className="h-4 w-4" />}
                value={email}
                error={!!fieldErrors.email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Password" error={fieldErrors.password} htmlFor="password">
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className={`field pl-10 pr-10 ${fieldErrors.password ? 'field-error' : ''}`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>
            <Button type="submit" size="lg" full loading={busy}>
              Sign in <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          {demo?.accounts?.length ? (
            <div className="mt-8">
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">Explore with a demo role</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>
              <div className="mt-4 space-y-2">
                {demo.accounts.map((a) => (
                  <button
                    key={a.email}
                    type="button"
                    onClick={() => useDemo(a)}
                    className="group flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50/40 hover:shadow-sm"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-900 text-[11px] font-semibold text-white">
                      {a.name
                        .split(' ')
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join('')}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-semibold text-slate-800">{a.name}</span>
                      <span className="block truncate text-[11px] text-slate-500">
                        {ROLE_LABELS[a.role]} · {a.department}
                      </span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500" />
                  </button>
                ))}
              </div>
              <p className="mt-3 text-center text-[11px] text-slate-400">
                Click a role to autofill credentials. Demo password: <span className="font-medium text-slate-500">{demo.demoPassword}</span>
              </p>
            </div>
          ) : null}

          <p className="mt-8 text-center text-[11px] leading-5 text-slate-400">
            By signing in you agree to Vertexa's acceptable use and data protection policies.
          </p>
        </div>
      </div>
    </div>
  );
}
