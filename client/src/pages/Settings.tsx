import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Clock, RotateCcw, Save, Settings2, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import {
  Alert,
  Button,
  ConfirmDialog,
  Field,
  Input,
  PageHeader,
  SectionCard,
  Select,
  Skeleton,
  Textarea,
  Toggle,
} from '../components/ui';

type SettingsData = {
  company: Record<string, string>;
  attendance: Record<string, unknown>;
  leave: Record<string, unknown>;
  general: Record<string, unknown>;
};

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['settings'], queryFn: () => api.get<SettingsData>('/settings') });
  const [company, setCompany] = useState<Record<string, string>>({});
  const [attendance, setAttendance] = useState<Record<string, unknown>>({});
  const [leave, setLeave] = useState<Record<string, unknown>>({});
  const [general, setGeneral] = useState<Record<string, unknown>>({});
  const [resetOpen, setResetOpen] = useState(false);

  useEffect(() => {
    if (data) {
      setCompany(data.company);
      setAttendance(data.attendance);
      setLeave(data.leave);
      setGeneral(data.general);
    }
  }, [data]);

  const save = useMutation({
    mutationFn: (payload: Partial<SettingsData>) => api.patch('/settings', payload),
    onSuccess: () => {
      toast.success('Settings saved');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['public-config'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not save settings'),
  });

  const reset = useMutation({
    mutationFn: () => api.post('/settings/reset'),
    onSuccess: () => {
      toast.success('Settings reset to defaults');
      setResetOpen(false);
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not reset settings'),
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company settings"
        description="Branding, attendance rules and leave policy for your workspace. Only Super Administrators can change these."
        actions={<Button variant="secondary" onClick={() => setResetOpen(true)}><RotateCcw className="h-4 w-4" /> Reset defaults</Button>}
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <SectionCard
            title="Company profile"
            description="Shown across the app and on the sign-in screen."
            icon={<Building2 className="h-4 w-4" />}
            action={<Button size="sm" onClick={() => save.mutate({ company })} loading={save.isPending}><Save className="h-3.5 w-3.5" /> Save</Button>}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Company name"><Input value={company.name ?? ''} onChange={(e) => setCompany({ ...company, name: e.target.value })} /></Field>
              <Field label="Legal name"><Input value={company.legalName ?? ''} onChange={(e) => setCompany({ ...company, legalName: e.target.value })} /></Field>
              <Field label="Tagline" className="sm:col-span-2"><Input value={company.tagline ?? ''} onChange={(e) => setCompany({ ...company, tagline: e.target.value })} /></Field>
              <Field label="HR email"><Input type="email" value={company.email ?? ''} onChange={(e) => setCompany({ ...company, email: e.target.value })} /></Field>
              <Field label="Phone"><Input value={company.phone ?? ''} onChange={(e) => setCompany({ ...company, phone: e.target.value })} /></Field>
              <Field label="Address" className="sm:col-span-2"><Input value={company.addressLine1 ?? ''} onChange={(e) => setCompany({ ...company, addressLine1: e.target.value })} /></Field>
              <Field label="City"><Input value={company.city ?? ''} onChange={(e) => setCompany({ ...company, city: e.target.value })} /></Field>
              <Field label="State"><Input value={company.state ?? ''} onChange={(e) => setCompany({ ...company, state: e.target.value })} /></Field>
              <Field label="PIN code"><Input value={company.pincode ?? ''} onChange={(e) => setCompany({ ...company, pincode: e.target.value })} /></Field>
              <Field label="GSTIN"><Input value={company.gstin ?? ''} onChange={(e) => setCompany({ ...company, gstin: e.target.value })} /></Field>
              <Field label="CIN"><Input value={company.cin ?? ''} onChange={(e) => setCompany({ ...company, cin: e.target.value })} /></Field>
              <Field label="Website"><Input value={company.website ?? ''} onChange={(e) => setCompany({ ...company, website: e.target.value })} /></Field>
              <Field label="Currency">
                <Select value={company.currency ?? 'INR'} onChange={(e) => setCompany({ ...company, currency: e.target.value })}>
                  <option value="INR">INR — Indian Rupee</option>
                </Select>
              </Field>
              <Field label="Timezone">
                <Select value={company.timezone ?? 'Asia/Kolkata'} onChange={(e) => setCompany({ ...company, timezone: e.target.value })}>
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                </Select>
              </Field>
              <Field label="Logo mark" hint="2–3 characters shown on the brand preview."><Input value={company.logoMark ?? 'VX'} onChange={(e) => setCompany({ ...company, logoMark: e.target.value })} /></Field>
            </div>
          </SectionCard>

          <SectionCard
            title="Attendance rules"
            description="Applied to clock-ins, corrections and daily reconciliation."
            icon={<Clock className="h-4 w-4" />}
            action={<Button size="sm" onClick={() => save.mutate({ attendance })} loading={save.isPending}><Save className="h-3.5 w-3.5" /> Save</Button>}
          >
            <div className="space-y-4">
              <Toggle checked={!!attendance.autoAbsent} onChange={(v) => setAttendance({ ...attendance, autoAbsent: v })} label="Auto-mark absences" description="Employees with no punch on a working day are marked absent at end of day." />
              <Toggle checked={!!attendance.allowSelfCorrection} onChange={(v) => setAttendance({ ...attendance, allowSelfCorrection: v })} label="Allow self-service corrections" description="Employees can request attendance corrections from their portal." />
              <Toggle checked={!!attendance.overtimeEnabled} onChange={(v) => setAttendance({ ...attendance, overtimeEnabled: v })} label="Track overtime" description="Hours beyond the shift duration (plus threshold) are recorded as overtime." />
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Correction window (days)"><Input type="number" value={String(attendance.correctionWindowDays ?? 7)} onChange={(e) => setAttendance({ ...attendance, correctionWindowDays: Number(e.target.value) })} /></Field>
                <Field label="Overtime threshold (mins)"><Input type="number" value={String(attendance.overtimeAfterMinutes ?? 30)} onChange={(e) => setAttendance({ ...attendance, overtimeAfterMinutes: Number(e.target.value) })} /></Field>
                <Field label="Half-day fraction"><Input type="number" step="0.1" value={String(attendance.halfDayFraction ?? 0.5)} onChange={(e) => setAttendance({ ...attendance, halfDayFraction: Number(e.target.value) })} /></Field>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Leave policy"
            description="Approval workflow and request limits."
            icon={<SlidersHorizontal className="h-4 w-4" />}
            action={<Button size="sm" onClick={() => save.mutate({ leave })} loading={save.isPending}><Save className="h-3.5 w-3.5" /> Save</Button>}
          >
            <div className="space-y-4">
              <Field label="Approval levels" hint="Two-level approval routes requests to the reporting manager, then HR.">
                <Select value={String(leave.approvalLevels ?? 2)} onChange={(e) => setLeave({ ...leave, approvalLevels: Number(e.target.value) })}>
                  <option value="1">Single level — manager or HR</option>
                  <option value="2">Two levels — manager then HR</option>
                </Select>
              </Field>
              <Toggle checked={!!leave.allowHalfDay} onChange={(v) => setLeave({ ...leave, allowHalfDay: v })} label="Allow half-day leave" description="Employees can apply for a morning or afternoon only." />
              <Toggle checked={!!leave.allowNegativeBalance} onChange={(v) => setLeave({ ...leave, allowNegativeBalance: v })} label="Allow negative balance" description="Permit requests beyond available balance (HR discretion)." />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Max backdated days"><Input type="number" value={String(leave.maxBackdatedDays ?? 3)} onChange={(e) => setLeave({ ...leave, maxBackdatedDays: Number(e.target.value) })} /></Field>
                <Field label="Max consecutive days"><Input type="number" value={String(leave.maxConsecutiveDays ?? 20)} onChange={(e) => setLeave({ ...leave, maxConsecutiveDays: Number(e.target.value) })} /></Field>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="General preferences"
            description="Calendar and year-end behaviour."
            icon={<Settings2 className="h-4 w-4" />}
            action={<Button size="sm" onClick={() => save.mutate({ general })} loading={save.isPending}><Save className="h-3.5 w-3.5" /> Save</Button>}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Week starts on">
                <Select value={String(general.weekStartsOn ?? 1)} onChange={(e) => setGeneral({ ...general, weekStartsOn: Number(e.target.value) })}>
                  {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => <option key={d} value={i}>{d}</option>)}
                </Select>
              </Field>
              <Field label="Fiscal year starts (month)">
                <Select value={String(general.fiscalYearStartMonth ?? 4)} onChange={(e) => setGeneral({ ...general, fiscalYearStartMonth: Number(e.target.value) })}>
                  {Array.from({ length: 12 }).map((_, i) => (
                    <option key={i} value={i + 1}>{new Date(2024, i, 1).toLocaleString('en-IN', { month: 'long' })}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Probation (months)"><Input type="number" value={String(general.probationMonths ?? 6)} onChange={(e) => setGeneral({ ...general, probationMonths: Number(e.target.value) })} /></Field>
              <Field label="Leave refresh month">
                <Select value={String(general.annualLeaveRefreshMonth ?? 1)} onChange={(e) => setGeneral({ ...general, annualLeaveRefreshMonth: Number(e.target.value) })}>
                  {Array.from({ length: 12 }).map((_, i) => (
                    <option key={i} value={i + 1}>{new Date(2024, i, 1).toLocaleString('en-IN', { month: 'long' })}</option>
                  ))}
                </Select>
              </Field>
            </div>
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title="Brand preview">
            <div className="rounded-xl bg-ink-900 p-4 text-white">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-700 font-display text-sm font-bold">{company.logoMark ?? 'VX'}</div>
                <div>
                  <p className="font-display text-[14px] font-semibold">{company.name ?? 'Company'}</p>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-white/40">People & attendance</p>
                </div>
              </div>
              <p className="mt-3 text-[11.5px] leading-5 text-white/50">{company.tagline ?? 'Your people operations, in one place.'}</p>
            </div>
            <div className="mt-3 space-y-2 text-[12px] text-slate-600">
              <p>{company.addressLine1}</p>
              <p>{[company.city, company.state, company.pincode].filter(Boolean).join(', ')}</p>
              <p>{company.email} · {company.phone}</p>
              {company.gstin && <p className="text-[11px] text-slate-400">GSTIN {company.gstin}</p>}
            </div>
          </SectionCard>

          <SectionCard title="Security & compliance">
            <div className="space-y-3 text-[12px] leading-5 text-slate-600">
              <p>Passwords are hashed with bcrypt. Sessions use signed, HTTP-only cookies valid for 7 days.</p>
              <p>Every sensitive action is recorded in the audit log with actor, IP address and timestamp.</p>
              <p>Role-based access is enforced on the server for every endpoint.</p>
            </div>
          </SectionCard>

          <Alert tone="warning" title="Demo workspace">
            This is a seeded demo environment. Demo accounts share the password <span className="font-semibold">Karya@2026</span>. Do not use these credentials in production.
          </Alert>
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={() => reset.mutate()}
        loading={reset.isPending}
        title="Reset all settings?"
        message="Company branding, attendance rules and leave policy will be restored to defaults. Employee data is not affected."
        confirmLabel="Reset settings"
      />
    </div>
  );
}
