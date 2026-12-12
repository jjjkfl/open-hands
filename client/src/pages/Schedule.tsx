import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock,
  Moon,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import type { Department, Shift } from '../lib/types';
import { useAuth } from '../lib/auth';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  SectionCard,
  Select,
  Table,
  Tabs,
  Textarea,
  cx,
} from '../components/ui';
import { addDaysISO, formatDate, todayISO, WEEKDAYS } from '../lib/format';

type RosterRow = {
  employeeId: number;
  employeeName: string;
  empCode: string;
  avatarColor: string;
  departmentName?: string | null;
  days: Array<{ date: string; shiftId: number; shiftName: string; shiftCode: string; color: string; startTime: string; endTime: string; isWeekOff: boolean; isHoliday: boolean }>;
};

const emptyShift = { name: '', code: '', startTime: '09:00', endTime: '18:00', breakMinutes: '45', graceMinutes: '10', weeklyOffs: [0, 6] as number[], color: '#4f46e5' };

export default function Schedule() {
  const { user } = useAuth();
  const isHR = user?.role === 'super_admin' || user?.role === 'hr_manager';
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('roster');
  const [from, setFrom] = useState(todayISO());
  const [departmentId, setDepartmentId] = useState('');
  const [shiftOpen, setShiftOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [shiftForm, setShiftForm] = useState(emptyShift);
  const [deleteShift, setDeleteShift] = useState<Shift | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assign, setAssign] = useState({ shiftId: '', effectiveFrom: todayISO(), effectiveTo: '', note: '', employeeIds: [] as number[] });
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [cell, setCell] = useState<{ employeeId: number; employeeName: string; date: string; shiftId: number } | null>(null);
  const [cellShift, setCellShift] = useState('');

  const to = addDaysISO(from, 6);
  const { data: departments } = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/departments') });
  const { data: shifts } = useQuery({ queryKey: ['shifts'], queryFn: () => api.get<Shift[]>('/shifts') });
  const { data: roster, isLoading } = useQuery({
    queryKey: ['roster', from, departmentId],
    queryFn: () => api.get<{ from: string; to: string; days: string[]; rows: RosterRow[] }>('/shifts/schedule', { from, to, departmentId: departmentId || undefined }),
  });
  const { data: assignments } = useQuery({
    queryKey: ['shift-assignments'],
    queryFn: () => api.get<Array<{ id: number; employeeName: string; shiftName: string; effectiveFrom: string; effectiveTo?: string | null; startTime: string; endTime: string; color: string }>>('/shifts/assignments'),
    enabled: tab === 'assignments',
  });
  const { data: people } = useQuery({
    queryKey: ['employee-options'],
    queryFn: () => api.get<Array<{ id: number; fullName: string; empCode: string; departmentId?: number | null }>>('/employees/options'),
    enabled: assignOpen,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['roster'] });
    queryClient.invalidateQueries({ queryKey: ['shifts'] });
    queryClient.invalidateQueries({ queryKey: ['shift-assignments'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const saveShift = useMutation({
    mutationFn: () => {
      const payload = {
        name: shiftForm.name,
        code: shiftForm.code,
        startTime: shiftForm.startTime,
        endTime: shiftForm.endTime,
        breakMinutes: Number(shiftForm.breakMinutes),
        graceMinutes: Number(shiftForm.graceMinutes),
        weeklyOffs: shiftForm.weeklyOffs,
        color: shiftForm.color,
      };
      return editingShift ? api.patch(`/shifts/${editingShift.id}`, payload) : api.post('/shifts', payload);
    },
    onSuccess: () => {
      toast.success(editingShift ? 'Shift updated' : 'Shift created');
      setShiftOpen(false);
      setEditingShift(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not save shift'),
  });

  const removeShift = useMutation({
    mutationFn: (id: number) => api.del(`/shifts/${id}`),
    onSuccess: () => {
      toast.success('Shift deleted');
      setDeleteShift(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not delete shift'),
  });

  const doAssign = useMutation({
    mutationFn: () =>
      api.post('/shifts/assign', {
        employeeIds: assign.employeeIds,
        shiftId: Number(assign.shiftId),
        effectiveFrom: assign.effectiveFrom,
        effectiveTo: assign.effectiveTo || null,
        note: assign.note || null,
      }),
    onSuccess: () => {
      toast.success(`Shift assigned to ${assign.employeeIds.length} employee(s)`);
      setAssignOpen(false);
      setAssign({ shiftId: '', effectiveFrom: todayISO(), effectiveTo: '', note: '', employeeIds: [] });
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not assign shift'),
  });

  const assignCell = useMutation({
    mutationFn: () =>
      api.post('/shifts/assign', {
        employeeIds: [cell!.employeeId],
        shiftId: Number(cellShift),
        effectiveFrom: cell!.date,
        effectiveTo: cell!.date,
        note: 'Roster change',
      }),
    onSuccess: () => {
      toast.success('Roster updated');
      setCell(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not update roster'),
  });

  const removeAssignment = useMutation({
    mutationFn: (id: number) => api.del(`/shifts/assignments/${id}`),
    onSuccess: () => {
      toast.success('Assignment removed');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not remove assignment'),
  });

  const openShift = (s?: Shift) => {
    if (s) {
      setEditingShift(s);
      setShiftForm({
        name: s.name,
        code: s.code,
        startTime: s.startTime,
        endTime: s.endTime,
        breakMinutes: String(s.breakMinutes),
        graceMinutes: String(s.graceMinutes),
        weeklyOffs: JSON.parse(s.weeklyOffs || '[0,6]'),
        color: s.color,
      });
    } else {
      setEditingShift(null);
      setShiftForm(emptyShift);
    }
    setShiftOpen(true);
  };

  const filteredPeople = useMemo(
    () => (people ?? []).filter((p) => `${p.fullName} ${p.empCode}`.toLowerCase().includes(employeeSearch.toLowerCase())),
    [people, employeeSearch]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shifts & roster"
        description="Define shift timings, weekly offs and assign employees to a weekly schedule."
        actions={
          isHR ? (
            <>
              <Button variant="secondary" onClick={() => openShift()}><Plus className="h-4 w-4" /> New shift</Button>
              <Button onClick={() => setAssignOpen(true)}><UserPlus className="h-4 w-4" /> Assign shift</Button>
            </>
          ) : undefined
        }
      />

      <div className="card overflow-hidden">
        <Tabs
          className="px-2"
          value={tab}
          onChange={setTab}
          items={[
            { key: 'roster', label: 'Weekly roster' },
            { key: 'shifts', label: 'Shift definitions', count: shifts?.length },
            { key: 'assignments', label: 'Assignments' },
          ]}
        />

        {tab === 'roster' && (
          <div>
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
                <button onClick={() => setFrom(addDaysISO(from, -7))} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><ChevronLeft className="h-4 w-4" /></button>
                <span className="px-1 text-[12.5px] font-semibold text-slate-700">{formatDate(from, 'dd MMM')} – {formatDate(to, 'dd MMM')}</span>
                <button onClick={() => setFrom(addDaysISO(from, 7))} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><ChevronRight className="h-4 w-4" /></button>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setFrom(todayISO())}>This week</Button>
              <Field label="Department" className="ml-auto w-[180px]">
                <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                  <option value="">All departments</option>
                  {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>
            {isLoading ? (
              <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-12 w-full" />)}</div>
            ) : (roster?.rows?.length ?? 0) === 0 ? (
              <EmptyState icon={<CalendarRange className="h-5 w-5" />} title="No employees in this view" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr>
                      <th className="sticky left-0 z-[2] bg-slate-50 px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">Employee</th>
                      {roster?.days.map((d) => (
                        <th key={d} className="bg-slate-50 px-2 py-3 text-center text-[11px] font-semibold text-slate-500">
                          <p className="uppercase tracking-wide">{WEEKDAYS[new Date(`${d}T00:00:00`).getDay()]}</p>
                          <p className={cx('text-[13px] font-bold', d === todayISO() ? 'text-brand-600' : 'text-slate-700')}>{d.slice(8)}</p>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {roster?.rows.map((r) => (
                      <tr key={r.employeeId} className="hover:bg-slate-50/60">
                        <td className="sticky left-0 z-[1] border-b border-slate-100 bg-white px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-semibold text-white" style={{ backgroundColor: r.avatarColor }}>
                              {r.employeeName.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-[12px] font-medium text-slate-800">{r.employeeName}</p>
                              <p className="truncate text-[10px] text-slate-400">{r.departmentName ?? '—'}</p>
                            </div>
                          </div>
                        </td>
                        {r.days.map((d) => (
                          <td key={d.date} className="border-b border-slate-100 px-1.5 py-2 text-center">
                            <button
                              disabled={!isHR}
                              onClick={() => {
                                setCell({ employeeId: r.employeeId, employeeName: r.employeeName, date: d.date, shiftId: d.shiftId });
                                setCellShift(String(d.shiftId));
                              }}
                              className={cx(
                                'mx-auto block w-full max-w-[110px] rounded-lg px-1.5 py-1.5 text-[10.5px] font-medium transition',
                                d.isHoliday ? 'bg-teal-50 text-teal-700' : d.isWeekOff ? 'bg-slate-100 text-slate-400' : 'text-white',
                                isHR && 'hover:ring-2 hover:ring-brand-300'
                              )}
                              style={!d.isHoliday && !d.isWeekOff ? { backgroundColor: d.color } : undefined}
                              title={`${d.shiftName} ${d.startTime}–${d.endTime}`}
                            >
                              <span className="block truncate">{d.isHoliday ? 'Holiday' : d.isWeekOff ? 'Week off' : d.shiftCode}</span>
                              {!d.isHoliday && !d.isWeekOff && <span className="block text-[9px] opacity-80">{d.startTime}–{d.endTime}</span>}
                            </button>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="border-t border-slate-100 px-4 py-3 text-[11px] text-slate-400">
              {isHR ? 'Click any cell to change an employee’s shift for that date.' : 'Shift assignments are managed by HR.'}
            </p>
          </div>
        )}

        {tab === 'shifts' && (
          <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {(shifts ?? []).map((s) => (
              <div key={s.id} className="group rounded-2xl border border-slate-200 p-4 transition hover:shadow-lift">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl text-white" style={{ backgroundColor: s.color }}>
                      {s.isNight ? <Moon className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
                    </span>
                    <div>
                      <p className="text-[13.5px] font-semibold text-slate-900">{s.name}</p>
                      <p className="text-[11px] text-slate-500">{s.code} · {s.startTime} – {s.endTime}</p>
                    </div>
                  </div>
                  {isHR && (
                    <div className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                      <button onClick={() => openShift(s)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><Pencil className="h-3.5 w-3.5" /></button>
                      <button onClick={() => setDeleteShift(s)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge tone="slate" size="sm">{s.breakMinutes}m break</Badge>
                  <Badge tone="slate" size="sm">{s.graceMinutes}m grace</Badge>
                  <Badge tone="blue" size="sm">{s.defaultCount ?? 0} employees</Badge>
                  {s.isNight ? <Badge tone="violet" size="sm">Night</Badge> : null}
                </div>
                <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                  Week offs: {JSON.parse(s.weeklyOffs || '[0,6]').map((o: number) => WEEKDAYS[o]).join(', ') || 'None'}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'assignments' && (
          <div className="p-4">
            {(assignments ?? []).length === 0 ? (
              <EmptyState icon={<CalendarRange className="h-5 w-5" />} title="No shift assignments" description="Assign employees to a shift for a specific period." />
            ) : (
              <Table>
                <thead><tr><th>Employee</th><th>Shift</th><th>From</th><th>To</th><th /></tr></thead>
                <tbody>
                  {(assignments ?? []).map((a) => (
                    <tr key={a.id}>
                      <td className="font-medium text-slate-800">{a.employeeName}</td>
                      <td><Badge tone="slate" size="sm"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: a.color }} /> {a.shiftName}</Badge></td>
                      <td className="text-[12.5px] text-slate-600">{formatDate(a.effectiveFrom)}</td>
                      <td className="text-[12.5px] text-slate-600">{a.effectiveTo ? formatDate(a.effectiveTo) : 'Ongoing'}</td>
                      <td className="text-right">
                        {isHR && <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => removeAssignment.mutate(a.id)}><Trash2 className="h-3.5 w-3.5" /></Button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </div>
        )}
      </div>

      {/* Shift modal */}
      <Modal
        open={shiftOpen}
        onClose={() => setShiftOpen(false)}
        title={editingShift ? 'Edit shift' : 'Create shift'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShiftOpen(false)}>Cancel</Button>
            <Button loading={saveShift.isPending} onClick={() => {
              if (!shiftForm.name.trim() || !shiftForm.code.trim()) return toast.error('Name and code are required');
              saveShift.mutate();
            }}>Save shift</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Shift name" required><Input value={shiftForm.name} onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })} placeholder="General Shift" /></Field>
            <Field label="Code" required><Input value={shiftForm.code} onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value.toUpperCase() })} placeholder="GEN" /></Field>
            <Field label="Start time" required><Input type="time" value={shiftForm.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })} /></Field>
            <Field label="End time" required hint="If end is earlier than start, the shift is treated as overnight."><Input type="time" value={shiftForm.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })} /></Field>
            <Field label="Break (minutes)"><Input type="number" value={shiftForm.breakMinutes} onChange={(e) => setShiftForm({ ...shiftForm, breakMinutes: e.target.value })} /></Field>
            <Field label="Grace period (minutes)"><Input type="number" value={shiftForm.graceMinutes} onChange={(e) => setShiftForm({ ...shiftForm, graceMinutes: e.target.value })} /></Field>
          </div>
          <Field label="Weekly offs" hint="Attendance on these days is not counted as absence.">
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((d, i) => {
                const active = shiftForm.weeklyOffs.includes(i);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setShiftForm({ ...shiftForm, weeklyOffs: active ? shiftForm.weeklyOffs.filter((x) => x !== i) : [...shiftForm.weeklyOffs, i] })}
                    className={cx('rounded-lg border px-3 py-1.5 text-[12px] font-medium transition', active ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50')}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="Colour">
            <div className="flex gap-2">
              {['#4f46e5', '#0d9488', '#c2410c', '#7c3aed', '#0369a1', '#be123c', '#15803d', '#334155'].map((c) => (
                <button key={c} type="button" onClick={() => setShiftForm({ ...shiftForm, color: c })} className={cx('h-7 w-7 rounded-full ring-offset-2', shiftForm.color === c && 'ring-2 ring-slate-900')} style={{ backgroundColor: c }} aria-label={c} />
              ))}
            </div>
          </Field>
        </div>
      </Modal>

      {/* Assign modal */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign shift"
        description="Choose employees and the period they should follow this shift."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button loading={doAssign.isPending} onClick={() => {
              if (!assign.shiftId) return toast.error('Select a shift');
              if (!assign.employeeIds.length) return toast.error('Select at least one employee');
              doAssign.mutate();
            }}>Assign shift</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Shift" required>
              <Select value={assign.shiftId} onChange={(e) => setAssign({ ...assign, shiftId: e.target.value })}>
                <option value="">Select shift</option>
                {(shifts ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.startTime}–{s.endTime})</option>)}
              </Select>
            </Field>
            <Field label="Effective from" required><Input type="date" value={assign.effectiveFrom} onChange={(e) => setAssign({ ...assign, effectiveFrom: e.target.value })} /></Field>
            <Field label="Effective to" hint="Leave blank for ongoing"><Input type="date" value={assign.effectiveTo} onChange={(e) => setAssign({ ...assign, effectiveTo: e.target.value })} /></Field>
          </div>
          <Field label={`Employees (${assign.employeeIds.length} selected)`}>
            <SearchInput value={employeeSearch} onChange={setEmployeeSearch} placeholder="Search employees…" />
            <div className="mt-2 max-h-[220px] overflow-y-auto rounded-xl border border-slate-200">
              {filteredPeople.map((p) => {
                const checked = assign.employeeIds.includes(p.id);
                return (
                  <label key={p.id} className="flex cursor-pointer items-center gap-2.5 border-b border-slate-50 px-3 py-2 last:border-0 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setAssign({ ...assign, employeeIds: checked ? assign.employeeIds.filter((id) => id !== p.id) : [...assign.employeeIds, p.id] })}
                      className="h-4 w-4 rounded border-slate-300 text-brand-600"
                    />
                    <span className="text-[12.5px] text-slate-700">{p.fullName}</span>
                    <span className="ml-auto text-[11px] text-slate-400">{p.empCode}</span>
                  </label>
                );
              })}
            </div>
          </Field>
          <Field label="Note"><Textarea value={assign.note} onChange={(e) => setAssign({ ...assign, note: e.target.value })} placeholder="Why is this shift being assigned?" /></Field>
        </div>
      </Modal>

      {/* Cell edit */}
      <Modal
        open={!!cell}
        onClose={() => setCell(null)}
        title="Change shift"
        description={cell ? `${cell.employeeName} · ${formatDate(cell.date, 'EEE, dd MMM yyyy')}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCell(null)}>Cancel</Button>
            <Button loading={assignCell.isPending} disabled={!cellShift} onClick={() => assignCell.mutate()}>Save</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Shift">
            <Select value={cellShift} onChange={(e) => setCellShift(e.target.value)}>
              {(shifts ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.startTime}–{s.endTime})</option>)}
            </Select>
          </Field>
          <Alert tone="info">This creates a one-day shift assignment for the selected date.</Alert>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteShift}
        onClose={() => setDeleteShift(null)}
        onConfirm={() => deleteShift && removeShift.mutate(deleteShift.id)}
        loading={removeShift.isPending}
        title={`Delete ${deleteShift?.name ?? 'shift'}?`}
        message="Shifts assigned to employees cannot be deleted. Reassign employees first."
        confirmLabel="Delete shift"
      />
    </div>
  );
}
