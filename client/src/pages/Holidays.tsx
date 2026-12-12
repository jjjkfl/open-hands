import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, MapPin, Pencil, Plus, Sun, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import type { Holiday } from '../lib/types';
import { useAuth } from '../lib/auth';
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
  Skeleton,
  Textarea,
  cx,
} from '../components/ui';
import { formatDate, todayISO, toTitle } from '../lib/format';

const typeTone = { public: 'teal', optional: 'amber', restricted: 'violet' } as const;

export default function Holidays() {
  const { user } = useAuth();
  const isHR = user?.role === 'super_admin' || user?.role === 'hr_manager';
  const queryClient = useQueryClient();
  const [year, setYear] = useState(Number(todayISO().slice(0, 4)));
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [form, setForm] = useState({ name: '', date: todayISO(), type: 'public', description: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [remove, setRemove] = useState<Holiday | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ['holidays', year], queryFn: () => api.get<Holiday[]>('/holidays', { year }) });
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['holidays'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['leave-calendar'] });
  };

  const save = useMutation({
    mutationFn: () => {
      const payload = { name: form.name, date: form.date, type: form.type, description: form.description || null };
      return editing ? api.patch(`/holidays/${editing.id}`, payload) : api.post('/holidays', payload);
    },
    onSuccess: () => {
      toast.success(editing ? 'Holiday updated' : 'Holiday added');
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

  const del = useMutation({
    mutationFn: (id: number) => api.del(`/holidays/${id}`),
    onSuccess: () => {
      toast.success('Holiday removed');
      setRemove(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not delete'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', date: todayISO(), type: 'public', description: '' });
    setErrors({});
    setOpen(true);
  };
  const openEdit = (h: Holiday) => {
    setEditing(h);
    setForm({ name: h.name, date: h.date, type: h.type, description: h.description ?? '' });
    setErrors({});
    setOpen(true);
  };

  const grouped = (data ?? []).reduce<Record<string, Holiday[]>>((acc, h) => {
    const key = h.date.slice(0, 7);
    acc[key] = acc[key] ?? [];
    acc[key].push(h);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <PageHeader
        title="Holiday calendar"
        description="Company holidays for the year. Weekly offs are configured per shift."
        actions={
          <>
            <Select value={String(year)} onChange={(e) => setYear(Number(e.target.value))} className="w-[120px]">
              {[Number(todayISO().slice(0, 4)) - 1, Number(todayISO().slice(0, 4)), Number(todayISO().slice(0, 4)) + 1].map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </Select>
            {isHR && <Button onClick={openCreate}><Plus className="h-4 w-4" /> Add holiday</Button>}
          </>
        }
      />

      <div className="flex flex-wrap gap-3">
        <Badge tone="teal" dot>Public holiday</Badge>
        <Badge tone="amber" dot>Optional holiday</Badge>
        <Badge tone="violet" dot>Restricted holiday</Badge>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-56 w-full" />)}
        </div>
      ) : (data ?? []).length === 0 ? (
        <SectionCard>
          <EmptyState icon={<Sun className="h-5 w-5" />} title={`No holidays configured for ${year}`} description={isHR ? 'Add public and optional holidays for your company.' : 'HR has not published the holiday calendar yet.'} />
        </SectionCard>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Object.entries(grouped).map(([month, items]) => (
            <SectionCard key={month} title={formatDate(`${month}-01`, 'MMMM yyyy')} description={`${items.length} holiday${items.length === 1 ? '' : 's'}`} bodyClassName="p-0">
              <div className="divide-y divide-slate-100">
                {items.map((h) => {
                  const past = h.date < todayISO();
                  return (
                    <div key={h.id} className={cx('group flex items-center gap-3 px-4 py-3', past && 'opacity-55')}>
                      <div className={cx('flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl', h.type === 'public' ? 'bg-teal-50 text-teal-700' : h.type === 'optional' ? 'bg-amber-50 text-amber-700' : 'bg-violet-50 text-violet-700')}>
                        <span className="text-[14px] font-bold leading-none">{h.date.slice(8, 10)}</span>
                        <span className="text-[9px] font-semibold uppercase">{formatDate(h.date, 'MMM')}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold text-slate-800">{h.name}</p>
                        <p className="flex items-center gap-1 text-[11px] text-slate-500">
                          {formatDate(h.date, 'EEEE')} · {toTitle(h.type)}
                        </p>
                        {h.description && <p className="mt-0.5 truncate text-[10.5px] text-slate-400">{h.description}</p>}
                      </div>
                      {isHR && (
                        <div className="flex gap-0.5 opacity-0 transition group-hover:opacity-100">
                          <button onClick={() => openEdit(h)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><Pencil className="h-3.5 w-3.5" /></button>
                          <button onClick={() => setRemove(h)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Edit holiday' : 'Add holiday'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={save.isPending} onClick={() => {
              if (!form.name.trim()) return setErrors({ name: 'Holiday name is required' });
              save.mutate();
            }}>Save holiday</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Holiday name" required error={errors.name}>
            <Input value={form.name} error={!!errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Diwali" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date" required error={errors.date}>
              <Input type="date" value={form.date} error={!!errors.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </Field>
            <Field label="Type">
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="public">Public holiday</option>
                <option value="optional">Optional holiday</option>
                <option value="restricted">Restricted holiday</option>
              </Select>
            </Field>
          </div>
          <Field label="Description"><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Optional note for employees" /></Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!remove}
        onClose={() => setRemove(null)}
        onConfirm={() => remove && del.mutate(remove.id)}
        loading={del.isPending}
        title={`Remove ${remove?.name ?? 'holiday'}?`}
        message="Attendance already recorded on this date is not changed. Future attendance will treat the day as working."
        confirmLabel="Remove holiday"
      />
    </div>
  );
}
