import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileClock,
  Inbox,
  MessageSquare,
  ShieldCheck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../lib/api';
import type { Correction, LeaveRequest } from '../lib/types';
import { useAuth } from '../lib/auth';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  EmptyState,
  Field,
  LeaveStatusBadge,
  Modal,
  PageHeader,
  SectionCard,
  SegmentedControl,
  Skeleton,
  StatusBadge,
  TableSkeleton,
  Tabs,
  Textarea,
  cx,
} from '../components/ui';
import { formatDate, formatDateTime, formatTime, timeAgo, toTitle } from '../lib/format';

type Decision = { type: 'leave' | 'correction'; id: number; action: 'approve' | 'reject'; name: string } | null;

function StepTimeline({ steps }: { steps: NonNullable<LeaveRequest['steps']> }) {
  return (
    <ol className="relative space-y-3 border-l border-slate-200 pl-5">
      {steps.map((s) => (
        <li key={s.id} className="relative">
          <span
            className={cx(
              'absolute -left-[26px] top-0.5 flex h-3 w-3 items-center justify-center rounded-full ring-4 ring-white',
              s.status === 'approved' ? 'bg-emerald-500' : s.status === 'rejected' ? 'bg-rose-500' : s.status === 'pending' ? 'bg-amber-400' : 'bg-slate-300'
            )}
          />
          <p className="text-[12.5px] font-semibold text-slate-800">
            {s.approverRole} · {s.approverName}
          </p>
          <p className="text-[11px] text-slate-500">
            {s.status === 'pending' ? 'Awaiting decision' : toTitle(s.status)}
            {s.actedAt ? ` · ${formatDateTime(s.actedAt)}` : ''}
          </p>
          {s.comment && <p className="mt-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11.5px] italic text-slate-600">“{s.comment}”</p>}
        </li>
      ))}
    </ol>
  );
}

export default function Approvals() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'corrections' ? 'corrections' : 'leave';
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('pending');
  const [decision, setDecision] = useState<Decision>(null);
  const [note, setNote] = useState('');
  const [detail, setDetail] = useState<LeaveRequest | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);

  const { data: leaveRequests, isLoading: leaveLoading } = useQuery({
    queryKey: ['approvals-leave', status],
    queryFn: () => api.get<LeaveRequest[]>('/leave/requests', { scope: 'team', status }),
    enabled: tab === 'leave',
  });
  const { data: pendingLeave } = useQuery({
    queryKey: ['approvals-leave', 'pending'],
    queryFn: () => api.get<LeaveRequest[]>('/leave/requests', { scope: 'team', status: 'pending' }),
  });
  const { data: corrections, isLoading: correctionsLoading } = useQuery({
    queryKey: ['approvals-corrections', status],
    queryFn: () => api.get<Correction[]>('/attendance/corrections', { scope: 'team', status }),
    enabled: tab === 'corrections',
  });
  const { data: pendingCorrections } = useQuery({
    queryKey: ['approvals-corrections', 'pending'],
    queryFn: () => api.get<Correction[]>('/attendance/corrections', { scope: 'team', status: 'pending' }),
  });
  const { data: leaveDetail } = useQuery({
    queryKey: ['leave-detail', detailId],
    queryFn: () => api.get<LeaveRequest>(`/leave/requests/${detailId}`),
    enabled: !!detailId,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['approvals-leave'] });
    queryClient.invalidateQueries({ queryKey: ['approvals-corrections'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
    queryClient.invalidateQueries({ queryKey: ['leave-requests'] });
  };

  const decide = useMutation({
    mutationFn: async () => {
      if (!decision) return;
      const path = decision.type === 'leave' ? `/leave/requests/${decision.id}/${decision.action}` : `/attendance/corrections/${decision.id}/${decision.action}`;
      return api.post(path, { note: note || null });
    },
    onSuccess: () => {
      toast.success(decision?.action === 'approve' ? 'Approved' : 'Rejected');
      setDecision(null);
      setNote('');
      setDetail(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Action failed'),
  });

  const openDecision = (d: Decision) => {
    setDecision(d);
    setNote('');
  };

  const correctionPendingCount = pendingCorrections?.length ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approvals"
        description="Review time-off and attendance regularisation requests from your team."
        actions={
          <SegmentedControl
            value={status}
            onChange={setStatus}
            options={[
              { value: 'pending', label: 'Pending' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'all', label: 'All' },
            ]}
          />
        }
      />

      <div className="card overflow-hidden">
        <Tabs
          className="px-2"
          value={tab}
          onChange={(k) => setParams({ tab: k })}
          items={[
            { key: 'leave', label: 'Leave requests', count: pendingLeave?.filter((r) => r.canAct).length ?? 0 },
            { key: 'corrections', label: 'Attendance corrections', count: correctionPendingCount },
          ]}
        />
        {tab === 'leave' ? (
          leaveLoading ? (
            <TableSkeleton rows={5} cols={5} />
          ) : (leaveRequests ?? []).length === 0 ? (
            <EmptyState
              icon={<Inbox className="h-5 w-5" />}
              title={status === 'pending' ? 'No leave requests pending' : 'No requests in this view'}
              description={status === 'pending' ? 'Your queue is clear. New requests will appear here.' : 'Try a different status filter.'}
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {(leaveRequests ?? []).map((r) => (
                <div key={r.id} className="flex flex-col gap-3 px-4 py-4 transition hover:bg-slate-50/60 sm:flex-row sm:items-center sm:px-5">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <Avatar name={r.employeeName} color={r.avatarColor} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/employees/${r.employeeId}`} className="text-[13.5px] font-semibold text-slate-800 hover:text-brand-700">
                          {r.employeeName}
                        </Link>
                        <Badge tone="slate" size="sm" className="border-0" >
                          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: r.leaveColor }} /> {r.leaveType}
                        </Badge>
                        <LeaveStatusBadge status={r.status} />
                      </div>
                      <p className="mt-1 text-[12.5px] text-slate-600">
                        {formatDate(r.fromDate, 'dd MMM')} – {formatDate(r.toDate, 'dd MMM yyyy')} · <span className="font-semibold">{r.days} day{r.days === 1 ? '' : 's'}</span>
                        {r.isHalfDay ? ' (half day)' : ''}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[12px] text-slate-500">{r.reason}</p>
                      <p className="mt-1 text-[10.5px] text-slate-400">
                        Applied {timeAgo(r.appliedAt)} · Step {Math.min(r.currentStep, r.totalSteps)} of {r.totalSteps}
                        {r.pendingApproverRole ? ` · with ${r.pendingApproverRole}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 pl-13 sm:pl-0">
                    <Button variant="ghost" size="sm" onClick={() => setDetailId(r.id)}>
                      Details <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                    {r.status === 'pending' && r.canAct && (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => openDecision({ type: 'leave', id: r.id, action: 'reject', name: r.employeeName ?? '' })}>
                          <X className="h-3.5 w-3.5" /> Reject
                        </Button>
                        <Button size="sm" onClick={() => openDecision({ type: 'leave', id: r.id, action: 'approve', name: r.employeeName ?? '' })}>
                          <Check className="h-3.5 w-3.5" /> Approve
                        </Button>
                      </>
                    )}
                    {r.status === 'pending' && !r.canAct && (
                      <Badge tone="slate" size="sm">With {r.pendingApproverRole ?? 'approver'}</Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : correctionsLoading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : (corrections ?? []).length === 0 ? (
          <EmptyState
            icon={<FileClock className="h-5 w-5" />}
            title={status === 'pending' ? 'No corrections pending' : 'No corrections in this view'}
            description="Attendance regularisation requests from your team will appear here."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {(corrections ?? []).map((c) => (
              <div key={c.id} className="flex flex-col gap-3 px-4 py-4 transition hover:bg-slate-50/60 sm:flex-row sm:items-center sm:px-5">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <Avatar name={c.employeeName} color={c.avatarColor} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/employees/${c.employeeId}`} className="text-[13.5px] font-semibold text-slate-800 hover:text-brand-700">
                        {c.employeeName}
                      </Link>
                      <LeaveStatusBadge status={c.status} />
                      {c.attendanceStatus && <StatusBadge status={c.attendanceStatus} size="sm" />}
                    </div>
                    <p className="mt-1 text-[12.5px] text-slate-600">
                      Correction for <span className="font-semibold">{formatDate(c.date, 'dd MMM yyyy')}</span> · requested{' '}
                      <span className="font-mono text-[11.5px]">{c.requestedIn ?? '—'} → {c.requestedOut ?? '—'}</span>
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[12px] text-slate-500">{c.reason}</p>
                    <p className="mt-1 text-[10.5px] text-slate-400">
                      Raised {timeAgo(c.createdAt)}
                      {c.clockIn ? ` · current punch ${formatTime(c.clockIn)} → ${c.clockOut ? formatTime(c.clockOut) : '—'}` : ' · no punch recorded'}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2 pl-13 sm:pl-0">
                  {c.status === 'pending' ? (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => openDecision({ type: 'correction', id: c.id, action: 'reject', name: c.employeeName })}>
                        <X className="h-3.5 w-3.5" /> Reject
                      </Button>
                      <Button size="sm" onClick={() => openDecision({ type: 'correction', id: c.id, action: 'approve', name: c.employeeName })}>
                        <Check className="h-3.5 w-3.5" /> Approve
                      </Button>
                    </>
                  ) : (
                    <div className="text-right text-[11px] text-slate-400">
                      <p>{c.reviewerName ? `By ${c.reviewerName}` : ''}</p>
                      {c.reviewedAt && <p>{formatDate(c.reviewedAt.slice(0, 10), 'dd MMM')}</p>}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Decision modal */}
      <Modal
        open={!!decision}
        onClose={() => setDecision(null)}
        title={decision?.action === 'approve' ? 'Approve request' : 'Reject request'}
        description={decision ? `${decision.name} · ${decision.type === 'leave' ? 'Leave request' : 'Attendance correction'}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDecision(null)}>Cancel</Button>
            <Button
              variant={decision?.action === 'reject' ? 'danger' : 'primary'}
              onClick={() => {
                if (decision?.action === 'reject' && !note.trim()) {
                  toast.error('Add a note explaining the rejection');
                  return;
                }
                decide.mutate();
              }}
              loading={decide.isPending}
            >
              {decision?.action === 'approve' ? 'Confirm approval' : 'Confirm rejection'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {decision?.action === 'approve' ? (
            <Alert tone="info">
              {decision?.type === 'leave'
                ? 'The employee and next approver will be notified. Approved leave is reflected in attendance immediately.'
                : 'Approving will update the employee’s attendance record with the corrected punch times.'}
            </Alert>
          ) : (
            <Alert tone="warning">Rejection requires a note. The employee will see it on their request.</Alert>
          )}
          <Field label={decision?.action === 'approve' ? 'Comment (optional)' : 'Reason for rejection'} required={decision?.action === 'reject'}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={decision?.action === 'approve' ? 'Add a note for the employee…' : 'Explain why this is being rejected…'} />
          </Field>
        </div>
      </Modal>

      {/* Leave detail */}
      <Modal
        open={!!detailId}
        onClose={() => setDetailId(null)}
        title="Leave request details"
        description={leaveDetail ? `${leaveDetail.employeeName} · ${leaveDetail.leaveType}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetailId(null)}>Close</Button>
            {leaveDetail?.status === 'pending' && leaveDetail.canAct && (
              <>
                <Button variant="secondary" onClick={() => { setDetail(null); openDecision({ type: 'leave', id: leaveDetail.id, action: 'reject', name: leaveDetail.employeeName ?? '' }); }}>
                  Reject
                </Button>
                <Button onClick={() => { setDetail(null); openDecision({ type: 'leave', id: leaveDetail.id, action: 'approve', name: leaveDetail.employeeName ?? '' }); }}>
                  Approve
                </Button>
              </>
            )}
          </>
        }
      >
        {!leaveDetail ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-[12.5px]">
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-slate-400">Dates</p>
                <p className="font-medium text-slate-800">{formatDate(leaveDetail.fromDate, 'dd MMM yyyy')} – {formatDate(leaveDetail.toDate, 'dd MMM yyyy')}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-slate-400">Duration</p>
                <p className="font-medium text-slate-800">{leaveDetail.days} day{leaveDetail.days === 1 ? '' : 's'}{leaveDetail.isHalfDay ? ' (half day)' : ''}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-slate-400">Leave type</p>
                <p className="font-medium text-slate-800">{leaveDetail.leaveType}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-slate-400">Status</p>
                <LeaveStatusBadge status={leaveDetail.status} />
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-slate-400">Applied</p>
                <p className="font-medium text-slate-800">{formatDateTime(leaveDetail.appliedAt)}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-slate-400">Contact</p>
                <p className="font-medium text-slate-800">{leaveDetail.contactNumber ?? '—'}</p>
              </div>
            </div>
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <MessageSquare className="h-3.5 w-3.5" /> Reason
              </p>
              <p className="rounded-xl border border-slate-100 bg-white px-3.5 py-3 text-[13px] leading-6 text-slate-600">{leaveDetail.reason}</p>
            </div>
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5" /> Approval workflow
              </p>
              <StepTimeline steps={leaveDetail.steps ?? []} />
            </div>
            {leaveDetail.decisionNote && (
              <Alert tone="warning" title="Decision note">{leaveDetail.decisionNote}</Alert>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
