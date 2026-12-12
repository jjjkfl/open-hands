import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Cake,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Clock,
  Coffee,
  Megaphone,
  PartyPopper,
  Sparkles,
  Sun,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  AlertTriangle,
  ChevronRight,
  Timer,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import type { DashboardResponse } from '../lib/types';
import ClockCard from '../components/ClockCard';
import { TrendChart, DonutChart } from '../components/charts';
import {
  Avatar,
  AvatarStack,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Progress,
  SectionCard,
  Skeleton,
  StatusBadge,
  StatCard,
  cx,
} from '../components/ui';
import {
  formatDate,
  formatMinutes,
  formatTime,
  monthLabel,
  percent,
  timeAgo,
  todayISO,
  toTitle,
  WEEKDAYS,
} from '../lib/format';

const greeting = () => {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date())
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-16 w-2/3 max-w-lg" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 w-full" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-80 lg:col-span-7" />
        <Skeleton className="h-80 lg:col-span-5" />
      </div>
    </div>
  );
}

function TrendSection({ data, title, subtitle }: { data: DashboardResponse['trend']; title: string; subtitle: string }) {
  const totalPresent = data.reduce((s, d) => s + Number(d.present ?? 0), 0);
  const totalAbsent = data.reduce((s, d) => s + Number(d.absent ?? 0), 0);
  return (
    <SectionCard
      title={title}
      description={subtitle}
      action={
        <div className="flex items-center gap-3 text-[11.5px]">
          <span className="flex items-center gap-1.5 font-medium text-slate-600">
            <span className="h-2 w-2 rounded-full bg-brand-500" /> Present
          </span>
          <span className="flex items-center gap-1.5 font-medium text-slate-600">
            <span className="h-2 w-2 rounded-full bg-rose-500" /> Absent
          </span>
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-end gap-x-6 gap-y-1">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-slate-400">Present days</p>
          <p className="font-display text-xl font-semibold text-slate-900 tabular-nums">{totalPresent}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wide text-slate-400">Absent days</p>
          <p className="font-display text-xl font-semibold text-slate-900 tabular-nums">{totalAbsent}</p>
        </div>
      </div>
      <TrendChart data={data as unknown as Array<Record<string, unknown>>} height={210} />
    </SectionCard>
  );
}

function LeaveBalancesCard({ balances }: { balances: DashboardResponse['my']['leaveBalances'] }) {
  return (
    <SectionCard
      title="Leave balances"
      description={`As of ${monthLabel(todayISO().slice(0, 7))}`}
      action={
        <Link to="/leave" className="text-[12px] font-semibold text-brand-600 hover:text-brand-700">
          View all
        </Link>
      }
      bodyClassName="p-0"
    >
      {balances.length === 0 ? (
        <EmptyState compact icon={<CalendarDays className="h-5 w-5" />} title="No leave policies assigned" />
      ) : (
        <div className="divide-y divide-slate-100">
          {balances.slice(0, 4).map((b) => {
            const total = b.allocated || 0;
            const usedPct = total > 0 ? ((b.used + b.pending) / total) * 100 : 0;
            return (
              <div key={b.id} className="px-5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[12.5px] font-medium text-slate-700">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} />
                    {b.name}
                  </span>
                  <span className="text-[12px] text-slate-500">
                    {b.isUnlimited ? (
                      <Badge tone="slate" size="sm">Unlimited</Badge>
                    ) : (
                      <>
                        <span className="font-semibold text-slate-800 tabular-nums">{b.available}</span> / {b.allocated} left
                      </>
                    )}
                  </span>
                </div>
                {!b.isUnlimited && (
                  <Progress className="mt-2" value={usedPct} tone={usedPct > 80 ? 'amber' : 'brand'} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

function AnnouncementsCard({ items }: { items: DashboardResponse['announcements'] }) {
  const tones: Record<string, 'red' | 'blue' | 'green' | 'amber' | 'violet' | 'slate'> = {
    urgent: 'red',
    policy: 'blue',
    event: 'violet',
    celebration: 'amber',
    payroll: 'green',
    general: 'slate',
  };
  return (
    <SectionCard
      title="Announcements"
      icon={<Megaphone className="h-4 w-4" />}
      action={
        <Link to="/announcements" className="text-[12px] font-semibold text-brand-600 hover:text-brand-700">
          All updates
        </Link>
      }
      bodyClassName="p-0"
    >
      {items.length === 0 ? (
        <EmptyState compact icon={<Megaphone className="h-5 w-5" />} title="No announcements yet" />
      ) : (
        <div className="divide-y divide-slate-100">
          {items.map((a) => (
            <Link key={a.id} to="/announcements" className="block px-5 py-3 transition hover:bg-slate-50/70">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[12.5px] font-semibold leading-5 text-slate-800">{a.title}</p>
                {a.priority === 'high' && <Badge tone="red" size="sm">High</Badge>}
              </div>
              <div className="mt-1 flex items-center gap-2 text-[10.5px] text-slate-400">
                <Badge tone={tones[a.category] ?? 'slate'} size="sm">{toTitle(a.category)}</Badge>
                <span>{formatDate(a.publishedAt.slice(0, 10), 'dd MMM')}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function HolidaysCard({ holidays }: { holidays: DashboardResponse['upcomingHolidays'] }) {
  return (
    <SectionCard
      title="Upcoming holidays"
      icon={<Sun className="h-4 w-4" />}
      action={
        <Link to="/holidays" className="text-[12px] font-semibold text-brand-600 hover:text-brand-700">
          Calendar
        </Link>
      }
      bodyClassName="p-0"
    >
      {holidays.length === 0 ? (
        <EmptyState compact icon={<Sun className="h-5 w-5" />} title="No upcoming holidays" />
      ) : (
        <div className="divide-y divide-slate-100">
          {holidays.map((h) => (
            <div key={h.id} className="flex items-center gap-3 px-5 py-3">
              <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <span className="text-[13px] font-bold leading-none">{h.date.slice(8, 10)}</span>
                <span className="text-[9px] font-semibold uppercase leading-none">{formatDate(h.date, 'MMM')}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium text-slate-800">{h.name}</p>
                <p className="text-[11px] text-slate-500">{formatDate(h.date, 'EEEE')} · {toTitle(h.type)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function BirthdaysCard({ birthdays }: { birthdays: DashboardResponse['birthdays'] }) {
  const today = todayISO();
  return (
    <SectionCard
      title="Birthdays this month"
      icon={<Cake className="h-4 w-4" />}
      bodyClassName="p-0"
    >
      {birthdays.length === 0 ? (
        <EmptyState compact icon={<Cake className="h-5 w-5" />} title="No birthdays this month" />
      ) : (
        <div className="divide-y divide-slate-100">
          {birthdays.slice(0, 5).map((b) => (
            <div key={b.id} className="flex items-center gap-3 px-5 py-2.5">
              <Avatar name={b.name} color={b.avatarColor} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium text-slate-800">{b.name}</p>
                <p className="text-[11px] text-slate-500">{formatDate(b.dob, 'dd MMM')}</p>
              </div>
              {b.dob.slice(5) === today.slice(5) && <Badge tone="amber" size="sm">Today 🎉</Badge>}
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function WeekSchedule({ days }: { days: DashboardResponse['weekSchedule'] }) {
  return (
    <SectionCard title="Your week" description="Shift plan for the next seven days">
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
        {days.map((d) => {
          const isToday = d.date === todayISO();
          return (
            <div
              key={d.date}
              className={cx(
                'rounded-xl border px-2.5 py-3 text-center',
                isToday ? 'border-brand-300 bg-brand-50/60' : 'border-slate-150 bg-white'
              )}
            >
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{WEEKDAYS[new Date(`${d.date}T00:00:00`).getDay()]}</p>
              <p className={cx('mt-0.5 font-display text-[17px] font-semibold', isToday ? 'text-brand-700' : 'text-slate-800')}>{d.date.slice(8)}</p>
              {d.isHoliday ? (
                <p className="mt-1 text-[10px] font-medium text-teal-600">Holiday</p>
              ) : d.isWeekOff ? (
                <p className="mt-1 text-[10px] font-medium text-slate-400">Week off</p>
              ) : (
                <p className="mt-1 text-[10px] leading-tight text-slate-500">{d.startTime?.slice(0, 5)}–{d.endTime?.slice(0, 5)}</p>
              )}
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}

function PendingWork({ data, isHR }: { data: DashboardResponse; isHR: boolean }) {
  const pendingLeave = isHR ? data.admin?.pendingLeave ?? 0 : data.manager?.pendingApprovals ?? 0;
  const pendingCorrections = isHR ? data.admin?.pendingCorrections ?? 0 : 0;
  return (
    <SectionCard title="Needs your attention" icon={<ClipboardList className="h-4 w-4" />} bodyClassName="p-0">
      <div className="divide-y divide-slate-100">
        <Link to="/approvals?tab=leave" className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-slate-50">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <CalendarDays className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold text-slate-800">{pendingLeave} leave request{pendingLeave === 1 ? '' : 's'} pending</p>
            <p className="text-[11px] text-slate-500">Review and approve your team's time off</p>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-300" />
        </Link>
        <Link to="/approvals?tab=corrections" className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-slate-50">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Clock className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold text-slate-800">{pendingCorrections} attendance correction{pendingCorrections === 1 ? '' : 's'}</p>
            <p className="text-[11px] text-slate-500">Verify missed punches and regularise</p>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-300" />
        </Link>
        <Link to="/team/attendance" className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-slate-50">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Users className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold text-slate-800">Daily attendance register</p>
            <p className="text-[11px] text-slate-500">See who's in, late or away today</p>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-300" />
        </Link>
      </div>
    </SectionCard>
  );
}

export default function Dashboard() {
  const { user, me } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DashboardResponse>('/dashboard'),
    refetchInterval: 120_000,
  });

  if (isLoading || !data || !user) return <DashboardSkeleton />;

  const isHR = user.role === 'super_admin' || user.role === 'hr_manager';
  const isManager = user.role === 'department_manager';
  const firstName = user.firstName ?? user.name.split(' ')[0];
  const month = data.my.month;
  const leaveTotal = data.my.leaveBalances.reduce((sum, b) => sum + (b.isUnlimited ? 0 : Math.max(0, b.available ?? 0)), 0);
  const today = todayISO();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 flex items-center gap-2 text-[11.5px] font-medium text-slate-500">
            <span className="flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 shadow-sm ring-1 ring-slate-200">
              <CalendarDays className="h-3 w-3 text-brand-500" />
              {formatDate(today, 'EEEE, dd MMMM yyyy')}
            </span>
            {data.holiday && <Badge tone="teal" dot>Holiday · {data.holiday.name}</Badge>}
          </p>
          <h1 className="font-display text-[28px] font-semibold tracking-tight text-slate-900 sm:text-[32px]">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-500">
            {isHR
              ? `Here's how ${me?.employee?.departmentName ? 'the company' : 'Vertexa'} is doing today.`
              : isManager
                ? `Your team's day at a glance — ${data.manager?.teamSize ?? 0} people reporting to you.`
                : data.my.pendingLeave > 0
                  ? `${data.my.pendingLeave} of your leave request${data.my.pendingLeave > 1 ? 's are' : ' is'} pending approval.`
                  : 'Here is your day at a glance.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isHR ? (
            <>
              <Link to="/employees/new"><Button variant="secondary"><UserPlus className="h-4 w-4" /> Onboard employee</Button></Link>
              <Link to="/reports"><Button><TrendingUp className="h-4 w-4" /> View reports</Button></Link>
            </>
          ) : isManager ? (
            <>
              <Link to="/team/attendance"><Button variant="secondary"><Users className="h-4 w-4" /> Team attendance</Button></Link>
              <Link to="/approvals"><Button><CheckCircle2 className="h-4 w-4" /> Approvals</Button></Link>
            </>
          ) : (
            <>
              <Link to="/attendance"><Button variant="secondary"><Clock className="h-4 w-4" /> My attendance</Button></Link>
              <Link to="/leave?apply=1"><Button><CalendarPlus className="h-4 w-4" /> Apply for leave</Button></Link>
            </>
          )}
        </div>
      </div>

      {/* Stats */}
      {isHR ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard label="Total headcount" value={data.admin?.headcount ?? 0} icon={<Users className="h-4 w-4" />} tone="brand" hint={`${data.admin?.newJoiners ?? 0} joined in the last 30 days`} />
          <StatCard label="Present today" value={`${data.admin?.present ?? 0}/${data.admin?.working ?? 0}`} icon={<UserCheck className="h-4 w-4" />} tone="green" hint={<span className="text-emerald-600">{percent(data.admin?.attendanceRate)} attendance rate</span>} />
          <StatCard label="Away today" value={(data.admin?.onLeave ?? 0) + (data.admin?.absent ?? 0)} icon={<UserX className="h-4 w-4" />} tone="amber" hint={`${data.admin?.onLeave ?? 0} on leave · ${data.admin?.absent ?? 0} absent`} />
          <StatCard label="Pending approvals" value={(data.admin?.pendingLeave ?? 0) + (data.admin?.pendingCorrections ?? 0)} icon={<ClipboardList className="h-4 w-4" />} tone="violet" hint={`${data.admin?.late ?? 0} late arrivals today`} />
        </div>
      ) : isManager ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard label="Team size" value={data.manager?.teamSize ?? 0} icon={<Users className="h-4 w-4" />} tone="brand" hint="Active direct reports" />
          <StatCard label="Present today" value={data.manager?.present ?? 0} icon={<UserCheck className="h-4 w-4" />} tone="green" hint={`${data.manager?.notMarked ?? 0} not marked yet`} />
          <StatCard label="On leave" value={data.manager?.onLeave ?? 0} icon={<CalendarDays className="h-4 w-4" />} tone="violet" hint={`${data.manager?.late ?? 0} late arrivals`} />
          <StatCard label="Pending approvals" value={data.manager?.pendingApprovals ?? 0} icon={<ClipboardList className="h-4 w-4" />} tone="amber" hint="Awaiting your decision" />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard label="Present this month" value={month?.present ?? 0} icon={<UserCheck className="h-4 w-4" />} tone="green" hint={`${month?.late ?? 0} late arrivals`} />
          <StatCard label="Avg. hours / day" value={formatMinutes(month && month.present ? Math.round(month.workedMinutes / month.present) : 0)} icon={<Timer className="h-4 w-4" />} tone="brand" hint={`${formatMinutes(month?.overtimeMinutes ?? 0)} overtime`} />
          <StatCard label="Leave available" value={leaveTotal} icon={<CalendarDays className="h-4 w-4" />} tone="violet" hint={`${data.my.leaveBalances.length} policies`} />
          <StatCard label="Absent this month" value={month?.absent ?? 0} icon={<UserX className="h-4 w-4" />} tone="amber" hint={`${month?.onLeave ?? 0} days on leave`} />
        </div>
      )}

      {/* Main grid */}
      {isHR ? (
        <>
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <TrendSection data={data.trend} title="Attendance trend" subtitle="Company-wide, last 14 days" />
            </div>
            <div className="lg:col-span-4">
              <SectionCard title="Headcount by department" description={`${data.admin?.headcount ?? 0} active employees`} bodyClassName="pt-2">
                <DonutChart
                  height={190}
                  centerLabel="employees"
                  centerValue={data.admin?.headcount ?? 0}
                  data={(data.admin?.departments ?? []).slice(0, 6).map((d: any, i: number) => ({
                    name: d.name,
                    value: d.headcount,
                    color: ['#4f46e5', '#0d9488', '#f59e0b', '#f43f5e', '#8b5cf6', '#0ea5e9'][i],
                  }))}
                />
                <div className="mt-3 space-y-2">
                  {(data.admin?.departments ?? []).slice(0, 5).map((d: any, i: number) => (
                    <div key={d.id} className="flex items-center gap-2 text-[12px]">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ['#4f46e5', '#0d9488', '#f59e0b', '#f43f5e', '#8b5cf6'][i] }} />
                      <span className="flex-1 truncate text-slate-600">{d.name}</span>
                      <span className="font-semibold text-slate-800 tabular-nums">{d.headcount}</span>
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <SectionCard
                title="Today's attendance"
                description={formatDate(today, 'EEEE, dd MMMM')}
                action={<Link to="/team/attendance" className="text-[12px] font-semibold text-brand-600 hover:text-brand-700">Open register</Link>}
                bodyClassName="p-0"
              >
                <div className="grid grid-cols-2 divide-x divide-slate-100 border-b border-slate-100 sm:grid-cols-4">
                  {[
                    { label: 'Present', value: data.admin?.present ?? 0, tone: 'text-emerald-600' },
                    { label: 'On leave', value: data.admin?.onLeave ?? 0, tone: 'text-violet-600' },
                    { label: 'Absent', value: data.admin?.absent ?? 0, tone: 'text-rose-600' },
                    { label: 'Not marked', value: data.admin?.notMarked ?? 0, tone: 'text-slate-500' },
                  ].map((s) => (
                    <div key={s.label} className="px-4 py-3">
                      <p className="text-[10.5px] font-medium uppercase tracking-wide text-slate-400">{s.label}</p>
                      <p className={cx('font-display text-xl font-semibold tabular-nums', s.tone)}>{s.value}</p>
                    </div>
                  ))}
                </div>
                <div className="grid gap-0 sm:grid-cols-2">
                  <div className="p-4">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">On leave</p>
                    {(data.admin?.onLeavePeople ?? []).length === 0 ? (
                      <p className="text-[12px] text-slate-400">Everyone's in today.</p>
                    ) : (
                      <div className="space-y-2">
                        {(data.admin?.onLeavePeople ?? []).slice(0, 4).map((p: any) => (
                          <div key={p.id} className="flex items-center gap-2">
                            <Avatar name={p.name} color={p.avatarColor} size="xs" />
                            <span className="min-w-0 flex-1 truncate text-[12px] text-slate-700">{p.name}</span>
                            <span className="text-[10.5px] text-slate-400">{p.department}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="border-t border-slate-100 p-4 sm:border-l sm:border-t-0">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Late arrivals</p>
                    {(data.admin?.latePeople ?? []).length === 0 ? (
                      <p className="text-[12px] text-slate-400">No late arrivals today.</p>
                    ) : (
                      <div className="space-y-2">
                        {(data.admin?.latePeople ?? []).slice(0, 4).map((p: any) => (
                          <div key={p.id} className="flex items-center gap-2">
                            <Avatar name={p.name} color={p.avatarColor} size="xs" />
                            <span className="min-w-0 flex-1 truncate text-[12px] text-slate-700">{p.name}</span>
                            <Badge tone="amber" size="sm">{p.minutes}m</Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </SectionCard>

              <SectionCard title="New joiners" description="Most recent additions to the team" bodyClassName="p-0">
                <div className="divide-y divide-slate-100">
                  {(data.admin?.recentJoiners ?? []).map((e: any) => (
                    <Link key={e.id} to={`/employees/${e.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-slate-50">
                      <Avatar name={e.name} color={e.avatarColor} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-semibold text-slate-800">{e.name}</p>
                        <p className="truncate text-[11px] text-slate-500">{e.designation ?? '—'} · {e.departmentName}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11.5px] font-medium text-slate-600">{formatDate(e.joinDate, 'dd MMM')}</p>
                        <Badge tone={e.status === 'probation' ? 'amber' : 'green'} size="sm">{toTitle(e.status)}</Badge>
                      </div>
                    </Link>
                  ))}
                </div>
              </SectionCard>
            </div>

            <div className="space-y-4 lg:col-span-5">
              <PendingWork data={data} isHR={isHR} />
              <AnnouncementsCard items={data.announcements} />
              <HolidaysCard holidays={data.upcomingHolidays} />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <SectionCard title="Probation ending soon" description="Next 45 days" bodyClassName="p-0">
              {(data.admin?.probations ?? []).length === 0 ? (
                <EmptyState compact icon={<CheckCircle2 className="h-5 w-5" />} title="No confirmations due" />
              ) : (
                <div className="divide-y divide-slate-100">
                  {(data.admin?.probations ?? []).map((p: any) => (
                    <Link key={p.id} to={`/employees/${p.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                      <Avatar name={p.name} color={p.avatarColor} size="xs" />
                      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-slate-700">{p.name}</span>
                      <span className="text-[10.5px] text-slate-500">{formatDate(p.probationEndDate, 'dd MMM')}</span>
                    </Link>
                  ))}
                </div>
              )}
            </SectionCard>
            <BirthdaysCard birthdays={data.birthdays} />
            <SectionCard title="Recent activity" description="Latest HR actions" bodyClassName="p-0">
              <div className="divide-y divide-slate-100">
                {(data.admin?.recentAudit ?? []).slice(0, 5).map((a: any) => (
                  <div key={a.id} className="px-4 py-2.5">
                    <p className="truncate text-[12px] text-slate-700">{a.summary}</p>
                    <p className="text-[10.5px] text-slate-400">{a.actorName} · {timeAgo(a.createdAt)}</p>
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>
        </>
      ) : isManager ? (
        <>
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <SectionCard
                title="Your team today"
                description={`${data.manager?.present ?? 0} in · ${data.manager?.onLeave ?? 0} on leave · ${data.manager?.notMarked ?? 0} not marked`}
                action={<Link to="/team/attendance" className="text-[12px] font-semibold text-brand-600 hover:text-brand-700">Full register</Link>}
                bodyClassName="p-0"
              >
                <div className="divide-y divide-slate-100">
                  {(data.manager?.teamMembers ?? []).slice(0, 8).map((m: any) => (
                    <div key={m.id} className="flex items-center gap-3 px-5 py-2.5">
                      <Avatar name={m.name} color={m.avatarColor} size="sm" />
                      <div className="min-w-0 flex-1">
                        <Link to={`/employees/${m.id}`} className="truncate text-[12.5px] font-semibold text-slate-800 hover:text-brand-700">{m.name}</Link>
                        <p className="truncate text-[11px] text-slate-500">{m.designation ?? '—'}</p>
                      </div>
                      <div className="text-right">
                        {m.clockIn ? <p className="text-[11px] tabular-nums text-slate-500">{formatTime(m.clockIn)}</p> : null}
                        <StatusBadge status={m.todayStatus ?? 'not_marked'} size="sm" />
                      </div>
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>
            <div className="space-y-4 lg:col-span-4">
              <ClockCard compact />
              <PendingWork data={data} isHR={isHR} />
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <TrendSection data={data.manager?.trend ?? data.trend} title="Team attendance trend" subtitle="Last 14 days" />
            </div>
            <div className="space-y-4 lg:col-span-5">
              <SectionCard title="Upcoming team leave" icon={<CalendarDays className="h-4 w-4" />} bodyClassName="p-0">
                {(data.manager?.upcomingTeamLeave ?? []).length === 0 ? (
                  <EmptyState compact icon={<CalendarDays className="h-5 w-5" />} title="No upcoming leave" description="Your team has no leave planned." />
                ) : (
                  <div className="divide-y divide-slate-100">
                    {(data.manager?.upcomingTeamLeave ?? []).map((l: any) => (
                      <div key={l.id} className="flex items-center gap-3 px-5 py-3">
                        <Avatar name={l.name} color={l.avatarColor} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12.5px] font-medium text-slate-800">{l.name}</p>
                          <p className="text-[11px] text-slate-500">{formatDate(l.fromDate, 'dd MMM')} – {formatDate(l.toDate, 'dd MMM')} · {l.days}d</p>
                        </div>
                        <Badge tone={l.status === 'approved' ? 'green' : 'amber'} size="sm">{toTitle(l.status)}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
              <AnnouncementsCard items={data.announcements} />
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <ClockCard />
              <LeaveBalancesCard balances={data.my.leaveBalances} />
            </div>
            <div className="space-y-4 lg:col-span-7">
              <TrendSection data={data.trend} title="Your attendance" subtitle="Last 14 days" />
              <WeekSchedule days={data.weekSchedule} />
              {data.my.upcomingLeave.length > 0 && (
                <SectionCard title="Upcoming leave" icon={<CalendarDays className="h-4 w-4" />} bodyClassName="p-0">
                  <div className="divide-y divide-slate-100">
                    {data.my.upcomingLeave.map((l) => (
                      <div key={l.id} className="flex items-center gap-3 px-5 py-3">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: l.color }} />
                        <div className="min-w-0 flex-1">
                          <p className="text-[12.5px] font-semibold text-slate-800">{l.leaveType} · {l.days} day{l.days === 1 ? '' : 's'}</p>
                          <p className="text-[11px] text-slate-500">{formatDate(l.fromDate, 'dd MMM')} – {formatDate(l.toDate, 'dd MMM yyyy')}</p>
                        </div>
                        <Badge tone={l.status === 'approved' ? 'green' : 'amber'} size="sm">{toTitle(l.status)}</Badge>
                      </div>
                    ))}
                  </div>
                </SectionCard>
              )}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <AnnouncementsCard items={data.announcements} />
            <HolidaysCard holidays={data.upcomingHolidays} />
            <BirthdaysCard birthdays={data.birthdays} />
          </div>
        </>
      )}
    </div>
  );
}
