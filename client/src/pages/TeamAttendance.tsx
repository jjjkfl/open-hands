import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, Clock, Download, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, downloadFile } from '../lib/api';
import type { AttendanceDay, Department } from '../lib/types';
import { useAuth } from '../lib/auth';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  SectionCard,
  Select,
  StatCard,
  StatusBadge,
  Table,
  TableSkeleton,
  Textarea,
  cx,
} from '../components/ui';
import { formatDate, formatMinutes, formatTime, formatTime24, todayISO, toTitle } from '../lib/format';

type RegisterResponse = {
  date: string;
  holiday: { name: string } | null;
  rows: AttendanceDay[];
  summary: { total: number; present: number; absent: number; late: number; onLeave: number; notMarked: number; weekOff: number; holiday: number };
};

export default function TeamAttendance() {
  const { user } = useAuth();
  const isHR = user?.role === 'super_admin' || user?.role === 'hr_manager';
  const queryClient = useQueryClient();
  const [date, setDate] = useState(todayISO());
  const [departmentId, setDepartmentId] = useState('');
  const [search, setSearch] = useState('');
  const [markRow, setMarkRow] = useState<AttendanceDay | null>(null);
  const [markForm, setMarkForm] = useState({ status: 'present', clockIn: '', clockOut: '', note: '' });
  const [markErrors, setMarkErrors] = useState<Record<string, string>>({});

  const { data: departments } = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/departments') });
  const { data, isLoading } = useQuery({
    queryKey: ['register', date, departmentId],
    queryFn: () => api.get<RegisterResponse>('/attendance/register', { date, departmentId: departmentId || undefined }),
  });

  const mark = useMutation({
    mutationFn: () =>
      api.post('/attendance/mark', {
        employeeId: markRow?.employeeId,
        date,
        status: markForm.status,
        clockIn: markForm.clockIn || null,
        clockOut: markForm.clockOut || null,
        note: markForm.note || null,
      }),
    onSuccess: () => {
      toast.success('Attendance updated');
      setMarkRow(null);
      setMarkErrors({});
      queryClient.invalidateQueries({ queryKey: ['register'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (e) => {
      if (e instanceof ApiError) {
        setMarkErrors(e.fieldErrors);
        toast.error(e.message);
      }
    },
  });

  const rows = (data?.rows ?? []).filter((r) =>
    search.trim()
      ? r.employeeName?.toLowerCase().includes(search.toLowerCase()) || r.empCode?.toLowerCase().includes(search.toLowerCase())
      : true
  );

  const openMark = (row: AttendanceDay) => {
    setMarkRow(row);
    setMarkForm({
      status: row.status === 'working' || row.displayStatus === 'not_marked' ? 'present' : row.status,
      clockIn: row.clockIn ? formatTime24(row.clockIn) : '',
      clockOut: row.clockOut ? formatTime24(row.clockOut) : '',
      note: row.note ?? '',
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team attendance"
        description="Daily attendance register for your team. HR can regularise entries directly."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={async () => {
                try {
                  await downloadFile(`/attendance/export?from=${date}&to=${date}${departmentId ? `&departmentId=${departmentId}` : ''}`, `attendance-${date}.csv`);
                  toast.success('Register exported');
                } catch (e) {
                  toast.error(e instanceof ApiError ? e.message : 'Export failed');
                }
              }}
            >
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Present" value={data?.summary.present ?? 0} icon={<CheckCircle2 className="h-4 w-4" />} tone="green" hint={`of ${data?.summary.total ?? 0} employees`} />
        <StatCard label="Late" value={data?.summary.late ?? 0} icon={<Clock className="h-4 w-4" />} tone="amber" hint="Arrived after grace period" />
        <StatCard label="On leave" value={data?.summary.onLeave ?? 0} icon={<CalendarDays className="h-4 w-4" />} tone="violet" hint={`${data?.summary.absent ?? 0} absent`} />
        <StatCard label="Not marked" value={data?.summary.notMarked ?? 0} icon={<Users className="h-4 w-4" />} tone="slate" hint={data?.holiday ? `Holiday: ${data.holiday.name}` : `${data?.summary.weekOff ?? 0} on weekly off`} />
      </div>

      <SectionCard bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <Field label="Date" className="w-[160px]">
            <Input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Department" className="w-[190px]">
            <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">All departments</option>
              {(departments ?? []).map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
          </Field>
          <SearchInput value={search} onChange={setSearch} placeholder="Search employee…" className="w-full sm:ml-auto sm:w-[240px]" />
        </div>

        {isLoading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Users className="h-5 w-5" />} title="No employees found" description="Try a different date, department or search term." />
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Department</th>
                <th>Shift</th>
                <th>Clock in</th>
                <th>Clock out</th>
                <th>Worked</th>
                <th>Late</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.employeeId}>
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar name={r.employeeName} color={r.avatarColor} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-slate-800">{r.employeeName}</p>
                        <p className="text-[11px] text-slate-400">{r.empCode}</p>
                      </div>
                    </div>
                  </td>
                  <td className="text-[12.5px] text-slate-600">{r.departmentName ?? '—'}</td>
                  <td className="text-[12px] text-slate-500">
                    {r.shiftName ?? '—'}
                    {r.shiftStart && <p className="text-[10.5px] text-slate-400">{r.shiftStart}–{r.shiftEnd}</p>}
                  </td>
                  <td className="tabular-nums text-[12.5px] text-slate-700">{r.clockIn ? formatTime(r.clockIn) : '—'}</td>
                  <td className="tabular-nums text-[12.5px] text-slate-700">{r.clockOut ? formatTime(r.clockOut) : r.clockIn ? <span className="text-emerald-600">Working</span> : '—'}</td>
                  <td className="tabular-nums text-[12.5px] font-medium text-slate-800">{r.workedMinutes ? formatMinutes(r.workedMinutes) : '—'}</td>
                  <td>{r.lateMinutes ? <Badge tone="amber" size="sm">{r.lateMinutes}m</Badge> : <span className="text-[12px] text-slate-300">—</span>}</td>
                  <td><StatusBadge status={r.displayStatus ?? r.status} size="sm" /></td>
                  <td className="text-right">
                    {isHR ? (
                      <Button size="sm" variant="secondary" onClick={() => openMark(r)}>Mark</Button>
                    ) : (
                      <span className="text-[11px] text-slate-400">{r.note ?? '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </SectionCard>

      <Modal
        open={!!markRow}
        onClose={() => setMarkRow(null)}
        title={`Mark attendance — ${markRow?.employeeName ?? ''}`}
        description={`${formatDate(date, 'EEEE, dd MMMM yyyy')} · ${markRow?.empCode ?? ''}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setMarkRow(null)}>Cancel</Button>
            <Button onClick={() => mark.mutate()} loading={mark.isPending}>Save attendance</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status" required error={markErrors.status}>
              <Select value={markForm.status} onChange={(e) => setMarkForm({ ...markForm, status: e.target.value })}>
                {['present', 'absent', 'half_day', 'on_leave', 'week_off', 'holiday', 'wfh'].map((s) => (
                  <option key={s} value={s}>{toTitle(s)}</option>
                ))}
              </Select>
            </Field>
            <Field label="Shift" hint={markRow?.shiftName ?? '—'}>
              <Input value={`${markRow?.shiftStart ?? ''} – ${markRow?.shiftEnd ?? ''}`} disabled />
            </Field>
            <Field label="Clock in" error={markErrors.clockIn}>
              <Input type="time" value={markForm.clockIn} onChange={(e) => setMarkForm({ ...markForm, clockIn: e.target.value })} />
            </Field>
            <Field label="Clock out" error={markErrors.clockOut}>
              <Input type="time" value={markForm.clockOut} onChange={(e) => setMarkForm({ ...markForm, clockOut: e.target.value })} />
            </Field>
          </div>
          <Field label="Note" hint="Visible to the employee in their attendance log.">
            <Textarea value={markForm.note} onChange={(e) => setMarkForm({ ...markForm, note: e.target.value })} placeholder="Reason for the manual entry…" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
