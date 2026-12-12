import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileClock,
  Info,
  Timer,
  UserCheck,
  UserX,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import type { AttendanceDay, AttendanceSummary, Correction } from '../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  LeaveStatusBadge,
  Modal,
  PageHeader,
  SectionCard,
  Skeleton,
  StatCard,
  StatusBadge,
  Table,
  TableSkeleton,
  Textarea,
  cx,
} from '../components/ui';
import ClockCard from '../components/ClockCard';
import {
  ATTENDANCE_LABELS,
  attendanceTone,
  currentMonth,
  formatDate,
  formatMinutes,
  formatTime,
  monthEndISO,
  monthLabel,
  monthStartISO,
  todayISO,
  toTitle,
  WEEKDAYS,
} from '../lib/format';

type MonthResponse = {
  month: string;
  employee: { id: number; name: string; empCode: string; department: string; designation: string };
  days: AttendanceDay[];
  summary: AttendanceSummary;
  corrections: Correction[];
};

const calendarTone: Record<string, string> = {
  present: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  late: 'bg-amber-50 text-amber-700 border-amber-100',
  absent: 'bg-rose-50 text-rose-700 border-rose-100',
  half_day: 'bg-sky-50 text-sky-700 border-sky-100',
  on_leave: 'bg-violet-50 text-violet-700 border-violet-100',
  week_off: 'bg-slate-50 text-slate-400 border-slate-100',
  holiday: 'bg-teal-50 text-teal-700 border-teal-100',
};

export default function Attendance() {
  const [params, setParams] = useSearchParams();
  const [month, setMonth] = useState(params.get('month') ?? currentMonth());
  const [correctionOpen, setCorrectionOpen] = useState(params.get('correct') === '1');
  const [form, setForm] = useState({ date: todayISO(), requestedIn: '', requestedOut: '', reason: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['attendance-me', month],
    queryFn: () => api.get<MonthResponse>('/attendance/me', { month }),
  });
  const { data: corrections } = useQuery({
    queryKey: ['corrections', 'me'],
    queryFn: () => api.get<Correction[]>('/attendance/corrections', { scope: 'me' }),
  });
  const { data: today } = useQuery({
    queryKey: ['attendance-today'],
    queryFn: () => api.get<{ pendingCorrection: { id: number } | null }>('/attendance/today'),
  });

  useEffect(() => {
    if (params.get('correct') === '1') {
      setCorrectionOpen(true);
      params.delete('correct');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const createCorrection = useMutation({
    mutationFn: () => api.post('/attendance/corrections', form),
    onSuccess: () => {
      toast.success('Correction request submitted for approval');
      setCorrectionOpen(false);
      setForm({ date: todayISO(), requestedIn: '', requestedOut: '', reason: '' });
      setErrors({});
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['attendance-today'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (e) => {
      if (e instanceof ApiError) {
        setErrors(e.fieldErrors);
        toast.error(e.message);
      }
    },
  });

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const calendar = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const firstDow = new Date(y, m - 1, 1).getDay();
    const total = new Date(y, m, 0).getDate();
    const map = new Map((data?.days ?? []).map((d) => [d.date, d]));
    const cells: Array<{ iso: string; day: number; row?: AttendanceDay } | null> = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= total; d++) {
      const iso = `${month}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d, row: map.get(iso) });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [month, data]);

  const summary = data?.summary;
  const submitCorrection = () => {
    const e: Record<string, string> = {};
    if (!form.date) e.date = 'Select a date';
    if (!form.requestedIn && !form.requestedOut) e.requestedIn = 'Enter at least one corrected time';
    if (form.reason.trim().length < 10) e.reason = 'Please give a reason of at least 10 characters';
    setErrors(e);
    if (Object.keys(e).length) return;
    createCorrection.mutate();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My attendance"
        description="Your daily punches, working hours and monthly attendance record."
        actions={
          <>
            <Button variant="secondary" onClick={() => setCorrectionOpen(true)}>
              <FileClock className="h-4 w-4" /> Request correction
            </Button>
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
              <button onClick={() => shiftMonth(-1)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Previous month">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[110px] px-1 text-center text-[12.5px] font-semibold text-slate-700">{monthLabel(month)}</span>
              <button
                onClick={() => shiftMonth(1)}
                disabled={month >= currentMonth()}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </>
        }
      />

      {today?.pendingCorrection && (
        <Alert tone="warning" title="Correction request pending">
          Your correction request is awaiting manager/HR review. You'll be notified once it's decided.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Present days" value={summary?.present ?? 0} icon={<UserCheck className="h-4 w-4" />} tone="green" hint={`${summary?.halfDay ?? 0} half days`} />
        <StatCard label="Absent" value={summary?.absent ?? 0} icon={<UserX className="h-4 w-4" />} tone="red" hint={`${summary?.onLeave ?? 0} days on leave`} />
        <StatCard label="Late arrivals" value={summary?.late ?? 0} icon={<Clock className="h-4 w-4" />} tone="amber" hint={`${formatMinutes(summary?.lateMinutes ?? 0)} total late`} />
        <StatCard
          label="Avg. hours / day"
          value={formatMinutes(summary?.avgMinutes ?? 0)}
          icon={<Timer className="h-4 w-4" />}
          tone="brand"
          hint={`${formatMinutes(summary?.overtimeMinutes ?? 0)} overtime`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <SectionCard
            title={monthLabel(month)}
            description={`Attendance rate ${summary?.attendanceRate ?? '—'}% · ${summary?.workingDays ?? 0} working days`}
            bodyClassName="p-4 sm:p-5"
          >
            <div className="mb-1 grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((d) => (
                <div key={d} className="pb-1 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-400">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {calendar.map((cell, i) =>
                cell ? (
                  <div
                    key={cell.iso}
                    className={cx(
                      'min-h-[68px] rounded-xl border p-1.5 transition sm:min-h-[76px]',
                      cell.row ? calendarTone[cell.row.displayStatus ?? cell.row.status] ?? 'bg-slate-50 border-slate-100' : 'border-slate-100 bg-white',
                      cell.iso === todayISO() && 'ring-2 ring-brand-400 ring-offset-1'
                    )}
                    title={cell.row ? `${ATTENDANCE_LABELS[cell.row.displayStatus ?? cell.row.status]} ${cell.row.workedMinutes ? `· ${formatMinutes(cell.row.workedMinutes)}` : ''}` : undefined}
                  >
                    <div className="flex items-start justify-between">
                      <span className={cx('text-[11.5px] font-semibold', cell.iso === todayISO() ? 'text-brand-700' : 'text-slate-600')}>{cell.day}</span>
                      {cell.row?.lateMinutes ? <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> : null}
                    </div>
                    {cell.row ? (
                      <>
                        <p className="mt-0.5 truncate text-[9.5px] font-medium leading-tight">{ATTENDANCE_LABELS[cell.row.displayStatus ?? cell.row.status]}</p>
                        {cell.row.workedMinutes > 0 && (
                          <p className="mt-0.5 text-[9px] tabular-nums opacity-70">{formatMinutes(cell.row.workedMinutes)}</p>
                        )}
                      </>
                    ) : (
                      <p className="mt-1 text-[9.5px] text-slate-300">—</p>
                    )}
                  </div>
                ) : (
                  <div key={`empty-${i}`} />
                )
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-3">
              {['present', 'late', 'absent', 'half_day', 'on_leave', 'week_off', 'holiday'].map((s) => (
                <span key={s} className="flex items-center gap-1.5 text-[10.5px] text-slate-500">
                  <span className={cx('h-2 w-2 rounded-full', s === 'present' ? 'bg-emerald-500' : s === 'late' ? 'bg-amber-500' : s === 'absent' ? 'bg-rose-500' : s === 'half_day' ? 'bg-sky-500' : s === 'on_leave' ? 'bg-violet-500' : s === 'holiday' ? 'bg-teal-500' : 'bg-slate-300')} />
                  {ATTENDANCE_LABELS[s]}
                </span>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Daily log" description={`${data?.days?.length ?? 0} records in ${monthLabel(month)}`} bodyClassName="p-0">
            {isLoading ? (
              <TableSkeleton rows={6} cols={6} />
            ) : (data?.days?.length ?? 0) === 0 ? (
              <EmptyState icon={<CalendarDays className="h-5 w-5" />} title="No attendance in this month" description="Pick another month or check your joining date." />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Shift</th>
                    <th>Clock in</th>
                    <th>Clock out</th>
                    <th>Worked</th>
                    <th>Overtime</th>
                    <th>Status</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {[...(data?.days ?? [])].reverse().map((d) => (
                    <tr key={d.date}>
                      <td>
                        <p className="font-medium text-slate-800">{formatDate(d.date, 'dd MMM')}</p>
                        <p className="text-[11px] text-slate-400">{formatDate(d.date, 'EEE')}</p>
                      </td>
                      <td className="text-[12px] text-slate-500">{d.shiftName ?? '—'}</td>
                      <td className="tabular-nums text-[12.5px] text-slate-700">{d.clockIn ? formatTime(d.clockIn) : '—'}</td>
                      <td className="tabular-nums text-[12.5px] text-slate-700">{d.clockOut ? formatTime(d.clockOut) : d.clockIn ? <span className="text-emerald-600">Working</span> : '—'}</td>
                      <td className="tabular-nums text-[12.5px] font-medium text-slate-800">{d.workedMinutes ? formatMinutes(d.workedMinutes) : '—'}</td>
                      <td className="tabular-nums text-[12.5px] text-slate-600">{d.overtimeMinutes ? formatMinutes(d.overtimeMinutes) : '—'}</td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge status={d.displayStatus ?? d.status} size="sm" />
                          {d.lateMinutes > 0 && <span className="text-[10.5px] font-medium text-amber-600">+{d.lateMinutes}m</span>}
                        </div>
                      </td>
                      <td className="max-w-[160px] truncate text-[12px] text-slate-500" title={d.note ?? ''}>{d.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4 lg:col-span-4">
          <ClockCard />
          <SectionCard title="Attendance summary" description={monthLabel(month)} bodyClassName="p-0">
            <div className="divide-y divide-slate-100">
              {[
                ['Working days', summary?.workingDays ?? 0],
                ['Present', summary?.present ?? 0],
                ['Half days', summary?.halfDay ?? 0],
                ['Absent', summary?.absent ?? 0],
                ['On leave', summary?.onLeave ?? 0],
                ['Weekly offs', summary?.weekOff ?? 0],
                ['Holidays', summary?.holiday ?? 0],
                ['Total worked', formatMinutes(summary?.workedMinutes ?? 0)],
                ['Overtime', formatMinutes(summary?.overtimeMinutes ?? 0)],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex items-center justify-between px-5 py-2.5">
                  <span className="text-[12.5px] text-slate-500">{label}</span>
                  <span className="text-[12.5px] font-semibold text-slate-800 tabular-nums">{value}</span>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="Attendance corrections"
        description="Raise a correction if you missed a punch or the biometric device failed."
        action={<Button size="sm" variant="secondary" onClick={() => setCorrectionOpen(true)}><FileClock className="h-3.5 w-3.5" /> New request</Button>}
        bodyClassName="p-0"
      >
        {(corrections ?? []).length === 0 ? (
          <EmptyState compact icon={<FileClock className="h-5 w-5" />} title="No correction requests" description="You're all good — no regularisation requests raised." />
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Requested times</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Reviewed by</th>
              </tr>
            </thead>
            <tbody>
              {(corrections ?? []).map((c) => (
                <tr key={c.id}>
                  <td className="font-medium text-slate-800">{formatDate(c.date, 'dd MMM yyyy')}</td>
                  <td className="text-[12.5px] tabular-nums text-slate-600">
                    {c.requestedIn ?? '—'} → {c.requestedOut ?? '—'}
                  </td>
                  <td className="max-w-[320px] text-[12px] text-slate-600">{c.reason}</td>
                  <td><LeaveStatusBadge status={c.status} /></td>
                  <td className="text-[12px] text-slate-500">
                    {c.reviewerName ?? '—'}
                    {c.reviewNote && <p className="text-[11px] italic text-slate-400">“{c.reviewNote}”</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </SectionCard>

      <Modal
        open={correctionOpen}
        onClose={() => setCorrectionOpen(false)}
        title="Request attendance correction"
        description="Corrections are reviewed by your manager or HR before the attendance record changes."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCorrectionOpen(false)}>Cancel</Button>
            <Button onClick={submitCorrection} loading={createCorrection.isPending}>Submit request</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Alert tone="info">
            Corrections can be requested for the last 7 days. Provide both times if you missed both punches.
          </Alert>
          <Field label="Date" required error={errors.date}>
            <Input
              type="date"
              value={form.date}
              max={todayISO()}
              min={new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)}
              error={!!errors.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Corrected clock-in" error={errors.requestedIn}>
              <Input type="time" value={form.requestedIn} error={!!errors.requestedIn} onChange={(e) => setForm({ ...form, requestedIn: e.target.value })} />
            </Field>
            <Field label="Corrected clock-out" error={errors.requestedOut}>
              <Input type="time" value={form.requestedOut} error={!!errors.requestedOut} onChange={(e) => setForm({ ...form, requestedOut: e.target.value })} />
            </Field>
          </div>
          <Field label="Reason" required error={errors.reason} hint="Include context, e.g. client call, device failure, forgot to punch.">
            <Textarea
              value={form.reason}
              error={!!errors.reason}
              placeholder="Explain what happened…"
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
