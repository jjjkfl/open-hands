import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import type { Department } from '../lib/types';
import {
  Avatar,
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
} from '../components/ui';

type Designation = { id: number; title: string; level?: string | null; departmentId?: number | null; departmentName?: string | null; headcount: number };

export default function Departments() {
  const queryClient = useQueryClient();
  const [deptOpen, setDeptOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptForm, setDeptForm] = useState({ name: '', code: '', description: '', headEmployeeId: '' });
  const [deleteDept, setDeleteDept] = useState<Department | null>(null);
  const [desOpen, setDesOpen] = useState(false);
  const [desForm, setDesForm] = useState({ title: '', level: '', departmentId: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { data: departments, isLoading } = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/departments') });
  const { data: designations } = useQuery({ queryKey: ['designations'], queryFn: () => api.get<Designation[]>('/departments/designations') });
  const { data: people } = useQuery({ queryKey: ['employee-options'], queryFn: () => api.get<Array<{ id: number; fullName: string; empCode: string }>>('/employees/options') });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['departments'] });
    queryClient.invalidateQueries({ queryKey: ['designations'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['employees'] });
  };

  const saveDept = useMutation({
    mutationFn: () => {
      const payload = {
        name: deptForm.name,
        code: deptForm.code,
        description: deptForm.description || null,
        headEmployeeId: deptForm.headEmployeeId ? Number(deptForm.headEmployeeId) : null,
      };
      return editingDept ? api.patch(`/departments/${editingDept.id}`, payload) : api.post('/departments', payload);
    },
    onSuccess: () => {
      toast.success(editingDept ? 'Department updated' : 'Department created');
      setDeptOpen(false);
      setEditingDept(null);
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

  const deleteDeptMutation = useMutation({
    mutationFn: (id: number) => api.del(`/departments/${id}`),
    onSuccess: () => {
      toast.success('Department deleted');
      setDeleteDept(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not delete department'),
  });

  const saveDes = useMutation({
    mutationFn: () =>
      api.post('/departments/designations', {
        title: desForm.title,
        level: desForm.level || null,
        departmentId: desForm.departmentId ? Number(desForm.departmentId) : null,
      }),
    onSuccess: () => {
      toast.success('Designation added');
      setDesOpen(false);
      setDesForm({ title: '', level: '', departmentId: '' });
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not add designation'),
  });

  const openCreate = () => {
    setEditingDept(null);
    setDeptForm({ name: '', code: '', description: '', headEmployeeId: '' });
    setErrors({});
    setDeptOpen(true);
  };

  const openEdit = (d: Department) => {
    setEditingDept(d);
    setDeptForm({ name: d.name, code: d.code, description: d.description ?? '', headEmployeeId: d.headEmployeeId ? String(d.headEmployeeId) : '' });
    setErrors({});
    setDeptOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Departments & designations"
        description="Organise your company structure, assign department heads and maintain the designation catalogue."
        actions={<Button onClick={openCreate}><Plus className="h-4 w-4" /> Add department</Button>}
      />

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton h-40 w-full" />)}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(departments ?? []).map((d) => (
            <div key={d.id} className="card group p-5 transition hover:shadow-lift">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 font-display text-[13px] font-bold text-brand-700">
                    {d.code}
                  </span>
                  <div>
                    <h3 className="font-display text-[15px] font-semibold text-slate-900">{d.name}</h3>
                    <p className="text-[11.5px] text-slate-500">{d.headcount} employee{d.headcount === 1 ? '' : 's'}</p>
                  </div>
                </div>
                <div className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                  <button onClick={() => openEdit(d)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Edit department">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => setDeleteDept(d)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete department">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="mt-3 line-clamp-2 text-[12px] leading-5 text-slate-500">{d.description ?? 'No description'}</p>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                {d.headName ? (
                  <div className="flex items-center gap-2">
                    <Avatar name={d.headName} size="xs" color="#4f46e5" />
                    <div>
                      <p className="text-[11px] font-medium text-slate-700">{d.headName}</p>
                      <p className="text-[10px] text-slate-400">Department head</p>
                    </div>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400">No head assigned</span>
                )}
                <Badge tone="slate" size="sm"><Users className="h-3 w-3" /> {d.headcount}</Badge>
              </div>
            </div>
          ))}
        </div>
      )}

      <SectionCard
        title="Designations"
        description="Job titles used across the company"
        action={<Button size="sm" variant="secondary" onClick={() => setDesOpen(true)}><Plus className="h-3.5 w-3.5" /> Add designation</Button>}
        bodyClassName="p-0"
      >
        {(designations ?? []).length === 0 ? (
          <EmptyState compact icon={<Building2 className="h-5 w-5" />} title="No designations yet" />
        ) : (
          <Table>
            <thead><tr><th>Designation</th><th>Level</th><th>Department</th><th>Employees</th></tr></thead>
            <tbody>
              {(designations ?? []).map((d) => (
                <tr key={d.id}>
                  <td className="font-medium text-slate-800">{d.title}</td>
                  <td>{d.level ? <Badge tone="slate" size="sm">{d.level}</Badge> : '—'}</td>
                  <td className="text-[12.5px] text-slate-600">{d.departmentName ?? 'Company-wide'}</td>
                  <td className="text-[12.5px] text-slate-600">{d.headcount}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </SectionCard>

      <Modal
        open={deptOpen}
        onClose={() => setDeptOpen(false)}
        title={editingDept ? 'Edit department' : 'Add department'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeptOpen(false)}>Cancel</Button>
            <Button
              loading={saveDept.isPending}
              onClick={() => {
                if (!deptForm.name.trim() || !deptForm.code.trim()) {
                  setErrors({ name: !deptForm.name ? 'Name is required' : '', code: !deptForm.code ? 'Code is required' : '' });
                  return;
                }
                saveDept.mutate();
              }}
            >
              {editingDept ? 'Save changes' : 'Create department'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Department name" required error={errors.name}>
            <Input value={deptForm.name} error={!!errors.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} placeholder="Engineering" />
          </Field>
          <Field label="Short code" required error={errors.code} hint="2–12 characters, used in reports and badges.">
            <Input value={deptForm.code} error={!!errors.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value.toUpperCase() })} placeholder="ENG" />
          </Field>
          <Field label="Department head">
            <Select value={deptForm.headEmployeeId} onChange={(e) => setDeptForm({ ...deptForm, headEmployeeId: e.target.value })}>
              <option value="">Not assigned</option>
              {(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.fullName} ({p.empCode})</option>)}
            </Select>
          </Field>
          <Field label="Description">
            <Textarea value={deptForm.description} onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })} placeholder="What does this team own?" />
          </Field>
        </div>
      </Modal>

      <Modal
        open={desOpen}
        onClose={() => setDesOpen(false)}
        title="Add designation"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDesOpen(false)}>Cancel</Button>
            <Button loading={saveDes.isPending} onClick={() => desForm.title.trim() ? saveDes.mutate() : toast.error('Enter a title')}>Add designation</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Title" required>
            <Input value={desForm.title} onChange={(e) => setDesForm({ ...desForm, title: e.target.value })} placeholder="Senior Software Engineer" />
          </Field>
          <Field label="Level" hint="Optional grade such as L4 or M2.">
            <Input value={desForm.level} onChange={(e) => setDesForm({ ...desForm, level: e.target.value })} placeholder="L4" />
          </Field>
          <Field label="Department">
            <Select value={desForm.departmentId} onChange={(e) => setDesForm({ ...desForm, departmentId: e.target.value })}>
              <option value="">Company-wide</option>
              {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteDept}
        onClose={() => setDeleteDept(null)}
        onConfirm={() => deleteDept && deleteDeptMutation.mutate(deleteDept.id)}
        loading={deleteDeptMutation.isPending}
        title={`Delete ${deleteDept?.name ?? 'department'}?`}
        message="Departments with active employees cannot be deleted. Move employees to another department first."
        confirmLabel="Delete department"
      />
    </div>
  );
}
