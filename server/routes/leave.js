import express from 'express';
import { z } from 'zod';
import { db, camelize, localDate, addDays, writeAudit, notify, getSettings, nowIso } from '../db.js';
import {
  ApiError,
  asyncHandler,
  validate,
  requireRole,
  ROLES,
  isHR,
  teamEmployeeIds,
  ipOf,
} from '../lib/util.js';
import {
  leaveDays,
  getLeaveType,
  recalcBalances,
  balanceFor,
  buildApprovalSteps,
  syncLeaveAttendance,
  leaveRequestWithDetails,
  leaveSummary,
} from '../lib/domain.js';

const router = express.Router();

router.get(
  '/types',
  asyncHandler(async (req, res) => {
    const rows = await db.all('SELECT * FROM leave_types ORDER BY sort_order, id');
    res.json(rows.map(camelize));
  })
);

const typeSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(60),
  code: z.string().trim().min(2, 'Code is required').max(10).transform((v) => v.toUpperCase()),
  description: z.string().trim().max(400).optional().nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Pick a colour').optional(),
  annualQuota: z.coerce.number().min(0).max(365),
  isPaid: z.boolean().optional(),
  appliesToGender: z.enum(['male', 'female']).optional().nullable(),
  minNoticeDays: z.coerce.number().int().min(0).max(90).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.coerce.number().int().optional(),
});

router.post(
  '/types',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const data = validate(typeSchema, req.body);
    if (await db.get('SELECT id FROM leave_types WHERE code = ?', [data.code])) {
      throw new ApiError(409, 'A leave type with this code already exists.', [{ field: 'code', message: 'Duplicate code' }]);
    }
    const info = await db.run(
      `INSERT INTO leave_types (name, code, description, color, annual_quota, is_paid, applies_to_gender, min_notice_days, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [data.name, data.code, data.description ?? null, data.color ?? '#6366f1', data.annualQuota, data.isPaid === false ? 0 : 1, data.appliesToGender ?? null, data.minNoticeDays ?? 0, data.sortOrder ?? 99]
    );
    const year = new Date().getFullYear();
    const emps = await db.all(
      "SELECT id, gender FROM employees WHERE status != 'terminated' AND (? IS NULL OR gender = ?)",
      [data.appliesToGender ?? null, data.appliesToGender ?? null]
    );
    for (const e of emps) {
      await db.run(
        'INSERT IGNORE INTO leave_balances (employee_id, leave_type_id, year, allocated) VALUES (?, ?, ?, ?)',
        [e.id, Number(info.lastInsertRowid), year, data.annualQuota]
      );
    }
    await writeAudit({ actor: req.user, action: 'leave_type_created', entity: 'leave_type', entityId: Number(info.lastInsertRowid), summary: `Created leave type ${data.name}`, ip: ipOf(req) });
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  })
);

router.patch(
  '/types/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = validate(typeSchema.partial(), req.body);
    const existing = await db.get('SELECT * FROM leave_types WHERE id = ?', [id]);
    if (!existing) throw new ApiError(404, 'Leave type not found.');
    if (data.code && (await db.get('SELECT id FROM leave_types WHERE code = ? AND id != ?', [data.code, id]))) {
      throw new ApiError(409, 'A leave type with this code already exists.', [{ field: 'code', message: 'Duplicate code' }]);
    }
    const map = {
      name: data.name,
      code: data.code,
      description: data.description,
      color: data.color,
      annual_quota: data.annualQuota,
      is_paid: data.isPaid === undefined ? undefined : data.isPaid ? 1 : 0,
      applies_to_gender: data.appliesToGender,
      min_notice_days: data.minNoticeDays,
      is_active: data.isActive === undefined ? undefined : data.isActive ? 1 : 0,
      sort_order: data.sortOrder,
    };
    const keys = Object.keys(map).filter((k) => map[k] !== undefined);
    if (keys.length) {
      await db.run(
        `UPDATE leave_types SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
        [...keys.map((k) => map[k]), id]
      );
    }
    if (data.annualQuota !== undefined) {
      const year = new Date().getFullYear();
      const emps = await db.all("SELECT id FROM employees WHERE status != 'terminated'");
      for (const e of emps) {
        await db.run('INSERT IGNORE INTO leave_balances (employee_id, leave_type_id, year, allocated) VALUES (?, ?, ?, ?)', [e.id, id, year, data.annualQuota]);
        await db.run('UPDATE leave_balances SET allocated = ? WHERE employee_id = ? AND leave_type_id = ? AND year = ?', [data.annualQuota, e.id, id, year]);
      }
    }
    await writeAudit({ actor: req.user, action: 'leave_type_updated', entity: 'leave_type', entityId: id, summary: `Updated leave type ${existing.name}`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.delete(
  '/types/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const used = (await db.get('SELECT COUNT(*) AS c FROM leave_requests WHERE leave_type_id = ?', [id])).c;
    if (used > 0) throw new ApiError(409, 'This leave type has requests attached. Deactivate it instead of deleting.');
    await db.run('DELETE FROM leave_types WHERE id = ?', [id]);
    await writeAudit({ actor: req.user, action: 'leave_type_deleted', entity: 'leave_type', entityId: id, summary: 'Deleted leave type', ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.get(
  '/balances',
  asyncHandler(async (req, res) => {
    const employeeId = req.query.employeeId && isHR(req.user) ? Number(req.query.employeeId) : req.user.employeeId;
    if (!employeeId) throw new ApiError(400, 'No employee profile linked to this account.');
    const year = Number(req.query.year) || new Date().getFullYear();
    res.json({ year, balances: await leaveSummary(employeeId, year) });
  })
);

const requestSchema = z.object({
  leaveTypeId: z.coerce.number().int().positive('Select a leave type'),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a start date'),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select an end date'),
  isHalfDay: z.boolean().optional(),
  halfDaySession: z.enum(['first_half', 'second_half']).optional().nullable(),
  reason: z.string().trim().min(5, 'Give a brief reason for your leave').max(600),
  contactNumber: z.string().trim().max(20).optional().nullable(),
  employeeId: z.coerce.number().int().positive().optional(),
});

router.post(
  '/requests',
  asyncHandler(async (req, res) => {
    const data = validate(requestSchema, req.body);
    const employeeId = data.employeeId && isHR(req.user) ? data.employeeId : req.user.employeeId;
    if (!employeeId) throw new ApiError(400, 'No employee profile linked to this account.');
    const emp = await db.get('SELECT * FROM employees WHERE id = ?', [employeeId]);
    if (!emp) throw new ApiError(404, 'Employee not found.');
    if (emp.status === 'terminated') throw new ApiError(422, 'You cannot apply for leave on a terminated record.');
    const type = await getLeaveType(data.leaveTypeId);
    if (!type || !type.isActive) throw new ApiError(422, 'Select an active leave type.', [{ field: 'leaveTypeId', message: 'Invalid leave type' }]);
    if (type.appliesToGender && emp.gender && type.appliesToGender !== emp.gender) {
      throw new ApiError(422, `${type.name} is only available to ${type.appliesToGender} employees.`, [{ field: 'leaveTypeId', message: 'Not applicable' }]);
    }
    if (data.toDate < data.fromDate) throw new ApiError(422, 'The end date cannot be before the start date.', [{ field: 'toDate', message: 'Invalid date' }]);
    const settings = await getSettings('leave');
    const today = localDate();
    if (data.fromDate < addDays(today, -(settings.maxBackdatedDays ?? 0))) {
      throw new ApiError(422, `Leave can be applied at most ${settings.maxBackdatedDays} day(s) in the past.`, [{ field: 'fromDate', message: 'Too far in the past' }]);
    }
    const noticeDays = type.minNoticeDays ?? 0;
    if (noticeDays > 0 && data.fromDate < addDays(today, noticeDays)) {
      throw new ApiError(422, `${type.name} requires at least ${noticeDays} days notice.`, [{ field: 'fromDate', message: `Needs ${noticeDays} days notice` }]);
    }
    if (data.isHalfDay && data.fromDate !== data.toDate) throw new ApiError(422, 'Half-day leave must be for a single date.', [{ field: 'toDate', message: 'Single date only' }]);
    if (data.isHalfDay && !settings.allowHalfDay) throw new ApiError(422, 'Half-day leave is disabled by HR.');
    const { days, breakdown } = await leaveDays(employeeId, data.fromDate, data.toDate, { isHalfDay: !!data.isHalfDay });
    if (days <= 0) throw new ApiError(422, 'The selected dates are holidays or weekly offs. Pick working days.', [{ field: 'fromDate', message: 'No working days selected' }]);
    if (days > (settings.maxConsecutiveDays ?? 20)) throw new ApiError(422, `You cannot apply for more than ${settings.maxConsecutiveDays} days at once.`);
    const overlap = await db.get(
      `SELECT id FROM leave_requests WHERE employee_id = ? AND status IN ('pending','approved') AND from_date <= ? AND to_date >= ?`,
      [employeeId, data.toDate, data.fromDate]
    );
    if (overlap) throw new ApiError(409, 'You already have a leave request overlapping these dates.', [{ field: 'fromDate', message: 'Overlaps an existing request' }]);
    const balance = await balanceFor(employeeId, data.leaveTypeId, Number(data.fromDate.slice(0, 4)));
    if (!balance.isUnlimited && days > balance.available && !settings.allowNegativeBalance) {
      throw new ApiError(
        422,
        `Insufficient ${type.name} balance. Available: ${balance.available} day(s), requested: ${days}.`,
        [{ field: 'leaveTypeId', message: 'Insufficient balance' }]
      );
    }
    const steps = await buildApprovalSteps(employeeId);
    const id = await db.transaction(async () => {
      const ts = nowIso();
      const info = await db.run(
        `INSERT INTO leave_requests (employee_id, leave_type_id, from_date, to_date, days, is_half_day, half_day_session, reason, contact_number, total_steps, current_step, applied_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [employeeId, data.leaveTypeId, data.fromDate, data.toDate, days, data.isHalfDay ? 1 : 0, data.isHalfDay ? data.halfDaySession ?? 'first_half' : null, data.reason, data.contactNumber ?? null, steps.length, ts, ts]
      );
      const reqId = Number(info.lastInsertRowid);
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        await db.run(
          'INSERT INTO leave_request_steps (leave_request_id, step, approver_id, approver_role) VALUES (?, ?, ?, ?)',
          [reqId, i + 1, s.approverId, s.role]
        );
      }
      if (steps[0]) {
        await notify(steps[0].approverId, {
          title: 'Leave request awaiting approval',
          body: `${emp.first_name} ${emp.last_name} applied for ${days} day(s) of ${type.name} (${data.fromDate}${data.toDate !== data.fromDate ? ` to ${data.toDate}` : ''}).`,
          kind: 'leave',
          link: '/approvals/leave',
        });
      }
      await recalcBalances(employeeId, Number(data.fromDate.slice(0, 4)));
      return reqId;
    });
    await writeAudit({ actor: req.user, action: 'leave_applied', entity: 'leave_request', entityId: id, summary: `Applied for ${days} day(s) of ${type.name} from ${data.fromDate}`, ip: ipOf(req) });
    res.status(201).json({ request: await leaveRequestWithDetails(id), breakdown });
  })
);

router.get(
  '/requests',
  asyncHandler(async (req, res) => {
    const scope = (req.query.scope || 'me').toString();
    const status = (req.query.status || 'all').toString();
    const params = [];
    let where = ' WHERE 1=1';
    if (status !== 'all') {
      where += ' AND lr.status = ?';
      params.push(status);
    }
    if (req.query.leaveTypeId) {
      where += ' AND lr.leave_type_id = ?';
      params.push(Number(req.query.leaveTypeId));
    }
    if (req.query.from) {
      where += ' AND lr.to_date >= ?';
      params.push(req.query.from);
    }
    if (req.query.to) {
      where += ' AND lr.from_date <= ?';
      params.push(req.query.to);
    }
    if (scope === 'me') {
      const empId = req.query.employeeId && isHR(req.user) ? Number(req.query.employeeId) : req.user.employeeId;
      where += ' AND lr.employee_id = ?';
      params.push(empId ?? -1);
    } else if (scope === 'pending_my_action') {
      where += ` AND lr.status = 'pending' AND EXISTS (SELECT 1 FROM leave_request_steps s WHERE s.leave_request_id = lr.id AND s.status = 'pending' AND (s.approver_id = ? OR ? = 1))`;
      params.push(req.user.id, isHR(req.user) ? 1 : 0);
    } else if (scope === 'team') {
      if (!isHR(req.user) && req.user.role !== ROLES.DEPARTMENT_MANAGER) throw new ApiError(403, 'Not allowed.');
      const ids = isHR(req.user) ? null : await teamEmployeeIds(req.user);
      if (ids) {
        if (!ids.length) return res.json([]);
        where += ` AND lr.employee_id IN (${ids.map(() => '?').join(',')})`;
        params.push(...ids);
      }
    }
    const rows = await db.all(
      `SELECT lr.id, lr.employee_id, lr.from_date, lr.to_date, lr.days, lr.status, lr.applied_at, lr.is_half_day, lr.half_day_session,
              lr.reason, lr.current_step, lr.total_steps, lr.decision_note, lr.decided_at,
              lt.name AS leave_type, lt.color AS leave_color, lt.is_paid,
              e.first_name, e.last_name, e.emp_code, e.avatar_color,
              d.name AS department_name, des.title AS designation,
              (SELECT s.approver_id FROM leave_request_steps s WHERE s.leave_request_id = lr.id AND s.status = 'pending' ORDER BY s.step LIMIT 1) AS pending_approver_id,
              (SELECT s.approver_role FROM leave_request_steps s WHERE s.leave_request_id = lr.id AND s.status = 'pending' ORDER BY s.step LIMIT 1) AS pending_approver_role
       FROM leave_requests lr
       JOIN leave_types lt ON lt.id = lr.leave_type_id
       JOIN employees e ON e.id = lr.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN designations des ON des.id = e.designation_id
       ${where}
       ORDER BY CASE lr.status WHEN 'pending' THEN 0 ELSE 1 END, lr.applied_at DESC`,
      params
    );
    res.json(
      rows.map((r) => ({
        ...camelize(r),
        employeeName: `${r.first_name} ${r.last_name}`,
        canAct: r.status === 'pending' && (r.pending_approver_id === req.user.id || req.user.role === ROLES.SUPER_ADMIN),
      }))
    );
  })
);

router.get(
  '/requests/:id',
  asyncHandler(async (req, res) => {
    const request = await leaveRequestWithDetails(Number(req.params.id));
    if (!request) throw new ApiError(404, 'Leave request not found.');
    const isOwner = request.employeeId === req.user.employeeId;
    const isTeam = req.user.role === ROLES.DEPARTMENT_MANAGER && (await teamEmployeeIds(req.user)).includes(request.employeeId);
    if (!isOwner && !isHR(req.user) && !isTeam) throw new ApiError(403, 'You do not have access to this request.');
    request.canAct = request.status === 'pending' && request.steps.some((s) => s.status === 'pending' && (s.approverId === req.user.id || req.user.role === ROLES.SUPER_ADMIN));
    res.json(request);
  })
);

router.post(
  '/requests/:id/cancel',
  asyncHandler(async (req, res) => {
    const request = await db.get('SELECT * FROM leave_requests WHERE id = ?', [Number(req.params.id)]);
    if (!request) throw new ApiError(404, 'Leave request not found.');
    const isOwner = request.employee_id === req.user.employeeId;
    if (!isOwner && !isHR(req.user)) throw new ApiError(403, 'You can only cancel your own leave requests.');
    if (!['pending', 'approved'].includes(request.status)) throw new ApiError(409, 'This request can no longer be cancelled.');
    if (request.status === 'approved' && request.from_date <= localDate()) {
      throw new ApiError(409, 'Approved leave that has already started cannot be cancelled. Ask HR for an adjustment.');
    }
    await db.transaction(async () => {
      await db.run("UPDATE leave_requests SET status = 'cancelled', decided_at = ?, decision_note = ? WHERE id = ?", [
        nowIso(),
        isOwner ? 'Cancelled by employee' : 'Cancelled by HR',
        request.id,
      ]);
      await db.run("UPDATE leave_request_steps SET status = 'skipped' WHERE leave_request_id = ? AND status = 'pending'", [request.id]);
      await syncLeaveAttendance({ ...request, status: 'cancelled' });
      await recalcBalances(request.employee_id, Number(request.from_date.slice(0, 4)));
      const steps = await db.all("SELECT approver_id FROM leave_request_steps WHERE leave_request_id = ? AND status IN ('approved','skipped')", [request.id]);
      for (const s of steps) {
        if (s.approver_id) await notify(s.approver_id, { title: 'Leave request cancelled', body: `${req.user.name} cancelled leave from ${request.from_date}.`, kind: 'leave', link: '/approvals/leave' });
      }
    });
    await writeAudit({ actor: req.user, action: 'leave_cancelled', entity: 'leave_request', entityId: request.id, summary: `Cancelled leave from ${request.from_date} to ${request.to_date}`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.post(
  '/requests/:id/:action(approve|reject)',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const action = req.params.action;
    const request = await db.get('SELECT * FROM leave_requests WHERE id = ?', [id]);
    if (!request) throw new ApiError(404, 'Leave request not found.');
    if (request.status !== 'pending') throw new ApiError(409, 'This request has already been decided.');
    const step = await db.get(
      "SELECT * FROM leave_request_steps WHERE leave_request_id = ? AND status = 'pending' ORDER BY step LIMIT 1",
      [id]
    );
    if (!step) throw new ApiError(409, 'No pending approval step found.');
    const canAct = step.approver_id === req.user.id || req.user.role === ROLES.SUPER_ADMIN;
    if (!canAct) {
      const approver = await db.get('SELECT e.first_name, e.last_name FROM users u LEFT JOIN employees e ON e.id = u.employee_id WHERE u.id = ?', [step.approver_id]);
      const name = approver?.first_name ? `${approver.first_name} ${approver.last_name}` : 'the assigned approver';
      throw new ApiError(403, `This request is awaiting approval from ${name}.`);
    }
    const { note } = validate(z.object({ note: z.string().trim().max(400).optional().nullable() }), req.body);
    if (action === 'reject' && !note) throw new ApiError(422, 'Please add a note explaining the rejection.', [{ field: 'note', message: 'Note required' }]);
    const emp = await db.get('SELECT * FROM employees WHERE id = ?', [request.employee_id]);
    const type = await getLeaveType(request.leave_type_id);
    await db.transaction(async () => {
      const ts = nowIso();
      await db.run('UPDATE leave_request_steps SET status = ?, comment = ?, acted_at = ? WHERE id = ?', [
        action === 'approve' ? 'approved' : 'rejected',
        note ?? null,
        ts,
        step.id,
      ]);
      if (action === 'reject') {
        await db.run("UPDATE leave_requests SET status = 'rejected', decided_at = ?, decided_by = ?, decision_note = ? WHERE id = ?", [ts, req.user.id, note ?? null, id]);
        await db.run("UPDATE leave_request_steps SET status = 'skipped' WHERE leave_request_id = ? AND status = 'pending'", [id]);
      } else if (request.current_step >= request.total_steps) {
        await db.run("UPDATE leave_requests SET status = 'approved', decided_at = ?, decided_by = ?, decision_note = ? WHERE id = ?", [ts, req.user.id, note ?? null, id]);
        await syncLeaveAttendance({ ...request, status: 'approved' });
      } else {
        await db.run('UPDATE leave_requests SET current_step = current_step + 1 WHERE id = ?', [id]);
        const next = await db.get("SELECT * FROM leave_request_steps WHERE leave_request_id = ? AND status = 'pending' ORDER BY step LIMIT 1", [id]);
        if (next) {
          await notify(next.approver_id, {
            title: 'Leave request awaiting your approval',
            body: `${emp.first_name} ${emp.last_name} applied for ${request.days} day(s) of ${type.name} (${request.from_date}${request.to_date !== request.from_date ? ` to ${request.to_date}` : ''}).`,
            kind: 'leave',
            link: '/approvals/leave',
          });
        }
      }
      await recalcBalances(request.employee_id, Number(request.from_date.slice(0, 4)));
      const empUser = await db.get('SELECT id FROM users WHERE employee_id = ?', [request.employee_id]);
      if (empUser) {
        await notify(empUser.id, {
          title: action === 'reject' ? 'Leave request rejected' : request.current_step >= request.total_steps ? 'Leave request approved' : 'Leave request advanced',
          body:
            action === 'reject'
              ? `Your ${type.name} request for ${request.from_date} was rejected${note ? `: ${note}` : '.'}`
              : request.current_step >= request.total_steps
                ? `Your ${type.name} request for ${request.from_date}${request.to_date !== request.from_date ? ` to ${request.to_date}` : ''} was approved.`
                : `Your request was approved by ${step.approver_role} and is now with the next approver.`,
          kind: 'leave',
          link: '/leave',
        });
      }
    });
    const finalStep = request.current_step >= request.total_steps;
    await writeAudit({
      actor: req.user,
      action: action === 'approve' ? 'leave_approved' : 'leave_rejected',
      entity: 'leave_request',
      entityId: id,
      summary:
        action === 'approve'
          ? `${finalStep ? 'Approved' : `Approved step ${request.current_step}/${request.total_steps} of`} ${request.days} day(s) of ${type.name} for ${emp.first_name} ${emp.last_name}`
          : `Rejected ${request.days} day(s) of ${type.name} for ${emp.first_name} ${emp.last_name}`,
      ip: ipOf(req),
    });
    res.json({ request: await leaveRequestWithDetails(id) });
  })
);

router.get(
  '/calendar',
  asyncHandler(async (req, res) => {
    const month = (req.query.month || localDate().slice(0, 7)).toString();
    const start = `${month}-01`;
    const end = localDate(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0));
    const params = [];
    let where = " WHERE lr.status IN ('pending','approved')";
    if (req.query.departmentId) {
      where += ' AND e.department_id = ?';
      params.push(Number(req.query.departmentId));
    }
    if (!isHR(req.user) && req.user.role === ROLES.DEPARTMENT_MANAGER) {
      const ids = await teamEmployeeIds(req.user);
      if (!ids.length) return res.json({ month, holidays: [], leaves: [] });
      where += ` AND lr.employee_id IN (${ids.map(() => '?').join(',')})`;
      params.push(...ids);
    }
    params.push(end, start);
    const rows = await db.all(
      `SELECT lr.id, lr.from_date, lr.to_date, lr.days, lr.status, lr.is_half_day, lr.employee_id,
              lt.name AS leave_type, lt.color,
              e.first_name, e.last_name, e.avatar_color, d.name AS department_name
       FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
       JOIN employees e ON e.id = lr.employee_id LEFT JOIN departments d ON d.id = e.department_id
       ${where} AND lr.from_date <= ? AND lr.to_date >= ?
       ORDER BY lr.from_date`,
      params
    );
    const holidays = (
      await db.all('SELECT * FROM holidays WHERE date >= ? AND date <= ? ORDER BY date', [start, end])
    ).map(camelize);
    res.json({
      month,
      holidays,
      leaves: rows.map((r) => ({ ...camelize(r), employeeName: `${r.first_name} ${r.last_name}` })),
    });
  })
);

router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    if (!isHR(req.user) && req.user.role !== ROLES.DEPARTMENT_MANAGER) throw new ApiError(403, 'Not allowed.');
    const year = Number(req.query.year) || new Date().getFullYear();
    let scope = '';
    const scopeParams = [];
    if (!isHR(req.user)) {
      const ids = await teamEmployeeIds(req.user);
      if (!ids.length) return res.json({ year, byType: [], byMonth: [], byDepartment: [] });
      scope = ` AND lr.employee_id IN (${ids.map(() => '?').join(',')})`;
      scopeParams.push(...ids);
    }
    const rows = (
      await db.all(
        `SELECT lt.name, lt.color, lt.code, COUNT(lr.id) AS requests, COALESCE(SUM(lr.days), 0) AS days
         FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.status = 'approved' AND SUBSTRING(lr.from_date, 1, 4) = ?${scope}
         GROUP BY lt.id, lt.name, lt.color, lt.code ORDER BY days DESC`,
        [String(year), ...scopeParams]
      )
    ).map(camelize);
    const byMonth = (
      await db.all(
        `SELECT SUBSTRING(lr.from_date, 6, 2) AS month, COALESCE(SUM(lr.days), 0) AS days FROM leave_requests lr
         WHERE lr.status = 'approved' AND SUBSTRING(lr.from_date, 1, 4) = ?${scope} GROUP BY SUBSTRING(lr.from_date, 6, 2) ORDER BY month`,
        [String(year), ...scopeParams]
      )
    ).map(camelize);
    const byDepartment = (
      await db.all(
        `SELECT d.name, COALESCE(SUM(lr.days), 0) AS days FROM leave_requests lr
         JOIN employees e ON e.id = lr.employee_id LEFT JOIN departments d ON d.id = e.department_id
         WHERE lr.status = 'approved' AND SUBSTRING(lr.from_date, 1, 4) = ?${scope} GROUP BY d.id, d.name ORDER BY days DESC`,
        [String(year), ...scopeParams]
      )
    ).map(camelize);
    res.json({ year, byType: rows, byMonth, byDepartment });
  })
);

export default router;
