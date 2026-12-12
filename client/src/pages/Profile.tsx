import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Briefcase, Building2, CalendarDays, KeyRound, Mail, Phone, Save, ShieldCheck, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { Employee, LeaveBalance } from '../lib/types';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Field,
  InfoRow,
  Input,
  PageHeader,
  SectionCard,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui';
import { ROLE_LABELS, formatDate, formatMinutes, toTitle } from '../lib/format';

export default function Profile() {
  const { user, me, refresh } = useAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ phone: '', personalEmail: '', addressLine1: '', city: '', state: '', pincode: '', emergencyName: '', emergencyRelation: '', emergencyPhone: '', bloodGroup: '', maritalStatus: '', bio: '' });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});

  const empId = user?.employeeId;
  const { data, isLoading } = useQuery({
    queryKey: ['employee', empId],
    queryFn: () => api.get<{ employee: Employee }>(`/employees/${empId}`),
    enabled: !!empId,
  });
  const { data: balances } = useQuery({
    queryKey: ['leave-balances'],
    queryFn: () => api.get<{ balances: LeaveBalance[] }>('/leave/balances'),
    enabled: !!empId,
  });

  const employee = data?.employee;

  useEffect(() => {
    if (employee) {
      setForm({
        phone: employee.phone ?? '',
        personalEmail: (employee.personalEmail as string) ?? '',
        addressLine1: (employee.addressLine1 as string) ?? '',
        city: (employee.city as string) ?? '',
        state: (employee.state as string) ?? '',
        pincode: (employee.pincode as string) ?? '',
        emergencyName: (employee.emergencyName as string) ?? '',
        emergencyRelation: (employee.emergencyRelation as string) ?? '',
        emergencyPhone: (employee.emergencyPhone as string) ?? '',
        bloodGroup: (employee.bloodGroup as string) ?? '',
        maritalStatus: (employee.maritalStatus as string) ?? '',
        bio: (employee.bio as string) ?? '',
      });
    }
  }, [employee]);

  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      await api.patch(`/employees/${empId}`, { ...form });
      toast.success('Profile updated');
      queryClient.invalidateQueries({ queryKey: ['employee', empId] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (e) {
      if (e instanceof ApiError) {
        setErrors(e.fieldErrors);
        toast.error(e.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async () => {
    setPwErrors({});
    const e: Record<string, string> = {};
    if (!pw.currentPassword) e.currentPassword = 'Enter your current password';
    if (pw.newPassword.length < 8) e.newPassword = 'Use at least 8 characters';
    else if (!/[A-Za-z]/.test(pw.newPassword) || !/[0-9]/.test(pw.newPassword)) e.newPassword = 'Include a letter and a number';
    if (pw.newPassword !== pw.confirmPassword) e.confirmPassword = 'Passwords do not match';
    setPwErrors(e);
    if (Object.keys(e).length) return;
    try {
      await api.post('/auth/change-password', pw);
      toast.success('Password changed successfully');
      setPw({ currentPassword: '', newPassword: '', confirmPassword: '' });
      await refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setPwErrors(err.fieldErrors);
        toast.error(err.message);
      }
    }
  };

  if (!user) return null;

  return (
    <div className="space-y-6">
      <PageHeader title="My profile" description="Your personal details, employment record and account security." />

      <div className="card overflow-hidden">
        <div className="h-24 bg-gradient-to-r from-ink-900 via-ink-800 to-brand-800" />
        <div className="px-5 pb-5 sm:px-6">
          <div className="-mt-10 flex flex-wrap items-end gap-4">
            <Avatar name={user.name} color={user.avatarColor} size="xl" className="ring-4 ring-white" />
            <div className="pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-[22px] font-semibold text-slate-900">{user.name}</h1>
                <Badge tone="violet"><ShieldCheck className="h-3 w-3" /> {ROLE_LABELS[user.role]}</Badge>
              </div>
              <p className="mt-0.5 text-[13px] text-slate-600">
                {me?.employee?.designation ?? '—'} · {me?.employee?.departmentName ?? '—'}
              </p>
              <p className="mt-0.5 text-[11.5px] text-slate-400">
                {me?.employee?.empCode} · Joined {formatDate(me?.employee?.joinDate)}
              </p>
            </div>
            {empId && (
              <Link to={`/employees/${empId}`} className="ml-auto pb-1">
                <Button variant="secondary" size="sm"><UserRound className="h-3.5 w-3.5" /> Full HR profile</Button>
              </Link>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[12px] text-slate-500">
            <span className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-slate-400" /> {user.email}</span>
            {employee?.phone && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 text-slate-400" /> {employee.phone}</span>}
            <span className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-slate-400" /> {me?.employee?.departmentName ?? '—'}</span>
            <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-slate-400" /> {me?.employee?.shiftName ?? 'General shift'}</span>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <SectionCard title="Personal information" description="Keep your contact details up to date." icon={<UserRound className="h-4 w-4" />}>
            {isLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Work email" hint="Managed by HR"><Input value={user.email} disabled /></Field>
                  <Field label="Personal email" error={errors.personalEmail}><Input type="email" value={form.personalEmail} error={!!errors.personalEmail} onChange={(e) => setForm({ ...form, personalEmail: e.target.value })} /></Field>
                  <Field label="Phone" error={errors.phone}><Input value={form.phone} error={!!errors.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
                  <Field label="Blood group"><Input value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} /></Field>
                  <Field label="Address" className="sm:col-span-2"><Input value={form.addressLine1} onChange={(e) => setForm({ ...form, addressLine1: e.target.value })} /></Field>
                  <Field label="City"><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
                  <Field label="State"><Input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></Field>
                  <Field label="PIN code" error={errors.pincode}><Input value={form.pincode} error={!!errors.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} /></Field>
                  <Field label="Marital status">
                    <Select value={form.maritalStatus} onChange={(e) => setForm({ ...form, maritalStatus: e.target.value })}>
                      <option value="">Not specified</option>
                      <option value="single">Single</option>
                      <option value="married">Married</option>
                      <option value="divorced">Divorced</option>
                      <option value="widowed">Widowed</option>
                    </Select>
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Emergency contact"><Input value={form.emergencyName} onChange={(e) => setForm({ ...form, emergencyName: e.target.value })} /></Field>
                  <Field label="Relationship"><Input value={form.emergencyRelation} onChange={(e) => setForm({ ...form, emergencyRelation: e.target.value })} /></Field>
                  <Field label="Emergency phone"><Input value={form.emergencyPhone} onChange={(e) => setForm({ ...form, emergencyPhone: e.target.value })} /></Field>
                </div>
                <Field label="About me"><Textarea value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="A short introduction for your colleagues." /></Field>
                <div className="flex justify-end">
                  <Button onClick={save} loading={saving}><Save className="h-4 w-4" /> Save changes</Button>
                </div>
              </div>
            )}
          </SectionCard>

          <SectionCard title="Change password" description="Use a strong password you don't use elsewhere." icon={<KeyRound className="h-4 w-4" />}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Current password" error={pwErrors.currentPassword}><Input type="password" value={pw.currentPassword} error={!!pwErrors.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
              <Field label="New password" error={pwErrors.newPassword}><Input type="password" value={pw.newPassword} error={!!pwErrors.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field>
              <Field label="Confirm new password" error={pwErrors.confirmPassword}><Input type="password" value={pw.confirmPassword} error={!!pwErrors.confirmPassword} onChange={(e) => setPw({ ...pw, confirmPassword: e.target.value })} /></Field>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <p className="text-[11.5px] text-slate-500">At least 8 characters with a letter and a number. Other sessions are signed out.</p>
              <Button variant="secondary" onClick={changePassword}>Update password</Button>
            </div>
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title="Employment" icon={<Briefcase className="h-4 w-4" />} bodyClassName="p-4">
            <div className="divide-y divide-slate-100">
              <InfoRow label="Employee code" value={me?.employee?.empCode} />
              <InfoRow label="Department" value={me?.employee?.departmentName} />
              <InfoRow label="Designation" value={me?.employee?.designation} />
              <InfoRow label="Reporting to" value={employee?.managerName} />
              <InfoRow label="Joined" value={formatDate(me?.employee?.joinDate)} />
              <InfoRow label="Work mode" value={toTitle(me?.employee?.workMode ?? '')} />
              <InfoRow label="Shift" value={`${me?.employee?.shiftName ?? '—'}${me?.employee?.shiftStart ? ` · ${me.employee.shiftStart}–${me.employee.shiftEnd}` : ''}`} />
              <InfoRow label="Status" value={<Badge tone="green" dot>{toTitle(me?.employee?.status ?? 'active')}</Badge>} />
            </div>
          </SectionCard>

          <SectionCard title="Leave balance" icon={<CalendarDays className="h-4 w-4" />} bodyClassName="p-0">
            <div className="divide-y divide-slate-100">
              {(balances?.balances ?? []).map((b) => (
                <div key={b.id} className="flex items-center justify-between px-4 py-2.5">
                  <span className="flex items-center gap-2 text-[12.5px] text-slate-700">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} /> {b.name}
                  </span>
                  <span className="text-[12px] text-slate-500">
                    {b.isUnlimited ? 'Unlimited' : <><span className="font-semibold text-slate-800">{b.available}</span> of {b.allocated}</>}
                  </span>
                </div>
              ))}
            </div>
          </SectionCard>

          <Alert tone="info" title="Need to update job details?">
            Department, designation, shift and salary changes are managed by HR. Raise a request with your manager or the People team.
          </Alert>
        </div>
      </div>
    </div>
  );
}
