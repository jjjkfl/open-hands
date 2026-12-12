import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, ScrollText, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import type { Pagination } from '../lib/types';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination as PaginationBar,
  SearchInput,
  SectionCard,
  Select,
  Table,
  TableSkeleton,
} from '../components/ui';
import { formatDateTime, todayISO, toTitle } from '../lib/format';

type AuditRow = {
  id: number;
  actorId?: number | null;
  actorName?: string | null;
  action: string;
  entity: string;
  entityId?: number | null;
  summary?: string | null;
  meta?: Record<string, unknown> | null;
  ip?: string | null;
  createdAt: string;
};

const actionTone = (action: string): 'green' | 'red' | 'amber' | 'blue' | 'violet' | 'slate' => {
  if (action.includes('delete') || action.includes('reject') || action.includes('lock')) return 'red';
  if (action.includes('create') || action.includes('approve') || action.includes('login')) return 'green';
  if (action.includes('update') || action.includes('mark') || action.includes('assign')) return 'blue';
  if (action.includes('password')) return 'amber';
  return 'slate';
};

export default function AuditPage() {
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('all');
  const [entity, setEntity] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AuditRow | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['audit', search, action, entity, from, to, page],
    queryFn: () =>
      api.get<{ data: AuditRow[]; actions: string[]; entities: string[]; pagination: Pagination }>('/audit', {
        search: search || undefined,
        action: action === 'all' ? undefined : action,
        entity: entity === 'all' ? undefined : entity,
        from: from || undefined,
        to: to || undefined,
        page,
        pageSize: 25,
      }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit log"
        description="Every sensitive action across the workspace, with actor, IP and timestamp."
        actions={<Badge tone="violet"><ShieldCheck className="h-3.5 w-3.5" /> Immutable trail</Badge>}
      />

      <SectionCard bodyClassName="p-0">
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search summary or actor…" className="w-full sm:w-[280px]" />
          <Field label="Action" className="w-[180px]">
            <Select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
              <option value="all">All actions</option>
              {(data?.actions ?? []).map((a) => <option key={a} value={a}>{toTitle(a)}</option>)}
            </Select>
          </Field>
          <Field label="Entity" className="w-[160px]">
            <Select value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }}>
              <option value="all">All entities</option>
              {(data?.entities ?? []).map((a) => <option key={a} value={a}>{toTitle(a)}</option>)}
            </Select>
          </Field>
          <Field label="From" className="w-[145px]"><Input type="date" value={from} max={to || todayISO()} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></Field>
          <Field label="To" className="w-[145px]"><Input type="date" value={to} min={from} max={todayISO()} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></Field>
        </div>

        {isLoading ? (
          <TableSkeleton rows={10} cols={5} />
        ) : (data?.data ?? []).length === 0 ? (
          <EmptyState icon={<ScrollText className="h-5 w-5" />} title="No audit entries" description="Try widening the filters." />
        ) : (
          <Table>
            <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Summary</th><th>IP</th><th /></tr></thead>
            <tbody>
              {data?.data.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap text-[12px] text-slate-500">{formatDateTime(a.createdAt)}</td>
                  <td className="text-[12.5px] font-medium text-slate-800">{a.actorName ?? 'System'}</td>
                  <td><Badge tone={actionTone(a.action)} size="sm">{toTitle(a.action)}</Badge></td>
                  <td className="text-[12px] text-slate-600">{toTitle(a.entity)}{a.entityId ? ` #${a.entityId}` : ''}</td>
                  <td className="max-w-[360px] text-[12.5px] text-slate-600">{a.summary ?? '—'}</td>
                  <td className="whitespace-nowrap font-mono text-[11px] text-slate-400">{a.ip ?? '—'}</td>
                  <td className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setDetail(a)}><Eye className="h-3.5 w-3.5" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}

        {data && data.data.length > 0 && (
          <PaginationBar page={data.pagination.page} totalPages={data.pagination.totalPages} total={data.pagination.total} pageSize={data.pagination.pageSize} onChange={setPage} />
        )}
      </SectionCard>

      <Modal open={!!detail} onClose={() => setDetail(null)} title="Audit entry" size="md" footer={<Button variant="secondary" onClick={() => setDetail(null)}>Close</Button>}>
        {detail && (
          <div className="space-y-3 text-[12.5px]">
            <div className="grid grid-cols-2 gap-3">
              <div><p className="text-[10.5px] uppercase tracking-wide text-slate-400">Timestamp</p><p className="font-medium text-slate-800">{formatDateTime(detail.createdAt)}</p></div>
              <div><p className="text-[10.5px] uppercase tracking-wide text-slate-400">Actor</p><p className="font-medium text-slate-800">{detail.actorName ?? 'System'}</p></div>
              <div><p className="text-[10.5px] uppercase tracking-wide text-slate-400">Action</p><p className="font-medium text-slate-800">{toTitle(detail.action)}</p></div>
              <div><p className="text-[10.5px] uppercase tracking-wide text-slate-400">Entity</p><p className="font-medium text-slate-800">{toTitle(detail.entity)} {detail.entityId ? `#${detail.entityId}` : ''}</p></div>
              <div><p className="text-[10.5px] uppercase tracking-wide text-slate-400">IP address</p><p className="font-mono text-[11.5px] text-slate-700">{detail.ip ?? '—'}</p></div>
            </div>
            <div>
              <p className="text-[10.5px] uppercase tracking-wide text-slate-400">Summary</p>
              <p className="mt-0.5 text-slate-700">{detail.summary ?? '—'}</p>
            </div>
            {detail.meta && (
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-slate-400">Details</p>
                <pre className="mt-1 max-h-60 overflow-auto rounded-xl bg-slate-900 p-3 text-[11px] leading-5 text-slate-200">{JSON.stringify(detail.meta, null, 2)}</pre>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
