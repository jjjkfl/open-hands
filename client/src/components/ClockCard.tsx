import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Clock, Coffee, LogIn, LogOut, MapPin, Timer, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import type { AttendanceDay, Holiday, Shift } from '../lib/types';
import { Badge, Button, Skeleton, StatusBadge, cx } from './ui';
import { formatDate, formatMinutes, formatTime, parseWeeklyOffs, todayISO, WEEKDAYS } from '../lib/format';

type TodayResponse = {
  date: string;
  shift: Shift;
  isWeekOff: boolean;
  holiday: Holiday | null;
  attendance: AttendanceDay | null;
  recent: Array<{ date: string; clockIn: string | null; clockOut: string | null; workedMinutes: number }>;
  pendingCorrection: { id: number; date: string; status: string } | null;
};

function useElapsed(clockIn?: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!clockIn) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [clockIn]);
  if (!clockIn) return 0;
  return Math.max(0, Math.round((now - new Date(clockIn).getTime()) / 60000));
}

export default function ClockCard({ compact }: { compact?: boolean }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['attendance-today'],
    queryFn: () => api.get<TodayResponse>('/attendance/today'),
    refetchInterval: 60_000,
  });
  const elapsed = useElapsed(data?.attendance?.clockIn);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['attendance-today'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['me'] });
    queryClient.invalidateQueries({ queryKey: ['attendance-me'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const clockIn = useMutation({
    mutationFn: () => api.post<{ attendance: AttendanceDay }>('/attendance/clock-in', {}),
    onSuccess: (res) => {
      invalidate();
      if (res.attendance.lateMinutes > 0) toast.warning(`Clocked in — ${res.attendance.lateMinutes} min late`);
      else toast.success('You are clocked in. Have a good day!');
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not clock in'),
  });

  const clockOut = useMutation({
    mutationFn: () => api.post<{ attendance: AttendanceDay }>('/attendance/clock-out', {}),
    onSuccess: (res) => {
      invalidate();
      toast.success(`Clocked out · ${formatMinutes(res.attendance.workedMinutes)} today`);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not clock out'),
  });

  if (isLoading) {
    return (
      <div className="card p-5">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-4 h-16 w-full" />
        <Skeleton className="mt-4 h-10 w-full" />
      </div>
    );
  }
  if (!data) return null;

  const att = data.attendance;
  const shift = data.shift;
  const isDone = !!att?.clockOut;
  const inProgress = !!att?.clockIn && !att?.clockOut;
  const offs = parseWeeklyOffs(shift?.weeklyOffs);
  const fullDay = shift?.fullDayMinutes ?? 480;
  const progress = inProgress ? Math.min(100, Math.round(((elapsed - (elapsed > 360 ? shift?.breakMinutes ?? 0 : 0)) / fullDay) * 100)) : isDone ? Math.min(100, Math.round(((att?.workedMinutes ?? 0) / fullDay) * 100)) : 0;

  const statusLabel = data.holiday
    ? `Holiday · ${data.holiday.name}`
    : data.isWeekOff
      ? 'Weekly off'
      : att?.status === 'on_leave'
        ? 'On approved leave'
        : null;

  return (
    <div className="card overflow-hidden">
      <div className="relative overflow-hidden bg-ink-900 px-5 pb-5 pt-4 text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{ background: 'radial-gradient(600px 240px at 90% -10%, rgba(79,70,229,0.55), transparent 70%), radial-gradient(400px 200px at 0% 120%, rgba(13,148,136,0.35), transparent 70%)' }}
        />
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/45">Today · {formatDate(todayISO(), 'EEE, dd MMM')}</p>
            <p className="mt-1 font-display text-[15px] font-semibold text-white">{shift?.name ?? 'No shift assigned'}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-white/55">
              <Clock className="h-3 w-3" /> {shift?.startTime} – {shift?.endTime} · {formatMinutes(shift?.breakMinutes)} break
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            {att ? <StatusBadge status={att.status} /> : <Badge tone="slate" size="sm" className="bg-white/10 text-white ring-white/15">Not marked</Badge>}
            {att && att.lateMinutes > 0 && <Badge tone="amber" size="sm">Late {att.lateMinutes}m</Badge>}
          </div>
        </div>

        <div className="relative mt-4 flex items-end justify-between gap-4">
          <div>
            <p className="font-display text-[34px] font-semibold leading-none tracking-tight tabular-nums">
              {att?.clockIn ? formatTime(att.clockIn) : '--:--'}
              <span className="mx-2 text-white/25">→</span>
              {att?.clockOut ? formatTime(att.clockOut) : inProgress ? 'now' : '--:--'}
            </p>
            <p className="mt-1.5 text-[11.5px] text-white/50">
              {inProgress ? `Elapsed ${formatMinutes(elapsed)}` : isDone ? `Worked ${formatMinutes(att?.workedMinutes)}` : 'Clock in to start your day'}
            </p>
          </div>
          <div className="text-right">
            <p className="font-display text-[19px] font-semibold tabular-nums">{formatMinutes(isDone ? att?.workedMinutes : elapsed)}</p>
            <p className="text-[10px] uppercase tracking-wide text-white/40">of {formatMinutes(fullDay)}</p>
          </div>
        </div>

        <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-brand-400 to-emerald-400 transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="space-y-3 p-4">
        {statusLabel && (
          <div className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-[12px] text-slate-600">
            <CalendarOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" /> {statusLabel}
          </div>
        )}
        <div className="flex gap-2">
          <Button
            className="flex-1"
            size={compact ? 'md' : 'lg'}
            variant={att?.clockIn ? 'secondary' : 'primary'}
            onClick={() => clockIn.mutate()}
            loading={clockIn.isPending}
            disabled={!!att?.clockIn || clockOut.isPending}
          >
            <LogIn className="h-4 w-4" /> Clock in
          </Button>
          <Button
            className="flex-1"
            size={compact ? 'md' : 'lg'}
            variant={att?.clockIn && !att?.clockOut ? 'primary' : 'secondary'}
            onClick={() => clockOut.mutate()}
            loading={clockOut.isPending}
            disabled={!att?.clockIn || !!att?.clockOut || clockIn.isPending}
          >
            <LogOut className="h-4 w-4" /> Clock out
          </Button>
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <MapPin className="h-3 w-3" /> {data.holiday ? 'Holiday today' : `Week offs: ${offs.map((o) => WEEKDAYS[o]).join(', ') || 'None'}`}
          </span>
          {data.pendingCorrection ? (
            <span className="flex items-center gap-1 text-amber-600">
              <TriangleAlert className="h-3 w-3" /> Correction pending
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <Timer className="h-3 w-3" /> {att?.source === 'biometric' ? 'Biometric' : 'Web punch'}
            </span>
          )}
        </div>
        {!compact && data.recent?.length > 0 && (
          <div className="border-t border-slate-100 pt-2.5">
            <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-400">Recent days</p>
            <div className="space-y-1">
              {data.recent.slice(0, 2).map((r) => (
                <div key={r.date} className="flex items-center justify-between text-[11.5px]">
                  <span className="text-slate-500">{formatDate(r.date, 'dd MMM')}</span>
                  <span className="tabular-nums text-slate-600">
                    {r.clockIn ? formatTime(r.clockIn) : '—'} – {r.clockOut ? formatTime(r.clockOut) : '—'}
                  </span>
                  <span className="flex items-center gap-1 font-medium text-slate-700">
                    <Coffee className="h-3 w-3 text-slate-300" /> {formatMinutes(r.workedMinutes)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
