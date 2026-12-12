import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Search, ShieldCheck, UserCog, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  EmptyState,
  Field,
  Input,
  PageHeader,
  SearchInput,
  SectionCard,
  Select,
  Table,
  TableSkeleton,
  Toggle,
} from '../components/ui';
import { ROLE_LABELS, formatDateTime } from '../lib/format';

type UserRow = {
  id: number;
  email: string;
  role: string;
  isActive: number;
  lastLoginAt?: string | null;
  employeeId?: number | null;
  firstName?: string | null;
  lastName?: string | null;
  empCode?: string | null;
  avatarColor?: string | null;
  departmentName?: string | null;
  name: string;
};

export default function UsersPage() {
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['users'], queryFn: () => api.get<UserRow[]>('/users') });

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: Record<string, unknown> }) => api.patch(`/users/${id}`, patch),
    onSuccess: () => {
      toast.success('Access updated');
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not update access'),
  });

  const rows = (data ?? []).filter((u) =>
    `${u.name} ${u.email} ${u.empCode ?? ''} ${u.departmentName ?? ''}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users & access"
        description="Control who can sign in and what they can do. Role changes take effect on the next request."
        actions={<Badge tone="violet"><ShieldCheck className="h-3.5 w-3.5" /> Super Administrator only</Badge>}
      />

      <SectionCard bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name, email or employee code…" className="w-full sm:w-[320px]" />
          <p className="ml-auto text-[12px] text-slate-500">{rows.length} accounts</p>
        </div>
        {isLoading ? (
          <TableSkeleton rows={8} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Users className="h-5 w-5" />} title="No accounts found" />
        ) : (
          <Table>
            <thead>
              <tr><th>User</th><th>Department</th><th>Role</th><th>Last sign-in</th><th>Active</th></tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const isSelf = u.id === me?.id;
                return (
                  <tr key={u.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={u.name} color={u.avatarColor ?? '#4f46e5'} size="sm" />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-800">
                            {u.name}
                            {isSelf && <Badge tone="blue" size="sm">You</Badge>}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">{u.email}{u.empCode ? ` · ${u.empCode}` : ''}</p>
                        </div>
                      </div>
                    </td>
                    <td className="text-[12.5px] text-slate-600">{u.departmentName ?? '—'}</td>
                    <td>
                      <Select
                        value={u.role}
                        disabled={isSelf || update.isPending}
                        className="h-9 w-[190px] text-[12.5px]"
                        onChange={(e) => update.mutate({ id: u.id, patch: { role: e.target.value } })}
                      >
                        {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </Select>
                    </td>
                    <td className="text-[12px] text-slate-500">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</td>
                    <td>
                      <button
                        disabled={isSelf || update.isPending}
                        onClick={() => update.mutate({ id: u.id, patch: { isActive: !u.isActive } })}
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition disabled:opacity-40 ${u.isActive ? 'bg-brand-600' : 'bg-slate-300'}`}
                        aria-label="Toggle account"
                      >
                        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${u.isActive ? 'translate-x-[18px]' : 'translate-x-[3px]'}`} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </SectionCard>

      <div className="grid gap-4 md:grid-cols-2">
        <SectionCard title="Role capabilities" icon={<UserCog className="h-4 w-4" />}>
          <div className="space-y-3">
            {[
              { role: 'Super Administrator', desc: 'Full access including company settings, user roles, audit log and all HR operations.' },
              { role: 'HR Manager', desc: 'Manage employees, attendance, leave policies, shifts, holidays, announcements and reports.' },
              { role: 'Department Manager', desc: 'View team attendance and roster, approve team leave and attendance corrections.' },
              { role: 'Employee', desc: 'Clock in/out, view own attendance, apply for leave, view directory and announcements.' },
            ].map((r) => (
              <div key={r.role} className="rounded-xl border border-slate-100 bg-slate-50/50 px-3.5 py-2.5">
                <p className="text-[12.5px] font-semibold text-slate-800">{r.role}</p>
                <p className="mt-0.5 text-[11.5px] leading-5 text-slate-500">{r.desc}</p>
              </div>
            ))}
          </div>
        </SectionCard>
        <SectionCard title="Account safety" icon={<KeyRound className="h-4 w-4" />}>
          <div className="space-y-3">
            <Alert tone="info">Deactivating an account immediately invalidates its sessions. The employee record is preserved for audit and payroll history.</Alert>
            <Alert tone="warning">At least one active Super Administrator must always exist. Self-deactivation and self-demotion are blocked.</Alert>
            <p className="text-[11.5px] leading-5 text-slate-500">
              To reset an employee's password, open their profile and use <span className="font-semibold text-slate-700">Reset password</span>. They will be prompted to change it at next sign-in.
            </p>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
