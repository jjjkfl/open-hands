import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Pencil, Pin, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import type { Announcement, Department } from '../lib/types';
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
  Progress,
  Select,
  Skeleton,
  Textarea,
  Toggle,
  cx,
} from '../components/ui';
import { formatDate, timeAgo, toTitle } from '../lib/format';

const categoryTone: Record<string, 'red' | 'blue' | 'green' | 'amber' | 'violet' | 'slate'> = {
  urgent: 'red',
  policy: 'blue',
  event: 'violet',
  celebration: 'amber',
  payroll: 'green',
  general: 'slate',
};

export default function Announcements() {
  const { user } = useAuth();
  const isHR = user?.role === 'super_admin' || user?.role === 'hr_manager';
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [remove, setRemove] = useState<Announcement | null>(null);
  const [form, setForm] = useState({
    title: '',
    body: '',
    category: 'general',
    audience: 'all',
    departmentId: '',
    priority: 'normal',
    isPinned: false,
    expiresAt: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery({ queryKey: ['announcements'], queryFn: () => api.get<Announcement[]>('/announcements') });
  const { data: departments } = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/departments') });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['announcements'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['me'] });
  };

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        title: form.title,
        body: form.body,
        category: form.category,
        audience: form.audience,
        departmentId: form.audience === 'department' && form.departmentId ? Number(form.departmentId) : null,
        priority: form.priority,
        isPinned: form.isPinned,
        expiresAt: form.expiresAt || null,
      };
      return editing ? api.patch(`/announcements/${editing.id}`, payload) : api.post('/announcements', payload);
    },
    onSuccess: () => {
      toast.success(editing ? 'Announcement updated' : 'Announcement published');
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
    mutationFn: (id: number) => api.del(`/announcements/${id}`),
    onSuccess: () => {
      toast.success('Announcement deleted');
      setRemove(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not delete'),
  });

  const markRead = async (id: number) => {
    try {
      await api.post(`/announcements/${id}/read`);
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
    } catch {
      /* non-blocking */
    }
  };

  const toggleExpand = (a: Announcement) => {
    const next = expanded === a.id ? null : a.id;
    setExpanded(next);
    if (next && !a.isRead) markRead(a.id);
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ title: '', body: '', category: 'general', audience: 'all', departmentId: '', priority: 'normal', isPinned: false, expiresAt: '' });
    setErrors({});
    setOpen(true);
  };
  const openEdit = (a: Announcement) => {
    setEditing(a);
    setForm({
      title: a.title,
      body: a.body,
      category: a.category,
      audience: a.audience,
      departmentId: a.departmentId ? String(a.departmentId) : '',
      priority: a.priority,
      isPinned: !!a.isPinned,
      expiresAt: a.expiresAt ?? '',
    });
    setErrors({});
    setOpen(true);
  };

  const categories = ['all', 'general', 'policy', 'event', 'celebration', 'payroll', 'urgent'];
  const items = (data ?? []).filter((a) => filter === 'all' || a.category === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Announcements"
        description="Company updates, policy changes and celebrations — all in one place."
        actions={isHR ? <Button onClick={openCreate}><Plus className="h-4 w-4" /> New announcement</Button> : undefined}
      />

      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setFilter(c)}
            className={cx(
              'rounded-full px-3.5 py-1.5 text-[12px] font-medium transition',
              filter === c ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            )}
          >
            {toTitle(c)}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-36 w-full" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState icon={<Megaphone className="h-5 w-5" />} title="No announcements" description={isHR ? 'Publish an update for your team.' : 'Company updates will appear here.'} />
      ) : (
        <div className="space-y-3">
          {items.map((a) => {
            const isOpen = expanded === a.id;
            return (
              <article key={a.id} className={cx('card overflow-hidden transition', !a.isRead && 'ring-1 ring-brand-200')}>
                <div className="flex items-start gap-4 p-5">
                  <div className={cx('mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', a.priority === 'high' ? 'bg-rose-50 text-rose-600' : 'bg-brand-50 text-brand-600')}>
                    <Megaphone className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {a.isPinned ? <Pin className="h-3.5 w-3.5 rotate-45 text-amber-500" /> : null}
                      <h3 className="font-display text-[15px] font-semibold text-slate-900">{a.title}</h3>
                      <Badge tone={categoryTone[a.category] ?? 'slate'} size="sm">{toTitle(a.category)}</Badge>
                      {a.priority === 'high' && <Badge tone="red" size="sm">Important</Badge>}
                      {!a.isRead && <Badge tone="blue" size="sm">New</Badge>}
                    </div>
                    <p className="mt-1 text-[11.5px] text-slate-500">
                      {a.authorName} · {timeAgo(a.publishedAt)}
                      {a.departmentName ? ` · ${a.departmentName}` : a.audience === 'managers' ? ' · Managers' : ''}
                      {a.expiresAt ? ` · visible until ${formatDate(a.expiresAt)}` : ''}
                    </p>
                    <p className={cx('mt-2 whitespace-pre-line text-[13px] leading-6 text-slate-600', !isOpen && 'line-clamp-2')}>{a.body}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <button onClick={() => toggleExpand(a)} className="text-[12px] font-semibold text-brand-600 hover:text-brand-700">
                        {isOpen ? 'Show less' : 'Read more'}
                      </button>
                      {isHR && a.audienceSize ? (
                        <span className="flex items-center gap-2 text-[11px] text-slate-400">
                          <Users className="h-3 w-3" /> {a.readCount}/{a.audienceSize} read
                          <Progress className="w-16" value={((a.readCount ?? 0) / (a.audienceSize || 1)) * 100} tone="green" />
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {isHR && (
                    <div className="flex shrink-0 gap-1">
                      <button onClick={() => openEdit(a)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></button>
                      <button onClick={() => setRemove(a)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Edit announcement' : 'Publish announcement'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={save.isPending} onClick={() => {
              const e: Record<string, string> = {};
              if (form.title.trim().length < 3) e.title = 'Title is required';
              if (form.body.trim().length < 10) e.body = 'Write at least a short message';
              if (form.audience === 'department' && !form.departmentId) e.departmentId = 'Select a department';
              setErrors(e);
              if (Object.keys(e).length) return;
              save.mutate();
            }}>{editing ? 'Save changes' : 'Publish'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Title" required error={errors.title}>
            <Input value={form.title} error={!!errors.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Updated hybrid working policy" />
          </Field>
          <Field label="Message" required error={errors.body}>
            <Textarea value={form.body} error={!!errors.body} className="min-h-[160px]" onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Share the details with your team…" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category">
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {['general', 'policy', 'event', 'celebration', 'payroll', 'urgent'].map((c) => <option key={c} value={c}>{toTitle(c)}</option>)}
              </Select>
            </Field>
            <Field label="Audience">
              <Select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
                <option value="all">Everyone</option>
                <option value="department">Specific department</option>
                <option value="managers">Managers only</option>
              </Select>
            </Field>
            {form.audience === 'department' && (
              <Field label="Department" required error={errors.departmentId}>
                <Select value={form.departmentId} error={!!errors.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                  <option value="">Select department</option>
                  {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            )}
            <Field label="Priority">
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="normal">Normal</option>
                <option value="high">High / important</option>
              </Select>
            </Field>
            <Field label="Expires on" hint="Optional — hides the announcement after this date.">
              <Input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
            </Field>
          </div>
          <Toggle checked={form.isPinned} onChange={(v) => setForm({ ...form, isPinned: v })} label="Pin to top" description="Pinned announcements appear first for everyone." />
          {!editing && <Alert tone="info">Publishing sends an in-app notification to the selected audience.</Alert>}
        </div>
      </Modal>

      <ConfirmDialog
        open={!!remove}
        onClose={() => setRemove(null)}
        onConfirm={() => remove && del.mutate(remove.id)}
        loading={del.isPending}
        title="Delete announcement?"
        message="This removes the announcement for everyone. Read receipts will also be deleted."
        confirmLabel="Delete"
      />
    </div>
  );
}
