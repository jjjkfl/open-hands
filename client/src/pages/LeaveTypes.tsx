import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import type { LeaveType } from '../lib/types';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  SectionCard,
  Select,
  Table,
  TableSkeleton,
  Textarea,
  Toggle,
} from '../components/ui';

const empty = { name: '', code: '', description: '', color: '#6366f1', annualQuota: '12', isPaid: true, appliesToGender: '', minNoticeDays: '0', isActive: true };

export default function LeaveTypes() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LeaveType | null>(null);
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [remove, setRemove] = useState<LeaveType | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ['leave-types'], queryFn: () => api.get<LeaveType[]>('/leave/types') });
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['leave-types'] });
    queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name,
        code: form.code,
        description: form.description || null,
        color: form.color,
        annualQuota: Number(form.annualQuota),
        isPaid: form.isPaid,
        appliesToGender: form.appliesToGender || null,
        minNoticeDays: Number(form.minNoticeDays),
        isActive: form.isActive,
      };
      return editing ? api.patch(`/leave/types/${editing.id}`, payload) : api.post('/leave/types', payload);
    },
    onSuccess: () => {
      toast.success(editing ? 'Leave policy updated' : 'Leave type created');
      setOpen(false);
      setEditing(null);
      setErrors({});
      invalidate();
    },
    onError: (e) => {
      if (e instanceof ApiError) {
        setErrors(e.fieldErrors);
        toast.error(e.message);
      }
    },
  });

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) => api.patch(`/leave/types/${id}`, { isActive }),
    onSuccess: () => {
      toast.success('Leave policy updated');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Update failed'),
  });

  const del = useMutation({
    mutationFn: (id: number) => api.del(`/leave/types/${id}`),
    onSuccess: () => {
      toast.success('Leave type deleted');
      setRemove(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not delete'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(empty);
    setErrors({});
    setOpen(true);
  };
  const openEdit = (t: LeaveType) => {
    setEditing(t);
    setForm({
      name: t.name,
      code: t.code,
      description: t.description ?? '',
      color: t.color,
      annualQuota: String(t.annualQuota),
      isPaid: !!t.isPaid,
      appliesToGender: t.appliesToGender ?? '',
      minNoticeDays: String(t.minNoticeDays ?? 0),
      isActive: !!t.isActive,
    });
    setErrors({});
    setOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave policies"
        description="Configure leave types, annual quotas, notice periods and eligibility."
        actions={<Button onClick={openCreate}><Plus className="h-4 w-4" /> New leave type</Button>}
      />

      <SectionCard bodyClassName="p-0">
        {isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : (data ?? []).length === 0 ? (
          <EmptyState icon={<SlidersHorizontal className="h-5 w-5" />} title="No leave policies" description="Create your first leave type to start accepting requests." />
        ) : (
          <Table>
            <thead>
              <tr><th>Policy</th><th>Annual quota</th><th>Paid</th><th>Eligibility</th><th>Notice</th><th>Active</th><th className="text-right">Actions</th></tr>
            </thead>
            <tbody>
              {(data ?? []).map((t) => (
                <tr key={t.id}>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                      <div>
                        <p className="text-[13px] font-semibold text-slate-800">{t.name}</p>
                        <p className="max-w-[340px] truncate text-[11px] text-slate-500">{t.description ?? t.code}</p>
                      </div>
                    </div>
                  </td>
                  <td className="text-[12.5px] font-medium text-slate-700">{t.annualQuota === 0 ? 'Unlimited' : `${t.annualQuota} days`}</td>
                  <td><Badge tone={t.isPaid ? 'green' : 'slate'} size="sm">{t.isPaid ? 'Paid' : 'Unpaid'}</Badge></td>
                  <td className="text-[12px] text-slate-600">{t.appliesToGender ? `${t.appliesToGender === 'female' ? 'Women' : 'Men'} only` : 'All employees'}</td>
                  <td className="text-[12px] text-slate-600">{t.minNoticeDays ? `${t.minNoticeDays} ${t.minNoticeDays === 1 ? 'day' : 'days'}` : 'None'}</td>
                  <td>
                    <button
                      onClick={() => toggle.mutate({ id: t.id, isActive: !t.isActive })}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${t.isActive ? 'bg-brand-600' : 'bg-slate-300'}`}
                      aria-label="Toggle policy"
                    >
                      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${t.isActive ? 'translate-x-[18px]' : 'translate-x-[3px]'}`} />
                    </button>
                  </td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => openEdit(t)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => setRemove(t)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </SectionCard>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Edit leave policy' : 'New leave type'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={save.isPending} onClick={() => {
              const e: Record<string, string> = {};
              if (form.name.trim().length < 2) e.name = 'Name is required';
              if (form.code.trim().length < 2) e.code = 'Code is required';
              setErrors(e);
              if (Object.keys(e).length) return;
              save.mutate();
            }}>{editing ? 'Save changes' : 'Create policy'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required error={errors.name}>
              <Input value={form.name} error={!!errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Earned Leave" />
            </Field>
            <Field label="Code" required error={errors.code}>
              <Input value={form.code} error={!!errors.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="EL" />
            </Field>
            <Field label="Annual quota (days)" required hint="Set 0 for unlimited / unpaid leave.">
              <Input type="number" value={form.annualQuota} onChange={(e) => setForm({ ...form, annualQuota: e.target.value })} />
            </Field>
            <Field label="Minimum notice (days)">
              <Input type="number" value={form.minNoticeDays} onChange={(e) => setForm({ ...form, minNoticeDays: e.target.value })} />
            </Field>
            <Field label="Eligibility">
              <Select value={form.appliesToGender} onChange={(e) => setForm({ ...form, appliesToGender: e.target.value })}>
                <option value="">All employees</option>
                <option value="female">Women only</option>
                <option value="male">Men only</option>
              </Select>
            </Field>
            <Field label="Colour">
              <div className="flex gap-2 pt-1.5">
                {['#6366f1', '#f43f5e', '#f59e0b', '#0ea5e9', '#a855f7', '#14b8a6', '#64748b'].map((c) => (
                  <button key={c} type="button" onClick={() => setForm({ ...form, color: c })} className={`h-7 w-7 rounded-full ring-offset-2 ${form.color === c ? 'ring-2 ring-slate-900' : ''}`} style={{ backgroundColor: c }} aria-label={c} />
                ))}
              </div>
            </Field>
          </div>
          <Field label="Description" hint="Shown to employees when they apply.">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Planned annual leave. Apply at least 3 days in advance." />
          </Field>
          <div className="space-y-3 rounded-xl bg-slate-50 p-4">
            <Toggle checked={form.isPaid} onChange={(v) => setForm({ ...form, isPaid: v })} label="Paid leave" description="Unpaid leave is recorded but not paid in payroll." />
            <Toggle checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label="Active" description="Inactive policies cannot be selected in new requests." />
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!remove}
        onClose={() => setRemove(null)}
        onConfirm={() => remove && del.mutate(remove.id)}
        loading={del.isPending}
        title={`Delete ${remove?.name ?? 'leave type'}?`}
        message="Leave types with existing requests cannot be deleted — deactivate them instead."
        confirmLabel="Delete policy"
      />
    </div>
  );
}
