import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  Download,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Clock,
  Timer,
  Award,
  Building2,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, downloadFile } from '../lib/api';
import type { Department } from '../lib/types';
import { useAuth } from '../lib/auth';
import { DonutChart, HorizontalBars, TrendChart } from '../components/charts';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Progress,
  SectionCard,
  Select,
  Skeleton,
  StatCard,
  Table,
  Tabs,
  cx,
} from '../components/ui';
import { addDaysISO, formatDate, formatMinutes, monthLabel, percent, todayISO, toTitle } from '../lib/format';

type Overview = {
  from: string;
  to: string;
  totals: {
    present: number; absent: number; halfDay: number; onLeave: number; late: number; workingDays: number;
    workedMinutes: number; overtimeMinutes: number; lateMinutes: number; attendanceRate: number | null; avgMinutes: number;
  };
  byDepartment: Array<{ id: number; name: string; headcount: number; present: number; absent: number; halfDay: number; onLeave: number; late: number; attendanceRate: number | null; avgMinutes: number; workedMinutes: number }>;
  trend: Array<{ date: string; present: number; absent: number; onLeave: number; late: number }>;
  topLate: Array<{ id: number; name: string; avatarColor: string; departmentName: string; lateDays: number; minutes: number }>;
  overtimeLeaders: Array<{ id: number; name: string; avatarColor: string; departmentName: string; minutes: number }>;
  statusDistribution: Array<{ status: string; value: number }>;
};

type Headcount = {
  total: number;
  byDepartment: Array<{ name: string; value: number }>;
  byType: Array<{ name: string; value: number }>;
  byMode: Array<{ name: string; value: number }>;
  byGender: Array<{ name: string; value: number }>;
  joiners: Array<{ month: string; count: number }>;
  exits: Array<{ month: string; count: number }>;
  tenure: Array<{ name: string; value: number }>;
};

type LeaveStats = {
  byType: Array<{ name: string; color: string; code: string; requests: number; days: number }>;
  byMonth: Array<{ month: string; days: number }>;
  byDepartment: Array<{ name: string; days: number }>;
};

const PRESETS = [
  { key: '7', label: '7 days', days: 7 },
  { key: '30', label: '30 days', days: 30 },
  { key: '90', label: '90 days', days: 90 },
  { key: 'month', label: 'This month', days: 0 },
];

export default function Reports() {
  const { user } = useAuth();
  const isHR = user?.role === 'super_admin' || user?.role === 'hr_manager';
  const [tab, setTab] = useState('attendance');
  const [from, setFrom] = useState(addDaysISO(todayISO(), -29));
  const [to, setTo] = useState(todayISO());
  const [preset, setPreset] = useState('30');
  const [departmentId, setDepartmentId] = useState('');

  const { data: departments } = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/departments') });
  const { data: overview, isLoading } = useQuery({
    queryKey: ['report-overview', from, to, departmentId],
    queryFn: () => api.get<Overview>('/reports/overview', { from, to, departmentId: departmentId || undefined }),
    enabled: tab === 'attendance',
  });
  const { data: headcount, isLoading: hcLoading } = useQuery({
    queryKey: ['report-headcount'],
    queryFn: () => api.get<Headcount>('/reports/headcount'),
    enabled: tab === 'headcount',
  });
  const { data: leaveStats, isLoading: leaveLoading } = useQuery({
    queryKey: ['leave-stats'],
    queryFn: () => api.get<LeaveStats>('/leave/stats'),
    enabled: tab === 'leave',
  });

  const applyPreset = (p: typeof PRESETS[number]) => {
    setPreset(p.key);
    const end = todayISO();
    if (p.key === 'month') {
      setFrom(`${end.slice(0, 7)}-01`);
    } else {
      setFrom(addDaysISO(end, -(p.days - 1)));
    }
    setTo(end);
  };

  const exportCsv = async (kind: 'attendance' | 'employees') => {
    try {
      if (kind === 'attendance') {
        await downloadFile(`/attendance/export?from=${from}&to=${to}${departmentId ? `&departmentId=${departmentId}` : ''}`, `attendance-${from}-to-${to}.csv`);
      } else {
        await downloadFile('/reports/employees/export', 'employees.csv');
      }
      toast.success('Report exported');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Export failed');
    }
  };

  const trendData = useMemo(() => overview?.trend ?? [], [overview]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & analytics"
        description="Attendance, headcount and leave insights to run your people operations."
        actions={
          <>
            <Button variant="secondary" onClick={() => exportCsv('attendance')}><Download className="h-4 w-4" /> Attendance CSV</Button>
            {isHR && <Button variant="secondary" onClick={() => exportCsv('employees')}><Download className="h-4 w-4" /> Employee CSV</Button>}
          </>
        }
      />

      <div className="card overflow-hidden">
        <Tabs
          className="px-2"
          value={tab}
          onChange={setTab}
          items={[
            { key: 'attendance', label: 'Attendance' },
            { key: 'headcount', label: 'Headcount' },
            { key: 'leave', label: 'Leave' },
          ]}
        />

        {tab === 'attendance' && (
          <div className="space-y-5 p-4 sm:p-5">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.key}
                    onClick={() => applyPreset(p)}
                    className={cx('rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition', preset === p.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <Field label="From" className="w-[150px]"><Input type="date" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setPreset('custom'); }} /></Field>
              <Field label="To" className="w-[150px]"><Input type="date" value={to} min={from} max={todayISO()} onChange={(e) => { setTo(e.target.value); setPreset('custom'); }} /></Field>
              <Field label="Department" className="w-[180px]">
                <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                  <option value="">All departments</option>
                  {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>

            {isLoading || !overview ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <StatCard label="Attendance rate" value={percent(overview.totals.attendanceRate)} icon={<TrendingUp className="h-4 w-4" />} tone="green" hint={`${overview.totals.present} present days`} />
                  <StatCard label="Absent days" value={overview.totals.absent} icon={<UserX className="h-4 w-4" />} tone="red" hint={`${overview.totals.onLeave} leave days`} />
                  <StatCard label="Late arrivals" value={overview.totals.late} icon={<Clock className="h-4 w-4" />} tone="amber" hint={`${formatMinutes(overview.totals.lateMinutes)} total`} />
                  <StatCard label="Avg. hours / day" value={formatMinutes(overview.totals.avgMinutes)} icon={<Timer className="h-4 w-4" />} tone="brand" hint={`${formatMinutes(overview.totals.overtimeMinutes)} overtime`} />
                </div>

                <div className="grid gap-4 lg:grid-cols-3">
                  <SectionCard title="Attendance trend" description={`${formatDate(overview.from)} – ${formatDate(overview.to)}`} className="lg:col-span-2">
                    <TrendChart data={trendData as unknown as Array<Record<string, unknown>>} height={240} />
                  </SectionCard>
                  <SectionCard title="Status split" description="Across the selected period">
                    <DonutChart
                      height={180}
                      centerLabel="records"
                      centerValue={overview.totals.present + overview.totals.absent + overview.totals.halfDay + overview.totals.onLeave}
                      data={[
                        { name: 'Present', value: overview.totals.present, color: '#4f46e5' },
                        { name: 'Absent', value: overview.totals.absent, color: '#f43f5e' },
                        { name: 'Half day', value: overview.totals.halfDay, color: '#0ea5e9' },
                        { name: 'On leave', value: overview.totals.onLeave, color: '#8b5cf6' },
                      ]}
                    />
                    <div className="mt-2 space-y-1.5">
                      {[
                        ['Present', overview.totals.present, '#4f46e5'],
                        ['Absent', overview.totals.absent, '#f43f5e'],
                        ['Half day', overview.totals.halfDay, '#0ea5e9'],
                        ['On leave', overview.totals.onLeave, '#8b5cf6'],
                      ].map(([label, value, color]) => (
                        <div key={String(label)} className="flex items-center gap-2 text-[11.5px]">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: String(color) }} />
                          <span className="flex-1 text-slate-500">{label}</span>
                          <span className="font-semibold text-slate-800">{value as number}</span>
                        </div>
                      ))}
                    </div>
                  </SectionCard>
                </div>

                <SectionCard title="Department performance" description="Attendance rate by department" bodyClassName="p-0">
                  <Table>
                    <thead><tr><th>Department</th><th>Headcount</th><th>Present</th><th>Absent</th><th>Late</th><th>Avg. hours</th><th className="w-[160px]">Rate</th></tr></thead>
                    <tbody>
                      {overview.byDepartment.map((d) => (
                        <tr key={d.id ?? d.name}>
                          <td className="font-medium text-slate-800">{d.name}</td>
                          <td className="text-[12.5px]">{d.headcount}</td>
                          <td className="text-[12.5px] text-emerald-700">{d.present}</td>
                          <td className="text-[12.5px] text-rose-600">{d.absent}</td>
                          <td className="text-[12.5px] text-amber-600">{d.late}</td>
                          <td className="text-[12.5px]">{formatMinutes(d.avgMinutes)}</td>
                          <td>
                            <div className="flex items-center gap-2">
                              <Progress value={d.attendanceRate ?? 0} tone={(d.attendanceRate ?? 0) >= 90 ? 'green' : (d.attendanceRate ?? 0) >= 75 ? 'amber' : 'red'} className="flex-1" />
                              <span className="w-10 text-right text-[11.5px] font-medium text-slate-600">{d.attendanceRate ?? '—'}%</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </SectionCard>

                <div className="grid gap-4 md:grid-cols-2">
                  <SectionCard title="Most late arrivals" icon={<Clock className="h-4 w-4" />} bodyClassName="p-0">
                    {overview.topLate.length === 0 ? (
                      <EmptyState compact title="No late arrivals" description="Great punctuality across the team." />
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {overview.topLate.map((p) => (
                          <div key={p.id} className="flex items-center gap-3 px-5 py-2.5">
                            <Avatar name={p.name} color={p.avatarColor} size="sm" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[12.5px] font-medium text-slate-800">{p.name}</p>
                              <p className="text-[10.5px] text-slate-500">{p.departmentName} · {p.lateDays} late days</p>
                            </div>
                            <Badge tone="amber" size="sm">{formatMinutes(p.minutes)}</Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </SectionCard>
                  <SectionCard title="Overtime leaders" icon={<Award className="h-4 w-4" />} bodyClassName="p-0">
                    {overview.overtimeLeaders.length === 0 ? (
                      <EmptyState compact title="No overtime recorded" />
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {overview.overtimeLeaders.map((p) => (
                          <div key={p.id} className="flex items-center gap-3 px-5 py-2.5">
                            <Avatar name={p.name} color={p.avatarColor} size="sm" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[12.5px] font-medium text-slate-800">{p.name}</p>
                              <p className="text-[10.5px] text-slate-500">{p.departmentName}</p>
                            </div>
                            <Badge tone="violet" size="sm">{formatMinutes(p.minutes)}</Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </SectionCard>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'headcount' && (
          <div className="space-y-5 p-4 sm:p-5">
            {hcLoading || !headcount ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <StatCard label="Active headcount" value={headcount.total} icon={<Users className="h-4 w-4" />} tone="brand" />
                  <StatCard label="Departments" value={headcount.byDepartment.filter((d) => d.value > 0).length} icon={<Building2 className="h-4 w-4" />} tone="violet" />
                  <StatCard label="Remote / hybrid" value={headcount.byMode.filter((m) => m.name !== 'office').reduce((s, m) => s + m.value, 0)} icon={<UserCheck className="h-4 w-4" />} tone="green" />
                  <StatCard label="Joined last 12 months" value={headcount.joiners.reduce((s, j) => s + j.count, 0)} icon={<UserPlus className="h-4 w-4" />} tone="amber" />
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <SectionCard title="Headcount by department">
                    <HorizontalBars data={headcount.byDepartment.filter((d) => d.value > 0)} height={Math.max(180, headcount.byDepartment.filter((d) => d.value > 0).length * 30)} />
                  </SectionCard>
                  <SectionCard title="Work mode">
                    <DonutChart
                      height={200}
                      centerLabel="employees"
                      centerValue={headcount.total}
                      data={headcount.byMode.map((m, i) => ({ name: toTitle(m.name), value: m.value, color: ['#4f46e5', '#0d9488', '#f59e0b'][i] }))}
                    />
                    <div className="mt-2 flex flex-wrap justify-center gap-4">
                      {headcount.byMode.map((m, i) => (
                        <span key={m.name} className="flex items-center gap-1.5 text-[11.5px] text-slate-500">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ['#4f46e5', '#0d9488', '#f59e0b'][i] }} />
                          {toTitle(m.name)} · {m.value}
                        </span>
                      ))}
                    </div>
                  </SectionCard>
                  <SectionCard title="Employment type">
                    <HorizontalBars data={headcount.byType.map((t) => ({ name: toTitle(t.name), value: t.value }))} height={180} color="#0d9488" />
                  </SectionCard>
                  <SectionCard title="Tenure distribution">
                    <HorizontalBars data={headcount.tenure} height={180} color="#8b5cf6" />
                  </SectionCard>
                </div>
                <SectionCard title="Joiners & exits" description="Last 12 months" bodyClassName="p-0">
                  <Table>
                    <thead><tr><th>Month</th><th>New joiners</th><th>Exits</th><th>Net</th></tr></thead>
                    <tbody>
                      {[...new Set([...headcount.joiners.map((j) => j.month), ...headcount.exits.map((e) => e.month)])].sort().map((m) => {
                        const j = headcount.joiners.find((x) => x.month === m)?.count ?? 0;
                        const e = headcount.exits.find((x) => x.month === m)?.count ?? 0;
                        return (
                          <tr key={m}>
                            <td className="font-medium text-slate-800">{monthLabel(m)}</td>
                            <td className="text-[12.5px] text-emerald-700">+{j}</td>
                            <td className="text-[12.5px] text-rose-600">-{e}</td>
                            <td className={cx('text-[12.5px] font-medium', j - e >= 0 ? 'text-emerald-700' : 'text-rose-600')}>{j - e >= 0 ? '+' : ''}{j - e}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                </SectionCard>
              </>
            )}
          </div>
        )}

        {tab === 'leave' && (
          <div className="space-y-5 p-4 sm:p-5">
            {leaveLoading || !leaveStats ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <>
                <div className="grid gap-4 lg:grid-cols-2">
                  <SectionCard title="Leave by type" description="Approved days this year">
                    <HorizontalBars data={leaveStats.byType.map((t) => ({ name: t.name, value: t.days }))} height={Math.max(180, leaveStats.byType.length * 34)} color="#8b5cf6" valueFormatter={(v) => `${v} days`} />
                  </SectionCard>
                  <SectionCard title="Leave by month" description="Approved days this year">
                    <HorizontalBars data={leaveStats.byMonth.map((m) => ({ name: formatDate(`${new Date().getFullYear()}-${m.month}-01`, 'MMM'), value: m.days }))} height={240} color="#0ea5e9" valueFormatter={(v) => `${v} days`} />
                  </SectionCard>
                </div>
                <SectionCard title="Leave by department" bodyClassName="p-0">
                  <Table>
                    <thead><tr><th>Department</th><th>Approved days</th><th className="w-[200px]">Share</th></tr></thead>
                    <tbody>
                      {leaveStats.byDepartment.map((d) => {
                        const total = leaveStats.byDepartment.reduce((s, x) => s + x.days, 0) || 1;
                        return (
                          <tr key={d.name}>
                            <td className="font-medium text-slate-800">{d.name ?? 'Unassigned'}</td>
                            <td className="text-[12.5px]">{d.days}</td>
                            <td>
                              <div className="flex items-center gap-2">
                                <Progress value={(d.days / total) * 100} tone="violet" className="flex-1" />
                                <span className="w-10 text-right text-[11.5px] text-slate-500">{Math.round((d.days / total) * 100)}%</span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                </SectionCard>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {leaveStats.byType.map((t) => (
                    <div key={t.code} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                        <p className="text-[13px] font-semibold text-slate-800">{t.name}</p>
                      </div>
                      <div className="mt-2 flex items-end justify-between">
                        <p className="font-display text-2xl font-semibold text-slate-900">{t.days}</p>
                        <p className="text-[11px] text-slate-500">{t.requests} requests</p>
                      </div>
                      <p className="mt-1 text-[10.5px] uppercase tracking-wide text-slate-400">approved days</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
