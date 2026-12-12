import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Plus,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import type { Holiday, LeaveBalance, LeaveRequest, LeaveType } from '../lib/types';
import { useAuth } from '../lib/auth';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  EmptyState,
  Field,
  Input,
  LeaveStatusBadge,
  Modal,
  PageHeader,
  SectionCard,
  Select,
  Skeleton,
  Tabs,
  Textarea,
  Toggle,
  cx,
} from '../components/ui';
import {
  formatDate,
  formatDateTime,
  monthLabel,
  parseWeeklyOffs,
  timeAgo,
  todayISO,
  toTitle,
  WEEKDAYS,
} from '../lib/format';

export default function Leave() {
  const { user, me } = useAuth();
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'requests' | 'calendar'>('requests');
  const [statusFilter, setStatusFilter] = useState('all');
  const [applyOpen, setApplyOpen] = useState(params.get('apply') === '1');
  const [detailId, setDetailId] = useState<number | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(todayISO().slice(0, 7));
  const [form, setForm] = useState({
    leaveTypeId: '',
    fromDate: todayISO(),
    toDate: todayISO(),
    isHalfDay: false,
    halfDaySession: 'first_half',
    reason: '',
    contactNumber: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const year = Number(todayISO().slice(0, 4));
  const { data: balances } = useQuery({
    queryKey: ['leave-balances', year],
    queryFn: () => api.get<{ balances: LeaveBalance[] }>('/leave/balances', { year }),
  });
  const { data: types } = useQuery({ queryKey: ['leave-types'], queryFn: () => api.get<LeaveType[]>('/leave/types') });
  const { data: holidays } = useQuery({ queryKey: ['holidays', year], queryFn: () => api.get<Holiday[]>('/holidays', { year }) });
  const { data: requests, isLoading } = useQuery({
    queryKey: ['leave-requests', 'me', statusFilter],
    queryFn: () => api.get<LeaveRequest[]>('/leave/requests', { scope: 'me', status: statusFilter }),
  });
  const { data: detail } = useQuery({
    queryKey: ['leave-detail', detailId],
    queryFn: () => api.get<LeaveRequest>(`/leave/requests/${detailId}`),
    enabled: !!detailId,
  });
  const { data: calendar } = useQuery({
    queryKey: ['leave-calendar', calendarMonth],
    queryFn: () => api.get<{ month: string; holidays: Holiday[]; leaves: any[] }>('/leave/calendar', { month: calendarMonth }),
    enabled: tab === 'calendar',
  });

  useEffect(() => {
    if (params.get('apply') === '1') {
      setApplyOpen(true);
      params.delete('apply');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const selectedType = types?.find((t) => String(t.id) === form.leaveTypeId);
  const balance = balances?.balances?.find((b) => String(b.leaveTypeId) === form.leaveTypeId);

  const workingDays = useMemo(() => {
    if (!form.fromDate || !form.toDate || form.toDate < form.fromDate) return 0;
    const offs = parseWeeklyOffs(me?.employee?.weeklyOffs ?? '[0,6]');
    const holidaySet = new Set((holidays ?? []).map((h) => h.date));
    let days = 0;
    const start = new Date(`${form.fromDate}T00:00:00`);
    const end = new Date(`${form.toDate}T00:00:00`);
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (holidaySet.has(iso)) continue;
      if (offs.includes(d.getDay())) continue;
      days += 1;
    }
    if (form.isHalfDay) return days > 0 ? 0.5 : 0;
    return days;
  }, [form.fromDate, form.toDate, form.isHalfDay, holidays, me?.employee?.weeklyOffs]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['leave-requests'] });
    queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['leave-calendar'] });
  };

  const apply = useMutation({
    mutationFn: () =>
      api.post('/leave/requests', {
        leaveTypeId: Number(form.leaveTypeId),
        fromDate: form.fromDate,
        toDate: form.isHalfDay ? form.fromDate : form.toDate,
        isHalfDay: form.isHalfDay,
        halfDaySession: form.isHalfDay ? form.halfDaySession : undefined,
        reason: form.reason,
        contactNumber: form.contactNumber || undefined,
      }),
    onSuccess: () => {
      toast.success('Leave request submitted for approval');
      setApplyOpen(false);
      setErrors({});
      setForm({ ...form, reason: '', contactNumber: '' });
      invalidate();
    },
    onError: (e) => {
      if (e instanceof ApiError) {
        setErrors(e.fieldErrors);
        toast.error(e.message);
      }
    },
  });

  const cancel = useMutation({
    mutationFn: (id: number) => api.post(`/leave/requests/${id}/cancel`),
    onSuccess: () => {
      toast.success('Leave request cancelled');
      setDetailId(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not cancel'),
  });

  const submit = () => {
    const e: Record<string, string> = {};
    if (!form.leaveTypeId) e.leaveTypeId = 'Select a leave type';
    if (!form.fromDate) e.fromDate = 'Select a start date';
    if (!form.toDate) e.toDate = 'Select an end date';
    if (!form.isHalfDay && form.toDate < form.fromDate) e.toDate = 'End date cannot be before the start date';
    if (form.reason.trim().length < 5) e.reason = 'Give a brief reason';
    if (workingDays === 0) e.fromDate = 'The selected dates are holidays or weekly offs';
    setErrors(e);
    if (Object.keys(e).length) return;
    apply.mutate();
  };

  const openApply = () => {
    setErrors({});
    setForm({
      leaveTypeId: types?.[0] ? String(types[0].id) : '',
      fromDate: todayISO(),
      toDate: todayISO(),
      isHalfDay: false,
      halfDaySession: 'first_half',
      reason: '',
      contactNumber: '',
    });
    setApplyOpen(true);
  };

  const shiftMonth = (delta: number) => {
    const [y, m] = calendarMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setCalendarMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const calendarCells = useMemo(() => {
    if (!calendar) return [];
    const [y, m] = calendarMonth.split('-').map(Number);
    const firstDow = new Date(y, m - 1, 1).getDay();
    const total = new Date(y, m, 0).getDate();
    const cells: Array<{ iso: string; day: number; leaves: any[]; holiday?: Holiday } | null> = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= total; d++) {
      const iso = `${calendarMonth}-${String(d).padStart(2, '0')}`;
      cells.push({
        iso,
        day: d,
        leaves: (calendar.leaves ?? []).filter((l) => iso >= l.fromDate && iso <= l.toDate),
        holiday: (calendar.holidays ?? []).find((h) => h.date === iso),
      });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [calendar, calendarMonth]);

  const canSeeCalendar = user && ['super_admin', 'hr_manager', 'department_manager'].includes(user.role);

  return (
    <div className="space-y-6">
      <PageHeader
        title="My leave"
        description="Apply for time off, track balances and follow your approval workflow."
        actions={<Button onClick={openApply}><CalendarPlus className="h-4 w-4" /> Apply for leave</Button>}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {(balances?.balances ?? []).slice(0, 4).map((b) => (
          <div key={b.id} className="card p-4">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-medium text-slate-500">{b.name}</p>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} />
            </div>
            <p className="stat-number mt-2">{b.isUnlimited ? '∞' : b.available}</p>
            <p className="mt-1 text-[11.5px] text-slate-500">
              {b.isUnlimited ? 'Unpaid / no cap' : `${b.used} used · ${b.pending} pending of ${b.allocated}`}
            </p>
          </div>
        ))}
        {(balances?.balances ?? []).length === 0 && (
          <Skeleton className="col-span-2 h-24 lg:col-span-4" />
        )}
      </div>

      <div className="card overflow-hidden">
        <Tabs
          className="px-2"
          value={tab}
          onChange={(k) => setTab(k as 'requests' | 'calendar')}
          items={[
            { key: 'requests', label: 'My requests', count: requests?.filter((r) => r.status === 'pending').length },
            ...(canSeeCalendar ? [{ key: 'calendar', label: 'Team calendar' }] : []),
          ]}
        />

        {tab === 'requests' ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
              {['all', 'pending', 'approved', 'rejected', 'cancelled'].map((s) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={cx(
                    'rounded-full px-3 py-1 text-[12px] font-medium transition',
                    statusFilter === s ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  )}
                >
                  {toTitle(s)}
                </button>
              ))}
            </div>
            {isLoading ? (
              <div className="space-y-3 p-4">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}
              </div>
            ) : (requests ?? []).length === 0 ? (
              <EmptyState
                icon={<CalendarDays className="h-5 w-5" />}
                title="No leave requests"
                description="When you apply for time off, it will show up here with its approval status."
                action={<Button size="sm" onClick={openApply}><Plus className="h-4 w-4" /> Apply for leave</Button>}
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {(requests ?? []).map((r) => (
                  <div key={r.id} className="flex flex-col gap-3 px-4 py-4 transition hover:bg-slate-50/60 sm:flex-row sm:items-center sm:px-5">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${r.leaveColor}14` }}>
                        <CalendarDays className="h-4 w-4" style={{ color: r.leaveColor }} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[13.5px] font-semibold text-slate-800">{r.leaveType}</p>
                          <LeaveStatusBadge status={r.status} />
                          {r.isHalfDay ? <Badge tone="slate" size="sm">Half day</Badge> : null}
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-slate-600">
                          {formatDate(r.fromDate, 'dd MMM')} – {formatDate(r.toDate, 'dd MMM yyyy')} · <span className="font-semibold">{r.days} day{r.days === 1 ? '' : 's'}</span>
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-[12px] text-slate-500">{r.reason}</p>
                        <p className="mt-1 text-[10.5px] text-slate-400">
                          Applied {timeAgo(r.appliedAt)}
                          {r.status === 'pending' ? ` · awaiting ${r.pendingApproverRole ?? 'approval'} (step ${r.currentStep}/${r.totalSteps})` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 pl-13 sm:pl-0">
                      <Button size="sm" variant="ghost" onClick={() => setDetailId(r.id)}>View</Button>
                      {['pending', 'approved'].includes(r.status) && r.fromDate > todayISO() && (
                        <Button size="sm" variant="secondary" onClick={() => cancel.mutate(r.id)} loading={cancel.isPending}>
                          <X className="h-3.5 w-3.5" /> Cancel
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-display text-[15px] font-semibold text-slate-900">{monthLabel(calendarMonth)}</h3>
                <p className="text-[12px] text-slate-500">Approved and pending leave across the team</p>
              </div>
              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
                <button onClick={() => shiftMonth(-1)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><ChevronLeft className="h-4 w-4" /></button>
                <button onClick={() => shiftMonth(1)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><ChevronRight className="h-4 w-4" /></button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((d) => <div key={d} className="pb-1 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-400">{d}</div>)}
              {calendarCells.map((cell, i) =>
                cell ? (
                  <div key={cell.iso} className={cx('min-h-[90px] rounded-xl border p-1.5', cell.holiday ? 'border-teal-100 bg-teal-50/50' : 'border-slate-100 bg-white')}>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-500">{cell.day}</span>
                      {cell.holiday && <Sun className="h-3 w-3 text-teal-500" />}
                    </div>
                    {cell.holiday && <p className="mt-0.5 truncate text-[9px] font-medium text-teal-700">{cell.holiday.name}</p>}
                    <div className="mt-1 space-y-0.5">
                      {cell.leaves.slice(0, 3).map((l) => (
                        <div key={l.id} className="truncate rounded px-1 py-0.5 text-[9px] font-medium" style={{ backgroundColor: `${l.color}18`, color: l.color }}>
                          {l.employeeName.split(' ')[0]}
                        </div>
                      ))}
                      {cell.leaves.length > 3 && <p className="text-[9px] text-slate-400">+{cell.leaves.length - 3} more</p>}
                    </div>
                  </div>
                ) : (
                  <div key={`e-${i}`} />
                )
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-4 border-t border-slate-100 pt-3">
              {(calendar?.leaves ?? []).slice(0, 8).map((l: any) => (
                <span key={l.id} className="flex items-center gap-1.5 text-[10.5px] text-slate-500">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: l.color }} /> {l.employeeName} · {l.leaveType}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Apply modal */}
      <Modal
        open={applyOpen}
        onClose={() => setApplyOpen(false)}
        title="Apply for leave"
        description="Weekends and public holidays are automatically excluded from your leave count."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setApplyOpen(false)}>Cancel</Button>
            <Button onClick={submit} loading={apply.isPending}>Submit request</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Leave type" required error={errors.leaveTypeId}>
              <Select value={form.leaveTypeId} error={!!errors.leaveTypeId} onChange={(e) => setForm({ ...form, leaveTypeId: e.target.value })}>
                <option value="">Select a type</option>
                {(types ?? []).filter((t) => t.isActive).map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.annualQuota === 0 ? 'unlimited' : `${t.annualQuota} days/yr`})</option>
                ))}
              </Select>
            </Field>
            <Field label="Available balance" hint={selectedType?.description ?? 'Select a leave type to see your balance'}>
              <div className="flex h-[42px] items-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[13px]">
                {balance ? (
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: balance.color }} />
                    <span className="font-semibold text-slate-800">{balance.isUnlimited ? 'Unlimited' : `${balance.available} days`}</span>
                    {!balance.isUnlimited && <span className="text-slate-400">available</span>}
                  </span>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </div>
            </Field>
          </div>

          <Toggle
            checked={form.isHalfDay}
            onChange={(v) => setForm({ ...form, isHalfDay: v, toDate: v ? form.fromDate : form.toDate })}
            label="Half-day leave"
            description="Use for a single day, morning or afternoon only."
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="From" required error={errors.fromDate}>
              <Input
                type="date"
                value={form.fromDate}
                error={!!errors.fromDate}
                onChange={(e) => setForm({ ...form, fromDate: e.target.value, toDate: form.isHalfDay || form.toDate < e.target.value ? e.target.value : form.toDate })}
              />
            </Field>
            <Field label="To" required error={errors.toDate} hint={form.isHalfDay ? 'Half-day applies to a single date' : undefined}>
              <Input
                type="date"
                value={form.isHalfDay ? form.fromDate : form.toDate}
                min={form.fromDate}
                disabled={form.isHalfDay}
                error={!!errors.toDate}
                onChange={(e) => setForm({ ...form, toDate: e.target.value })}
              />
            </Field>
          </div>

          {form.isHalfDay && (
            <Field label="Session">
              <Select value={form.halfDaySession} onChange={(e) => setForm({ ...form, halfDaySession: e.target.value })}>
                <option value="first_half">First half (morning)</option>
                <option value="second_half">Second half (afternoon)</option>
              </Select>
            </Field>
          )}

          <div className="flex items-center justify-between rounded-xl bg-brand-50/70 px-4 py-3">
            <span className="text-[12.5px] font-medium text-brand-800">Leave days (excluding offs & holidays)</span>
            <span className="font-display text-lg font-semibold text-brand-800 tabular-nums">{workingDays}</span>
          </div>

          {balance && !balance.isUnlimited && workingDays > (balance.available ?? 0) && (
            <Alert tone="warning">This request exceeds your available balance ({balance.available} days). It may be rejected or converted to loss of pay.</Alert>
          )}

          <Field label="Reason" required error={errors.reason}>
            <Textarea value={form.reason} error={!!errors.reason} placeholder="Tell your approver why you need this leave…" onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </Field>
          <Field label="Contact number during leave" hint="Optional — helpful for urgent queries.">
            <Input value={form.contactNumber} placeholder="+91 …" onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} />
          </Field>
        </div>
      </Modal>

      {/* Detail modal */}
      <Modal
        open={!!detailId}
        onClose={() => setDetailId(null)}
        title="Leave request"
        description={detail ? `${detail.leaveType} · ${detail.days} day${detail.days === 1 ? '' : 's'}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetailId(null)}>Close</Button>
            {detail && ['pending', 'approved'].includes(detail.status) && detail.fromDate > todayISO() && (
              <Button variant="danger" onClick={() => cancel.mutate(detail.id)} loading={cancel.isPending}>Cancel request</Button>
            )}
          </>
        }
      >
        {!detail ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-slate-400">Dates</p>
                <p className="text-[13px] font-semibold text-slate-800">{formatDate(detail.fromDate, 'dd MMM yyyy')} – {formatDate(detail.toDate, 'dd MMM yyyy')}</p>
              </div>
              <LeaveStatusBadge status={detail.status} />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Reason</p>
              <p className="mt-1 text-[13px] leading-6 text-slate-600">{detail.reason}</p>
            </div>
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Approval trail</p>
              <ol className="space-y-3 border-l border-slate-200 pl-5">
                {(detail.steps ?? []).map((s) => (
                  <li key={s.id} className="relative">
                    <span className={cx('absolute -left-[26px] top-0.5 h-3 w-3 rounded-full ring-4 ring-white', s.status === 'approved' ? 'bg-emerald-500' : s.status === 'rejected' ? 'bg-rose-500' : s.status === 'pending' ? 'bg-amber-400' : 'bg-slate-300')} />
                    <p className="text-[12.5px] font-semibold text-slate-800">{s.approverRole} · {s.approverName}</p>
                    <p className="text-[11px] text-slate-500">{toTitle(s.status)}{s.actedAt ? ` · ${formatDateTime(s.actedAt)}` : ''}</p>
                    {s.comment && <p className="mt-1 text-[11.5px] italic text-slate-500">“{s.comment}”</p>}
                  </li>
                ))}
              </ol>
            </div>
            {detail.decisionNote && <Alert tone="info" title="Decision note">{detail.decisionNote}</Alert>}
          </div>
        )}
      </Modal>
    </div>
  );
}
