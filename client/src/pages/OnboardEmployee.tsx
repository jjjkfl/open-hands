import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, CheckCircle2, Copy, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import type { Department, Employee, Shift } from '../lib/types';
import { useAuth } from '../lib/auth';
import {
  Alert,
  Button,
  Field,
  Input,
  Modal,
  PageHeader,
  SectionCard,
  Select,
  Textarea,
} from '../components/ui';
import { EMPLOYMENT_TYPE_LABELS, WORK_MODE_LABELS, todayISO } from '../lib/format';

const initial = {
  firstName: '',
  lastName: '',
  email: '',
  personalEmail: '',
  phone: '',
  dob: '',
  gender: '',
  maritalStatus: '',
  bloodGroup: '',
  addressLine1: '',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '',
  emergencyName: '',
  emergencyRelation: '',
  emergencyPhone: '',
  joinDate: todayISO(),
  departmentId: '',
  designationId: '',
  managerId: '',
  defaultShiftId: '',
  employmentType: 'full_time',
  workMode: 'office',
  workLocation: 'Bengaluru',
  ctc: '',
  role: 'employee',
  bankName: '',
  bankAccount: '',
  ifsc: '',
  pan: '',
  bio: '',
};

export default function OnboardEmployee() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const navigate = useNavigate();
  const [form, setForm] = useState<Record<string, string>>({ ...initial });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ employee: Employee; temporaryPassword: string | null } | null>(null);

  const { data: departments } = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/departments') });
  const { data: designations } = useQuery({
    queryKey: ['designations'],
    queryFn: () => api.get<Array<{ id: number; title: string; departmentId?: number | null }>>('/departments/designations'),
  });
  const { data: shifts } = useQuery({ queryKey: ['shifts'], queryFn: () => api.get<Shift[]>('/shifts') });
  const { data: people } = useQuery({
    queryKey: ['employee-options'],
    queryFn: () => api.get<Array<{ id: number; fullName: string; empCode: string }>>('/employees/options'),
  });

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    setErrors({});
    const e: Record<string, string> = {};
    if (!form.firstName.trim()) e.firstName = 'First name is required';
    if (!form.lastName.trim()) e.lastName = 'Last name is required';
    if (!form.email.trim()) e.email = 'Work email is required';
    if (!form.joinDate) e.joinDate = 'Join date is required';
    if (!form.departmentId) e.departmentId = 'Select a department';
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error('Please complete the required fields');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(form)) {
        if (v === '') payload[k] = null;
        else if (['departmentId', 'designationId', 'managerId', 'defaultShiftId', 'ctc'].includes(k)) payload[k] = Number(v);
        else payload[k] = v;
      }
      const res = await api.post<{ employee: Employee; temporaryPassword: string | null }>('/employees', payload);
      setCreated(res);
      toast.success('Employee onboarded successfully');
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors);
        toast.error(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text);
    toast.success('Copied to clipboard');
  };

  return (
    <div className="space-y-6">
      <button onClick={() => navigate('/employees')} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to directory
      </button>
      <PageHeader
        title="Onboard a new employee"
        description="Create the employee record, login account and onboarding checklist in one step."
        actions={<Button onClick={submit} loading={saving}><UserPlus className="h-4 w-4" /> Create employee</Button>}
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <SectionCard title="Personal details" description="Legal name and contact information">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First name" required error={errors.firstName}>
                <Input value={form.firstName} error={!!errors.firstName} onChange={(e) => set('firstName', e.target.value)} placeholder="Neha" />
              </Field>
              <Field label="Last name" required error={errors.lastName}>
                <Input value={form.lastName} error={!!errors.lastName} onChange={(e) => set('lastName', e.target.value)} placeholder="Bhatt" />
              </Field>
              <Field label="Work email" required error={errors.email} hint="Used to sign in. Must be unique.">
                <Input type="email" value={form.email} error={!!errors.email} onChange={(e) => set('email', e.target.value)} placeholder="neha.bhatt@vertexa.in" />
              </Field>
              <Field label="Personal email" error={errors.personalEmail}>
                <Input type="email" value={form.personalEmail} error={!!errors.personalEmail} onChange={(e) => set('personalEmail', e.target.value)} />
              </Field>
              <Field label="Phone" error={errors.phone}>
                <Input value={form.phone} error={!!errors.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+91 98765 43210" />
              </Field>
              <Field label="Date of birth">
                <Input type="date" value={form.dob} onChange={(e) => set('dob', e.target.value)} />
              </Field>
              <Field label="Gender">
                <Select value={form.gender} onChange={(e) => set('gender', e.target.value)}>
                  <option value="">Not specified</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </Select>
              </Field>
              <Field label="Marital status">
                <Select value={form.maritalStatus} onChange={(e) => set('maritalStatus', e.target.value)}>
                  <option value="">Not specified</option>
                  <option value="single">Single</option>
                  <option value="married">Married</option>
                  <option value="divorced">Divorced</option>
                  <option value="widowed">Widowed</option>
                </Select>
              </Field>
              <Field label="Address" className="sm:col-span-2">
                <Input value={form.addressLine1} onChange={(e) => set('addressLine1', e.target.value)} placeholder="Flat, street, area" />
              </Field>
              <Field label="City"><Input value={form.city} onChange={(e) => set('city', e.target.value)} /></Field>
              <Field label="State"><Input value={form.state} onChange={(e) => set('state', e.target.value)} /></Field>
              <Field label="PIN code" error={errors.pincode}><Input value={form.pincode} error={!!errors.pincode} onChange={(e) => set('pincode', e.target.value)} /></Field>
              <Field label="Blood group"><Input value={form.bloodGroup} onChange={(e) => set('bloodGroup', e.target.value)} placeholder="O+" /></Field>
            </div>
          </SectionCard>

          <SectionCard title="Employment details" description="Role, reporting line and compensation">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Joining date" required error={errors.joinDate}>
                <Input type="date" value={form.joinDate} error={!!errors.joinDate} onChange={(e) => set('joinDate', e.target.value)} />
              </Field>
              <Field label="Department" required error={errors.departmentId}>
                <Select value={form.departmentId} error={!!errors.departmentId} onChange={(e) => set('departmentId', e.target.value)}>
                  <option value="">Select department</option>
                  {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
              <Field label="Designation">
                <Select value={form.designationId} onChange={(e) => set('designationId', e.target.value)}>
                  <option value="">Select designation</option>
                  {(designations ?? []).filter((d) => !form.departmentId || String(d.departmentId) === form.departmentId).map((d) => (
                    <option key={d.id} value={d.id}>{d.title}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Reporting manager">
                <Select value={form.managerId} onChange={(e) => set('managerId', e.target.value)}>
                  <option value="">None</option>
                  {(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.fullName} ({p.empCode})</option>)}
                </Select>
              </Field>
              <Field label="Default shift">
                <Select value={form.defaultShiftId} onChange={(e) => set('defaultShiftId', e.target.value)}>
                  <option value="">General shift</option>
                  {(shifts ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.startTime}–{s.endTime})</option>)}
                </Select>
              </Field>
              <Field label="Employment type">
                <Select value={form.employmentType} onChange={(e) => set('employmentType', e.target.value)}>
                  {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              <Field label="Work mode">
                <Select value={form.workMode} onChange={(e) => set('workMode', e.target.value)}>
                  {Object.entries(WORK_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              <Field label="Work location"><Input value={form.workLocation} onChange={(e) => set('workLocation', e.target.value)} /></Field>
              <Field label="Annual CTC (₹)" hint="Stored as part of the employee's compensation record.">
                <Input type="number" value={form.ctc} onChange={(e) => set('ctc', e.target.value)} placeholder="1800000" />
              </Field>
              <Field label="System access" hint={isSuperAdmin ? 'Choose the app role for this account.' : 'HR can assign employee or manager access.'}>
                <Select value={form.role} onChange={(e) => set('role', e.target.value)}>
                  <option value="employee">Employee</option>
                  <option value="department_manager">Department Manager</option>
                  <option value="hr_manager">HR Manager</option>
                  {isSuperAdmin && <option value="super_admin">Super Administrator</option>}
                </Select>
              </Field>
            </div>
          </SectionCard>

          <SectionCard title="Payroll & statutory (optional)" description="Can be added later from the employee profile">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Bank name"><Input value={form.bankName} onChange={(e) => set('bankName', e.target.value)} /></Field>
              <Field label="Account number"><Input value={form.bankAccount} onChange={(e) => set('bankAccount', e.target.value)} /></Field>
              <Field label="IFSC"><Input value={form.ifsc} onChange={(e) => set('ifsc', e.target.value)} /></Field>
              <Field label="PAN" error={errors.pan}><Input value={form.pan} error={!!errors.pan} onChange={(e) => set('pan', e.target.value.toUpperCase())} /></Field>
            </div>
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title="Emergency contact">
            <div className="space-y-4">
              <Field label="Contact name"><Input value={form.emergencyName} onChange={(e) => set('emergencyName', e.target.value)} /></Field>
              <Field label="Relationship">
                <Select value={form.emergencyRelation} onChange={(e) => set('emergencyRelation', e.target.value)}>
                  <option value="">Select</option>
                  <option value="Spouse">Spouse</option>
                  <option value="Parent">Parent</option>
                  <option value="Sibling">Sibling</option>
                  <option value="Friend">Friend</option>
                </Select>
              </Field>
              <Field label="Phone"><Input value={form.emergencyPhone} onChange={(e) => set('emergencyPhone', e.target.value)} /></Field>
            </div>
          </SectionCard>
          <SectionCard title="Notes for the profile">
            <Field label="About">
              <Textarea value={form.bio} onChange={(e) => set('bio', e.target.value)} placeholder="A short introduction shown on the directory profile." />
            </Field>
          </SectionCard>
          <Alert tone="info" title="What happens on save">
            <ul className="mt-1 space-y-1">
              <li className="flex gap-1.5"><Check className="mt-0.5 h-3 w-3 shrink-0" /> Employee code is generated automatically</li>
              <li className="flex gap-1.5"><Check className="mt-0.5 h-3 w-3 shrink-0" /> Login created with a temporary password</li>
              <li className="flex gap-1.5"><Check className="mt-0.5 h-3 w-3 shrink-0" /> Leave balances and onboarding tasks set up</li>
              <li className="flex gap-1.5"><Check className="mt-0.5 h-3 w-3 shrink-0" /> Manager notified about the new joiner</li>
            </ul>
          </Alert>
          <Button full size="lg" onClick={submit} loading={saving}><UserPlus className="h-4 w-4" /> Create employee</Button>
        </div>
      </div>

      <Modal
        open={!!created}
        onClose={() => setCreated(null)}
        title="Employee onboarded"
        description="Share these credentials securely with the new joiner."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreated(null)}>Close</Button>
            <Link to={`/employees/${created?.employee.id}`}><Button>View profile</Button></Link>
          </>
        }
      >
        {created && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="text-[13px] font-semibold text-emerald-900">{created.employee.fullName} created</p>
                <p className="text-[11.5px] text-emerald-700">Employee code {created.employee.empCode}</p>
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Login email</p>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5">
                <span className="truncate text-[13px] font-medium text-slate-800">{created.employee.email}</span>
                <button onClick={() => copy(created.employee.email)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><Copy className="h-3.5 w-3.5" /></button>
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Temporary password</p>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5">
                <span className="text-[13px] font-semibold tracking-wide text-slate-800">{created.temporaryPassword ?? 'Set by HR'}</span>
                {created.temporaryPassword && (
                  <button onClick={() => copy(created.temporaryPassword!)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><Copy className="h-3.5 w-3.5" /></button>
                )}
              </div>
            </div>
            <Alert tone="warning">The employee will be asked to change this password after their first sign-in.</Alert>
          </div>
        )}
      </Modal>
    </div>
  );
}
