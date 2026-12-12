import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Download,
  Filter,
  LayoutGrid,
  List,
  Mail,
  MapPin,
  Phone,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, downloadFile } from '../lib/api';
import type { Department, Employee, Pagination as PaginationType } from '../lib/types';
import { useAuth } from '../lib/auth';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  Field,
  PageHeader,
  Pagination,
  SearchInput,
  SectionCard,
  SegmentedControl,
  Select,
  Table,
  TableSkeleton,
  cx,
} from '../components/ui';
import { EMPLOYMENT_TYPE_LABELS, STATUS_LABELS, WORK_MODE_LABELS, formatDate, toTitle } from '../lib/format';

type ListResponse = { data: Employee[]; pagination: PaginationType };

const statusTone: Record<string, 'green' | 'amber' | 'blue' | 'slate'> = {
  active: 'green',
  probation: 'amber',
  notice_period: 'blue',
  terminated: 'slate',
};

export default function Employees() {
  const { user } = useAuth();
  const isHR = user?.role === 'super_admin' || user?.role === 'hr_manager';
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [debounced, setDebounced] = useState(search);
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState('active');
  const [employmentType, setEmploymentType] = useState('');
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'table' | 'grid'>('table');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debounced, departmentId, status, employmentType]);

  useEffect(() => {
    if (params.get('search') !== null) {
      setSearch(params.get('search') ?? '');
      params.delete('search');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const { data: departments } = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/departments') });
  const { data, isLoading } = useQuery({
    queryKey: ['employees', debounced, departmentId, status, employmentType, page],
    queryFn: () =>
      api.get<ListResponse>('/employees', {
        search: debounced || undefined,
        departmentId: departmentId || undefined,
        status: status === 'all' ? 'all' : status,
        employmentType: employmentType || undefined,
        page,
        pageSize: 12,
        sort: 'name',
      }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="People directory"
        description={`${data?.pagination.total ?? '—'} employees across ${departments?.length ?? 0} departments.`}
        actions={
          <>
            {isHR && (
              <>
                <Button
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await downloadFile('/reports/employees/export', 'employees.csv');
                      toast.success('Employee list exported');
                    } catch (e) {
                      toast.error(e instanceof ApiError ? e.message : 'Export failed');
                    }
                  }}
                >
                  <Download className="h-4 w-4" /> Export
                </Button>
                <Link to="/employees/new"><Button><UserPlus className="h-4 w-4" /> Onboard employee</Button></Link>
              </>
            )}
          </>
        }
      />

      <SectionCard bodyClassName="p-0">
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name, code, email or phone…" className="w-full sm:w-[300px]" />
          <Field label="Department" className="w-full sm:w-[180px]">
            <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">All departments</option>
              {(departments ?? []).map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status" className="w-full sm:w-[150px]">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">Active</option>
              <option value="probation">Probation</option>
              <option value="notice_period">Notice period</option>
              <option value="terminated">Exited</option>
              <option value="all">All statuses</option>
            </Select>
          </Field>
          <Field label="Type" className="w-full sm:w-[150px]">
            <Select value={employmentType} onChange={(e) => setEmploymentType(e.target.value)}>
              <option value="">All types</option>
              {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
          </Field>
          <div className="ml-auto hidden sm:block">
            <SegmentedControl
              value={view}
              onChange={setView}
              options={[
                { value: 'table', label: 'Table' },
                { value: 'grid', label: 'Cards' },
              ]}
            />
          </div>
        </div>

        {isLoading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : (data?.data?.length ?? 0) === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No employees match these filters"
            description="Try clearing the search or choosing a different department."
            action={<Button variant="secondary" size="sm" onClick={() => { setSearch(''); setDepartmentId(''); setStatus('all'); setEmploymentType(''); }}>Clear filters</Button>}
          />
        ) : view === 'table' ? (
          <Table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Department</th>
                <th>Designation</th>
                <th>Manager</th>
                <th>Joined</th>
                <th>Work mode</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data?.data.map((e) => (
                <tr key={e.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar name={e.fullName} color={e.avatarColor} size="md" />
                      <div className="min-w-0">
                        <Link to={`/employees/${e.id}`} className="block truncate text-[13px] font-semibold text-slate-800 hover:text-brand-700">
                          {e.fullName}
                        </Link>
                        <p className="truncate text-[11.5px] text-slate-500">{e.empCode} · {e.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="text-[12.5px] text-slate-600">{e.departmentName ?? '—'}</td>
                  <td className="text-[12.5px] text-slate-600">{e.designationTitle ?? '—'}</td>
                  <td className="text-[12.5px] text-slate-600">{e.managerName ?? '—'}</td>
                  <td className="text-[12.5px] text-slate-500">{formatDate(e.joinDate, 'dd MMM yyyy')}</td>
                  <td className="text-[12px] text-slate-500">{WORK_MODE_LABELS[e.workMode] ?? toTitle(e.workMode)}</td>
                  <td><Badge tone={statusTone[e.status] ?? 'slate'} dot>{STATUS_LABELS[e.status] ?? toTitle(e.status)}</Badge></td>
                  <td className="text-right">
                    <Link to={`/employees/${e.id}`}><Button size="sm" variant="secondary">View</Button></Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {data?.data.map((e) => (
              <Link key={e.id} to={`/employees/${e.id}`} className="group rounded-2xl border border-slate-200 p-4 transition hover:border-brand-300 hover:shadow-lift">
                <div className="flex items-start gap-3">
                  <Avatar name={e.fullName} color={e.avatarColor} size="lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold text-slate-900 group-hover:text-brand-700">{e.fullName}</p>
                    <p className="truncate text-[12px] text-slate-500">{e.designationTitle ?? '—'}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge tone="slate" size="sm">{e.departmentName ?? '—'}</Badge>
                      <Badge tone={statusTone[e.status] ?? 'slate'} size="sm" dot>{STATUS_LABELS[e.status] ?? toTitle(e.status)}</Badge>
                    </div>
                  </div>
                </div>
                <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-[11.5px] text-slate-500">
                  <p className="flex items-center gap-2 truncate"><Mail className="h-3.5 w-3.5 text-slate-400" /> {e.email}</p>
                  {e.phone && <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-slate-400" /> {e.phone}</p>}
                  <p className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 text-slate-400" /> {e.workLocation ?? 'Bengaluru'} · {WORK_MODE_LABELS[e.workMode] ?? toTitle(e.workMode)}</p>
                </div>
              </Link>
            ))}
          </div>
        )}

        {data && data.data.length > 0 && (
          <Pagination page={data.pagination.page} totalPages={data.pagination.totalPages} total={data.pagination.total} pageSize={data.pagination.pageSize} onChange={setPage} />
        )}
      </SectionCard>
    </div>
  );
}
