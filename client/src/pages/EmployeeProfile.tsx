import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Banknote,
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  KeyRound,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
  UserMinus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, downloadFile } from '../lib/api';
import type { AttendanceDay, AttendanceSummary, Department, Employee, LeaveBalance, LeaveRequest, Shift } from '../lib/types';
import { useAuth } from '../lib/auth';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  InfoRow,
  Input,
  LeaveStatusBadge,
  Modal,
  SectionCard,
  Select,
  Skeleton,
  StatCard,
  StatusBadge,
  Table,
  Tabs,
  Textarea,
  Toggle,
  cx,
} from '../components/ui';
import {
  EMPLOYMENT_TYPE_LABELS,
  STATUS_LABELS,
  WORK_MODE_LABELS,
  currentMonth,
  formatDate,
  formatMinutes,
  formatTime,
  monthLabel,
  todayISO,
  toTitle,
} from '../lib/format';

type ProfileResponse = {
  employee: Employee;
  documents: Array<{ id: number; name: string; category: string; fileName: string; mime: string; size: number; createdAt: string }>;
  onboardingTasks: Array<{ id: number; title: string; category: string; dueDate?: string | null; status: string; completedAt?: string | null }>;
  directReports: Employee[];
  shiftHistory: Array<{ id: number; shiftName: string; effectiveFrom: string; effectiveTo?: string | null }>;
  recentAttendance: AttendanceDay[];
  recentLeave: LeaveRequest[];
  leaveBalances: LeaveBalance[];
  attendanceSummary: AttendanceSummary | null;
  canEdit: boolean;
  isSelf: boolean;
  limited?: boolean;
};

const statusTone: Record<string, 'green' | 'amber' | 'blue' | 'slate'> = {
  active: 'green',
  probation: 'amber',
  notice_period: 'blue',
  terminated: 'slate',
};

const emptyEdit = {
  firstName: '', lastName: '', email: '', personalEmail: '', phone: '', dob: '', gender: '', maritalStatus: '', bloodGroup: '',
  addressLine1: '', city: '', state: '', pincode: '', emergencyName: '', emergencyRelation: '', emergencyPhone: '',
  departmentId: '', designationId: '', managerId: '', defaultShiftId: '', employmentType: 'full_time', workMode: 'office',
  workLocation: '', ctc: '', joinDate: '', probationEndDate: '', status: 'active', bankName: '', bankAccount: '', ifsc: '',
  pan: '', aadhaar: '', uan: '', noticePeriodDays: '', bio: '', role: 'employee',
};

export default function EmployeeProfile() {
  const { id } = useParams();
  const empId = Number(id);
  const { user } = useAuth();
  const isHR = user?.role === 'super_admin' || user?.role === 'hr_manager';
  const isSuperAdmin = user?.role === 'super_admin';
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [edit, setEdit] = useState<Record<string, string>>(emptyEdit);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [exitForm, setExitForm] = useState({ exitDate: todayISO(), exitReason: '', status: 'terminated' });
  const [resetOpen, setResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [docOpen, setDocOpen] = useState(false);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docName, setDocName] = useState('');
  const [docCategory, setDocCategory] = useState('documentation');
  const [deleteDoc, setDeleteDoc] = useState<number | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [month, setMonth] = useState(currentMonth());
  const fileRef = useRef<HTMLInputElement>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['employee', empId],
    queryFn: () => api.get<ProfileResponse>(`/employees/${empId}`),
    enabled: !!empId,
  });
  const { data: departments } = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/departments'), enabled: editOpen });
  const { data: shifts } = useQuery({ queryKey: ['shifts'], queryFn: () => api.get<Shift[]>('/shifts'), enabled: editOpen });
  const { data: designations } = useQuery({
    queryKey: ['designations'],
    queryFn: () => api.get<Array<{ id: number; title: string; departmentId?: number | null }>>('/departments/designations'),
    enabled: editOpen,
  });
  const { data: people } = useQuery({
    queryKey: ['employee-options'],
    queryFn: () => api.get<Array<{ id: number; fullName: string; empCode: string }>>('/employees/options'),
    enabled: editOpen,
  });
  const { data: attendance } = useQuery({
    queryKey: ['employee-attendance', empId, month],
    queryFn: () => api.get<{ days: AttendanceDay[]; summary: AttendanceSummary }>(`/attendance/employee/${empId}`, { month }),
    enabled: !!empId && tab === 'attendance' && !data?.limited,
  });

  const employee = data?.employee;
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['employee', empId] });
    queryClient.invalidateQueries({ queryKey: ['employees'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const openEdit = () => {
    if (!employee) return;
    setEdit({
      ...emptyEdit,
      firstName: employee.firstName ?? '',
      lastName: employee.lastName ?? '',
      email: employee.email ?? '',
      personalEmail: (employee.personalEmail as string) ?? '',
      phone: employee.phone ?? '',
      dob: (employee.dob as string) ?? '',
      gender: (employee.gender as string) ?? '',
      maritalStatus: (employee.maritalStatus as string) ?? '',
      bloodGroup: (employee.bloodGroup as string) ?? '',
      addressLine1: (employee.addressLine1 as string) ?? '',
      city: (employee.city as string) ?? '',
      state: (employee.state as string) ?? '',
      pincode: (employee.pincode as string) ?? '',
      emergencyName: (employee.emergencyName as string) ?? '',
      emergencyRelation: (employee.emergencyRelation as string) ?? '',
      emergencyPhone: (employee.emergencyPhone as string) ?? '',
      departmentId: employee.departmentId ? String(employee.departmentId) : '',
      designationId: employee.designationId ? String(employee.designationId) : '',
      managerId: employee.managerId ? String(employee.managerId) : '',
      defaultShiftId: employee.defaultShiftId ? String(employee.defaultShiftId) : '',
      employmentType: employee.employmentType ?? 'full_time',
      workMode: employee.workMode ?? 'office',
      workLocation: (employee.workLocation as string) ?? '',
      ctc: employee.ctc ? String(employee.ctc) : '',
      joinDate: employee.joinDate ?? '',
      probationEndDate: (employee.probationEndDate as string) ?? '',
      status: employee.status ?? 'active',
      bankName: (employee.bankName as string) ?? '',
      bankAccount: (employee.bankAccount as string) ?? '',
      ifsc: (employee.ifsc as string) ?? '',
      pan: (employee.pan as string) ?? '',
      aadhaar: (employee.aadhaar as string) ?? '',
      uan: (employee.uan as string) ?? '',
      noticePeriodDays: employee.noticePeriodDays ? String(employee.noticePeriodDays) : '',
      bio: (employee.bio as string) ?? '',
      role: (employee.userRole as string) ?? 'employee',
    });
    setErrors({});
    setEditOpen(true);
  };

  const saveEdit = async () => {
    const payload: Record<string, unknown> = {};
    const numeric = ['departmentId', 'designationId', 'managerId', 'defaultShiftId', 'ctc', 'noticePeriodDays'];
    for (const [k, v] of Object.entries(edit)) {
      if (v === '') payload[k] = null;
      else payload[k] = numeric.includes(k) ? Number(v) : v;
    }
    setSaving(true);
    setErrors({});
    try {
      await api.patch(`/employees/${empId}`, payload);
      toast.success('Profile updated');
      setEditOpen(false);
      invalidate();
    } catch (e) {
      if (e instanceof ApiError) {
        setErrors(e.fieldErrors);
        toast.error(e.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const offboard = useMutation({
    mutationFn: () => api.post(`/employees/${empId}/exit`, exitForm),
    onSuccess: () => {
      toast.success('Employee offboarded');
      setExitOpen(false);
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not offboard'),
  });

  const resetPassword = useMutation({
    mutationFn: () => api.post(`/employees/${empId}/reset-password`, { newPassword }),
    onSuccess: () => {
      toast.success('Password reset. The employee must change it at next sign-in.');
      setResetOpen(false);
      setNewPassword('');
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not reset password'),
  });

  const uploadDoc = useMutation({
    mutationFn: async () => {
      if (!docFile) throw new ApiError(422, 'Choose a file');
      const fd = new FormData();
      fd.append('file', docFile);
      fd.append('name', docName || docFile.name);
      fd.append('category', docCategory);
      return api.upload(`/employees/${empId}/documents`, fd);
    },
    onSuccess: () => {
      toast.success('Document uploaded');
      setDocOpen(false);
      setDocFile(null);
      setDocName('');
      if (fileRef.current) fileRef.current.value = '';
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Upload failed'),
  });

  const removeDoc = useMutation({
    mutationFn: (docId: number) => api.del(`/employees/${empId}/documents/${docId}`),
    onSuccess: () => {
      toast.success('Document deleted');
      setDeleteDoc(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Delete failed'),
  });

  const toggleTask = useMutation({
    mutationFn: ({ taskId, status }: { taskId: number; status: string }) => api.patch(`/employees/${empId}/onboarding-tasks/${taskId}`, { status }),
    onSuccess: () => invalidate(),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not update task'),
  });

  const addTask = useMutation({
    mutationFn: () => api.post(`/employees/${empId}/onboarding-tasks`, { title: taskTitle, category: 'general' }),
    onSuccess: () => {
      toast.success('Task added');
      setTaskTitle('');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not add task'),
  });

  const canEditProfile = data?.canEdit || data?.isSelf;
  const tabs = useMemo(
    () => [
      { key: 'overview', label: 'Overview' },
      ...(!data?.limited ? [{ key: 'attendance', label: 'Attendance' }] : []),
      ...(!data?.limited ? [{ key: 'leave', label: 'Leave' }] : []),
      { key: 'documents', label: 'Documents', count: data?.documents.length },
      ...(isHR || data?.isSelf ? [{ key: 'onboarding', label: 'Onboarding', count: data?.onboardingTasks.filter((t) => t.status === 'pending').length }] : []),
    ],
    [data, isHR]
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error || !employee) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-5 w-5" />}
        title="Employee not found"
        description="This record may have been removed or you may not have access."
        action={<Button variant="secondary" onClick={() => navigate('/employees')}>Back to directory</Button>}
      />
    );
  }

  const completedTasks = data?.onboardingTasks.filter((t) => t.status === 'completed').length ?? 0;
  const totalTasks = data?.onboardingTasks.length ?? 0;

  return (
    <div className="space-y-5">
      <button onClick={() => navigate('/employees')} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to directory
      </button>

      <div className="card overflow-hidden">
        <div className="h-20 bg-gradient-to-r from-ink-900 via-ink-800 to-brand-800" />
        <div className="px-5 pb-5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <Avatar name={employee.fullName} color={employee.avatarColor} size="xl" className="-mt-8 ring-4 ring-white" />
              <div className="pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-[22px] font-semibold text-slate-900">{employee.fullName}</h1>
                  <Badge tone={statusTone[employee.status] ?? 'slate'} dot>{STATUS_LABELS[employee.status] ?? toTitle(employee.status)}</Badge>
                  {employee.userRole && employee.userRole !== 'employee' && <Badge tone="violet" size="sm">{toTitle(employee.userRole)}</Badge>}
                </div>
                <p className="mt-0.5 text-[13px] text-slate-600">
                  {employee.designationTitle ?? '—'} · {employee.departmentName ?? '—'}
                </p>
                <p className="mt-0.5 text-[11.5px] text-slate-400">
                  {employee.empCode} · Joined {formatDate(employee.joinDate, 'dd MMM yyyy')}
                  {employee.managerName ? ` · Reports to ${employee.managerName}` : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-3">
              {canEditProfile && <Button variant="secondary" size="sm" onClick={openEdit}><Pencil className="h-3.5 w-3.5" /> Edit profile</Button>}
              {isHR && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => setResetOpen(true)}><KeyRound className="h-3.5 w-3.5" /> Reset password</Button>
                  {employee.status !== 'terminated' && (
                    <Button variant="secondary" size="sm" onClick={() => setExitOpen(true)}><UserMinus className="h-3.5 w-3.5" /> Offboard</Button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[12px] text-slate-500">
            <span className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-slate-400" /> {employee.email}</span>
            {employee.phone && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 text-slate-400" /> {employee.phone}</span>}
            <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-slate-400" /> {employee.workLocation ?? employee.city ?? '—'}</span>
            <span className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-slate-400" /> {WORK_MODE_LABELS[employee.workMode] ?? toTitle(employee.workMode)}</span>
            <span className="flex items-center gap-1.5"><Briefcase className="h-3.5 w-3.5 text-slate-400" /> {EMPLOYMENT_TYPE_LABELS[employee.employmentType] ?? toTitle(employee.employmentType)}</span>
          </div>
        </div>
      </div>

      {data?.limited && (
        <Alert tone="info">
          You're viewing the company directory profile. Contact details and HR records are visible only to the employee and HR.
        </Alert>
      )}

      <Tabs items={tabs} value={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <SectionCard title="Job information" icon={<Briefcase className="h-4 w-4" />}>
              <div className="grid gap-x-8 sm:grid-cols-2">
                <div className="divide-y divide-slate-100">
                  <InfoRow label="Employee code" value={employee.empCode} />
                  <InfoRow label="Department" value={employee.departmentName} />
                  <InfoRow label="Designation" value={employee.designationTitle} />
                  <InfoRow label="Reporting manager" value={employee.managerName} />
                  <InfoRow label="Default shift" value={employee.shiftName} />
                </div>
                <div className="divide-y divide-slate-100">
                  <InfoRow label="Joining date" value={formatDate(employee.joinDate)} />
                  <InfoRow label="Probation ends" value={formatDate(employee.probationEndDate)} />
                  <InfoRow label="Employment type" value={EMPLOYMENT_TYPE_LABELS[employee.employmentType] ?? '—'} />
                  <InfoRow label="Work mode" value={WORK_MODE_LABELS[employee.workMode] ?? '—'} />
                  <InfoRow label="Notice period" value={employee.noticePeriodDays ? `${employee.noticePeriodDays} days` : '—'} />
                </div>
              </div>
            </SectionCard>

            <SectionCard title="Contact & personal details" icon={<Users className="h-4 w-4" />}>
              <div className="grid gap-x-8 sm:grid-cols-2">
                <div className="divide-y divide-slate-100">
                  <InfoRow label="Work email" value={employee.email} />
                  <InfoRow label="Personal email" value={(employee.personalEmail as string) ?? '—'} />
                  <InfoRow label="Phone" value={employee.phone} />
                  <InfoRow label="Date of birth" value={formatDate((employee.dob as string) ?? null)} />
                  <InfoRow label="Gender" value={toTitle((employee.gender as string) ?? '')} />
                  <InfoRow label="Marital status" value={toTitle((employee.maritalStatus as string) ?? '')} />
                </div>
                <div className="divide-y divide-slate-100">
                  <InfoRow label="Blood group" value={(employee.bloodGroup as string) ?? '—'} />
                  <InfoRow label="Address" value={[employee.addressLine1, employee.city, employee.state, employee.pincode].filter(Boolean).join(', ') || '—'} />
                  <InfoRow label="Emergency contact" value={employee.emergencyName ? `${employee.emergencyName} (${employee.emergencyRelation ?? '—'})` : '—'} />
                  <InfoRow label="Emergency phone" value={(employee.emergencyPhone as string) ?? '—'} />
                </div>
              </div>
              {employee.bio && (
                <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">About</p>
                  <p className="mt-1 text-[13px] leading-6 text-slate-600">{employee.bio as string}</p>
                </div>
              )}
            </SectionCard>

            {isHR && (
              <SectionCard title="Payroll & statutory" icon={<Banknote className="h-4 w-4" />} description="Visible to HR administrators only">
                <div className="grid gap-x-8 sm:grid-cols-2">
                  <div className="divide-y divide-slate-100">
                    <InfoRow label="Annual CTC" value={employee.ctc ? `₹${Number(employee.ctc).toLocaleString('en-IN')}` : '—'} />
                    <InfoRow label="Bank" value={(employee.bankName as string) ?? '—'} />
                    <InfoRow label="Account number" value={(employee.bankAccount as string) ?? '—'} />
                    <InfoRow label="IFSC" value={(employee.ifsc as string) ?? '—'} />
                  </div>
                  <div className="divide-y divide-slate-100">
                    <InfoRow label="PAN" value={(employee.pan as string) ?? '—'} />
                    <InfoRow label="Aadhaar" value={(employee.aadhaar as string) ?? '—'} />
                    <InfoRow label="UAN" value={(employee.uan as string) ?? '—'} />
                    <InfoRow label="PF number" value={(employee.pfNumber as string) ?? '—'} />
                  </div>
                </div>
              </SectionCard>
            )}
          </div>

          <div className="space-y-4">
            <SectionCard title="This month" description={monthLabel(currentMonth())} bodyClassName="p-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-emerald-50 px-3 py-2.5">
                  <p className="text-[10.5px] font-medium uppercase tracking-wide text-emerald-700">Present</p>
                  <p className="font-display text-xl font-semibold text-emerald-800">{data?.attendanceSummary?.present ?? 0}</p>
                </div>
                <div className="rounded-xl bg-rose-50 px-3 py-2.5">
                  <p className="text-[10.5px] font-medium uppercase tracking-wide text-rose-700">Absent</p>
                  <p className="font-display text-xl font-semibold text-rose-800">{data?.attendanceSummary?.absent ?? 0}</p>
                </div>
                <div className="rounded-xl bg-amber-50 px-3 py-2.5">
                  <p className="text-[10.5px] font-medium uppercase tracking-wide text-amber-700">Late</p>
                  <p className="font-display text-xl font-semibold text-amber-800">{data?.attendanceSummary?.late ?? 0}</p>
                </div>
                <div className="rounded-xl bg-brand-50 px-3 py-2.5">
                  <p className="text-[10.5px] font-medium uppercase tracking-wide text-brand-700">Worked</p>
                  <p className="font-display text-xl font-semibold text-brand-800">{formatMinutes(data?.attendanceSummary?.workedMinutes ?? 0)}</p>
                </div>
              </div>
            </SectionCard>

            <SectionCard title="Direct reports" bodyClassName="p-0">
              {(data?.directReports ?? []).length === 0 ? (
                <EmptyState compact icon={<Users className="h-5 w-5" />} title="No direct reports" />
              ) : (
                <div className="divide-y divide-slate-100">
                  {data?.directReports.map((r) => (
                    <Link key={r.id} to={`/employees/${r.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                      <Avatar name={r.fullName} color={r.avatarColor} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-medium text-slate-800">{r.fullName}</p>
                        <p className="truncate text-[11px] text-slate-500">{r.designationTitle ?? '—'}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </SectionCard>

            <SectionCard title="Recent leave" bodyClassName="p-0">
              {(data?.recentLeave ?? []).length === 0 ? (
                <EmptyState compact icon={<CalendarDays className="h-5 w-5" />} title="No leave records" />
              ) : (
                <div className="divide-y divide-slate-100">
                  {data?.recentLeave.slice(0, 4).map((l) => (
                    <div key={l.id} className="px-4 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[12px] font-medium text-slate-700">{l.leaveType}</p>
                        <LeaveStatusBadge status={l.status} />
                      </div>
                      <p className="text-[11px] text-slate-500">{formatDate(l.fromDate, 'dd MMM')} – {formatDate(l.toDate, 'dd MMM')} · {l.days}d</p>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[12.5px] font-medium text-slate-600">{monthLabel(month)}</span>
              <Input type="month" value={month} max={currentMonth()} onChange={(e) => setMonth(e.target.value)} className="h-9 w-[150px]" />
            </div>
            <div className="flex gap-2 text-[12px]">
              <Badge tone="green">Present {attendance?.summary.present ?? 0}</Badge>
              <Badge tone="red">Absent {attendance?.summary.absent ?? 0}</Badge>
              <Badge tone="amber">Late {attendance?.summary.late ?? 0}</Badge>
              <Badge tone="violet">Leave {attendance?.summary.onLeave ?? 0}</Badge>
            </div>
          </div>
          <SectionCard bodyClassName="p-0">
            <Table>
              <thead>
                <tr><th>Date</th><th>Shift</th><th>Clock in</th><th>Clock out</th><th>Worked</th><th>Overtime</th><th>Late</th><th>Status</th><th>Note</th></tr>
              </thead>
              <tbody>
                {(attendance?.days ?? []).slice().reverse().map((d) => (
                  <tr key={d.date}>
                    <td className="font-medium text-slate-800">{formatDate(d.date, 'dd MMM')} <span className="text-[11px] text-slate-400">{formatDate(d.date, 'EEE')}</span></td>
                    <td className="text-[12px] text-slate-500">{d.shiftName ?? '—'}</td>
                    <td className="tabular-nums text-[12.5px]">{d.clockIn ? formatTime(d.clockIn) : '—'}</td>
                    <td className="tabular-nums text-[12.5px]">{d.clockOut ? formatTime(d.clockOut) : '—'}</td>
                    <td className="tabular-nums text-[12.5px] font-medium">{d.workedMinutes ? formatMinutes(d.workedMinutes) : '—'}</td>
                    <td className="tabular-nums text-[12.5px]">{d.overtimeMinutes ? formatMinutes(d.overtimeMinutes) : '—'}</td>
                    <td className="text-[12px]">{d.lateMinutes ? <span className="text-amber-600">{d.lateMinutes}m</span> : '—'}</td>
                    <td><StatusBadge status={d.displayStatus ?? d.status} size="sm" /></td>
                    <td className="max-w-[140px] truncate text-[12px] text-slate-500">{d.note ?? '—'}</td>
                  </tr>
                ))}
                {(attendance?.days ?? []).length === 0 && (
                  <tr><td colSpan={9}><EmptyState compact title="No attendance records" description="No punches recorded for this month." /></td></tr>
                )}
              </tbody>
            </Table>
          </SectionCard>
        </div>
      )}

      {tab === 'leave' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <SectionCard title="Leave balances" description={`Year ${new Date().getFullYear()}`} bodyClassName="p-0" className="lg:col-span-1">
            <div className="divide-y divide-slate-100">
              {(data?.leaveBalances ?? []).map((b) => (
                <div key={b.id} className="flex items-center justify-between px-4 py-2.5">
                  <span className="flex items-center gap-2 text-[12.5px] text-slate-700">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} /> {b.name}
                  </span>
                  <span className="text-[12px] text-slate-500">
                    {b.isUnlimited ? '∞' : <><span className="font-semibold text-slate-800">{b.available}</span> left</>}
                  </span>
                </div>
              ))}
            </div>
          </SectionCard>
          <SectionCard title="Leave history" bodyClassName="p-0" className="lg:col-span-2">
            {(data?.recentLeave ?? []).length === 0 ? (
              <EmptyState icon={<CalendarDays className="h-5 w-5" />} title="No leave requests" />
            ) : (
              <Table>
                <thead><tr><th>Type</th><th>Dates</th><th>Days</th><th>Status</th><th>Applied</th></tr></thead>
                <tbody>
                  {data?.recentLeave.map((l) => (
                    <tr key={l.id}>
                      <td className="font-medium text-slate-800">{l.leaveType}</td>
                      <td className="text-[12.5px] text-slate-600">{formatDate(l.fromDate, 'dd MMM')} – {formatDate(l.toDate, 'dd MMM yyyy')}</td>
                      <td className="text-[12.5px]">{l.days}</td>
                      <td><LeaveStatusBadge status={l.status} /></td>
                      <td className="text-[12px] text-slate-500">{formatDate(l.appliedAt.slice(0, 10), 'dd MMM')}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </SectionCard>
        </div>
      )}

      {tab === 'documents' && (
        <SectionCard
          title="Documents"
          description="Offer letters, identity proofs and other employee records."
          action={(isHR || data?.isSelf) ? <Button size="sm" onClick={() => setDocOpen(true)}><Upload className="h-3.5 w-3.5" /> Upload</Button> : undefined}
          bodyClassName="p-0"
        >
          {(data?.documents ?? []).length === 0 ? (
            <EmptyState icon={<FileText className="h-5 w-5" />} title="No documents yet" description={(isHR || data?.isSelf) ? 'Upload offer letters, ID proofs or signed policies.' : 'No documents have been shared.'} />
          ) : (
            <div className="divide-y divide-slate-100">
              {data?.documents.map((d) => (
                <div key={d.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500"><FileText className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-slate-800">{d.name}</p>
                    <p className="text-[11px] text-slate-500">{toTitle(d.category)} · {d.fileName} · {(d.size / 1024).toFixed(0)} KB · {formatDate(d.createdAt.slice(0, 10), 'dd MMM yyyy')}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await downloadFile(`/employees/${empId}/documents/${d.id}/download`, d.fileName);
                      } catch (e) {
                        toast.error(e instanceof ApiError ? e.message : 'Download failed');
                      }
                    }}
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </Button>
                  {(isHR || data?.isSelf) && (
                    <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => setDeleteDoc(d.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      {tab === 'onboarding' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <SectionCard title="Onboarding checklist" description={`${completedTasks} of ${totalTasks} completed`} className="lg:col-span-2" bodyClassName="p-0">
            {totalTasks === 0 ? (
              <EmptyState icon={<CheckCircle2 className="h-5 w-5" />} title="No onboarding tasks" description={isHR ? 'Add tasks to track this employee’s onboarding.' : 'HR will add your onboarding checklist soon.'} />
            ) : (
              <div className="divide-y divide-slate-100">
                {data?.onboardingTasks.map((t) => (
                  <label key={t.id} className="flex cursor-pointer items-start gap-3 px-5 py-3 hover:bg-slate-50/60">
                    <input
                      type="checkbox"
                      checked={t.status === 'completed'}
                      onChange={() => toggleTask.mutate({ taskId: t.id, status: t.status === 'completed' ? 'pending' : 'completed' })}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={cx('text-[12.5px] font-medium', t.status === 'completed' ? 'text-slate-400 line-through' : 'text-slate-800')}>{t.title}</p>
                      <p className="text-[11px] text-slate-500">{toTitle(t.category)}{t.dueDate ? ` · due ${formatDate(t.dueDate, 'dd MMM')}` : ''}</p>
                    </div>
                    {t.status === 'completed' && <Check className="h-4 w-4 text-emerald-500" />}
                  </label>
                ))}
              </div>
            )}
          </SectionCard>
          <div className="space-y-4">
            <SectionCard title="Progress">
              <div className="flex items-end justify-between">
                <p className="font-display text-3xl font-semibold text-slate-900">{totalTasks ? Math.round((completedTasks / totalTasks) * 100) : 0}%</p>
                <p className="text-[12px] text-slate-500">{completedTasks}/{totalTasks} tasks</p>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${totalTasks ? (completedTasks / totalTasks) * 100 : 0}%` }} />
              </div>
            </SectionCard>
            {isHR && (
              <SectionCard title="Add a task">
                <div className="space-y-2">
                  <Input value={taskTitle} placeholder="e.g. Sign IT asset policy" onChange={(e) => setTaskTitle(e.target.value)} />
                  <Button size="sm" full disabled={taskTitle.trim().length < 3} loading={addTask.isPending} onClick={() => addTask.mutate()}>
                    <Plus className="h-3.5 w-3.5" /> Add task
                  </Button>
                </div>
              </SectionCard>
            )}
          </div>
        </div>
      )}

      {/* Edit modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit employee profile"
        description={isHR ? 'Update job, personal and payroll details.' : 'Update your contact and personal details.'}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button onClick={saveEdit} loading={saving}>Save changes</Button>
          </>
        }
      >
        <div className="space-y-6">
          <div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400">Identity & contact</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="First name" error={errors.firstName}><Input value={edit.firstName} disabled={!isHR} onChange={(e) => setEdit({ ...edit, firstName: e.target.value })} /></Field>
              <Field label="Last name" error={errors.lastName}><Input value={edit.lastName} disabled={!isHR} onChange={(e) => setEdit({ ...edit, lastName: e.target.value })} /></Field>
              <Field label="Work email" error={errors.email}><Input type="email" value={edit.email} disabled={!isHR} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
              <Field label="Personal email" error={errors.personalEmail}><Input type="email" value={edit.personalEmail} onChange={(e) => setEdit({ ...edit, personalEmail: e.target.value })} /></Field>
              <Field label="Phone" error={errors.phone}><Input value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
              <Field label="Date of birth"><Input type="date" value={edit.dob} disabled={!isHR} onChange={(e) => setEdit({ ...edit, dob: e.target.value })} /></Field>
              <Field label="Gender">
                <Select value={edit.gender} disabled={!isHR} onChange={(e) => setEdit({ ...edit, gender: e.target.value })}>
                  <option value="">Not specified</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
                </Select>
              </Field>
              <Field label="Marital status">
                <Select value={edit.maritalStatus} onChange={(e) => setEdit({ ...edit, maritalStatus: e.target.value })}>
                  <option value="">Not specified</option><option value="single">Single</option><option value="married">Married</option><option value="divorced">Divorced</option><option value="widowed">Widowed</option>
                </Select>
              </Field>
              <Field label="Blood group"><Input value={edit.bloodGroup} onChange={(e) => setEdit({ ...edit, bloodGroup: e.target.value })} /></Field>
              <Field label="Address" className="sm:col-span-2"><Input value={edit.addressLine1} onChange={(e) => setEdit({ ...edit, addressLine1: e.target.value })} /></Field>
              <Field label="City"><Input value={edit.city} onChange={(e) => setEdit({ ...edit, city: e.target.value })} /></Field>
              <Field label="State"><Input value={edit.state} onChange={(e) => setEdit({ ...edit, state: e.target.value })} /></Field>
              <Field label="PIN code" error={errors.pincode}><Input value={edit.pincode} onChange={(e) => setEdit({ ...edit, pincode: e.target.value })} /></Field>
              <Field label="Emergency contact"><Input value={edit.emergencyName} onChange={(e) => setEdit({ ...edit, emergencyName: e.target.value })} /></Field>
              <Field label="Relationship"><Input value={edit.emergencyRelation} onChange={(e) => setEdit({ ...edit, emergencyRelation: e.target.value })} /></Field>
              <Field label="Emergency phone"><Input value={edit.emergencyPhone} onChange={(e) => setEdit({ ...edit, emergencyPhone: e.target.value })} /></Field>
            </div>
          </div>

          {isHR && (
            <>
              <div>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400">Employment</p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Department" error={errors.departmentId}>
                    <Select value={edit.departmentId} onChange={(e) => setEdit({ ...edit, departmentId: e.target.value })}>
                      <option value="">Select</option>
                      {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Designation">
                    <Select value={edit.designationId} onChange={(e) => setEdit({ ...edit, designationId: e.target.value })}>
                      <option value="">Select</option>
                      {(designations ?? []).filter((d) => !edit.departmentId || String(d.departmentId) === edit.departmentId).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                    </Select>
                  </Field>
                  <Field label="Reporting manager">
                    <Select value={edit.managerId} onChange={(e) => setEdit({ ...edit, managerId: e.target.value })}>
                      <option value="">None</option>
                      {(people ?? []).filter((p) => p.id !== empId).map((p) => <option key={p.id} value={p.id}>{p.fullName} ({p.empCode})</option>)}
                    </Select>
                  </Field>
                  <Field label="Default shift">
                    <Select value={edit.defaultShiftId} onChange={(e) => setEdit({ ...edit, defaultShiftId: e.target.value })}>
                      <option value="">None</option>
                      {(shifts ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.startTime}–{s.endTime})</option>)}
                    </Select>
                  </Field>
                  <Field label="Employment type">
                    <Select value={edit.employmentType} onChange={(e) => setEdit({ ...edit, employmentType: e.target.value })}>
                      {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                  </Field>
                  <Field label="Work mode">
                    <Select value={edit.workMode} onChange={(e) => setEdit({ ...edit, workMode: e.target.value })}>
                      {Object.entries(WORK_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                  </Field>
                  <Field label="Work location"><Input value={edit.workLocation} onChange={(e) => setEdit({ ...edit, workLocation: e.target.value })} /></Field>
                  <Field label="Joining date"><Input type="date" value={edit.joinDate} onChange={(e) => setEdit({ ...edit, joinDate: e.target.value })} /></Field>
                  <Field label="Probation end"><Input type="date" value={edit.probationEndDate} onChange={(e) => setEdit({ ...edit, probationEndDate: e.target.value })} /></Field>
                  <Field label="Status">
                    <Select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
                      {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                  </Field>
                  <Field label="Annual CTC (₹)"><Input type="number" value={edit.ctc} onChange={(e) => setEdit({ ...edit, ctc: e.target.value })} /></Field>
                  <Field label="Notice period (days)"><Input type="number" value={edit.noticePeriodDays} onChange={(e) => setEdit({ ...edit, noticePeriodDays: e.target.value })} /></Field>
                  {isSuperAdmin && (
                    <Field label="System role" hint="Controls access across the app.">
                      <Select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
                        <option value="employee">Employee</option>
                        <option value="department_manager">Department Manager</option>
                        <option value="hr_manager">HR Manager</option>
                        <option value="super_admin">Super Administrator</option>
                      </Select>
                    </Field>
                  )}
                </div>
              </div>

              <div>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400">Payroll & statutory</p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Bank name"><Input value={edit.bankName} onChange={(e) => setEdit({ ...edit, bankName: e.target.value })} /></Field>
                  <Field label="Account number"><Input value={edit.bankAccount} onChange={(e) => setEdit({ ...edit, bankAccount: e.target.value })} /></Field>
                  <Field label="IFSC"><Input value={edit.ifsc} onChange={(e) => setEdit({ ...edit, ifsc: e.target.value })} /></Field>
                  <Field label="PAN" error={errors.pan}><Input value={edit.pan} onChange={(e) => setEdit({ ...edit, pan: e.target.value.toUpperCase() })} /></Field>
                  <Field label="Aadhaar"><Input value={edit.aadhaar} onChange={(e) => setEdit({ ...edit, aadhaar: e.target.value })} /></Field>
                  <Field label="UAN"><Input value={edit.uan} onChange={(e) => setEdit({ ...edit, uan: e.target.value })} /></Field>
                </div>
              </div>
            </>
          )}

          <Field label="About">
            <Textarea value={edit.bio} onChange={(e) => setEdit({ ...edit, bio: e.target.value })} placeholder="A short bio shown on the directory profile." />
          </Field>
        </div>
      </Modal>

      {/* Offboard */}
      <Modal
        open={exitOpen}
        onClose={() => setExitOpen(false)}
        title="Offboard employee"
        description={`This will deactivate ${employee.fullName}'s login and cancel pending leave requests.`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setExitOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              loading={offboard.isPending}
              onClick={() => {
                if (!exitForm.exitReason.trim()) return toast.error('Add a reason for the exit');
                offboard.mutate();
              }}
            >
              Confirm offboarding
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Alert tone="warning">This is an HR action and is recorded in the audit log.</Alert>
          <Field label="Exit date" required>
            <Input type="date" value={exitForm.exitDate} onChange={(e) => setExitForm({ ...exitForm, exitDate: e.target.value })} />
          </Field>
          <Field label="Type">
            <Select value={exitForm.status} onChange={(e) => setExitForm({ ...exitForm, status: e.target.value })}>
              <option value="terminated">Exit / termination</option>
              <option value="notice_period">Put on notice period</option>
            </Select>
          </Field>
          <Field label="Reason" required>
            <Textarea value={exitForm.exitReason} onChange={(e) => setExitForm({ ...exitForm, exitReason: e.target.value })} placeholder="Resignation, contract ended, performance exit…" />
          </Field>
        </div>
      </Modal>

      {/* Reset password */}
      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset password"
        description={`Set a temporary password for ${employee.fullName}. They must change it at next sign-in.`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetOpen(false)}>Cancel</Button>
            <Button loading={resetPassword.isPending} onClick={() => resetPassword.mutate()}>Reset password</Button>
          </>
        }
      >
        <Field label="Temporary password" hint="At least 8 characters, including a letter and a number.">
          <Input value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="e.g. Welcome@2027" />
        </Field>
      </Modal>

      {/* Upload document */}
      <Modal
        open={docOpen}
        onClose={() => setDocOpen(false)}
        title="Upload document"
        description="PDF, image, Word or text files up to 8 MB."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDocOpen(false)}>Cancel</Button>
            <Button loading={uploadDoc.isPending} onClick={() => uploadDoc.mutate()} disabled={!docFile}>Upload</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="File" required>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.txt"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setDocFile(f);
                if (f && !docName) setDocName(f.name.replace(/\.[^.]+$/, ''));
              }}
              className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 px-3 py-6 text-[12.5px] text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-brand-700 hover:border-brand-300"
            />
          </Field>
          <Field label="Document name"><Input value={docName} onChange={(e) => setDocName(e.target.value)} placeholder="Offer letter" /></Field>
          <Field label="Category">
            <Select value={docCategory} onChange={(e) => setDocCategory(e.target.value)}>
              <option value="documentation">Documentation</option>
              <option value="identity">Identity proof</option>
              <option value="education">Education</option>
              <option value="payroll">Payroll</option>
              <option value="policy">Policy</option>
              <option value="other">Other</option>
            </Select>
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteDoc}
        onClose={() => setDeleteDoc(null)}
        onConfirm={() => deleteDoc && removeDoc.mutate(deleteDoc)}
        loading={removeDoc.isPending}
        title="Delete document"
        message="This permanently removes the file. This action is recorded in the audit log."
        confirmLabel="Delete"
      />
    </div>
  );
}
