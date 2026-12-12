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
  clockIn,
  clockOut,
  computeMetrics,
  getShiftForDate,
  reconcileAttendance,
  classifyDay,
  getHoliday,
} from '../lib/domain.js';

const router = express.Router();

async function scopeEmployeeIds(user) {
  if (isHR(user)) return null;
  if (user.role === ROLES.DEPARTMENT_MANAGER) return await teamEmployeeIds(user);
  return [user.employeeId].filter(Boolean);
}

async function employeeFilter(user, alias = 'e') {
  const ids = await scopeEmployeeIds(user);
  if (!ids) return { sql: '', params: [] };
  if (!ids.length) return { sql: ` AND ${alias}.id = -1`, params: [] };
  return { sql: ` AND ${alias}.id IN (${ids.map(() => '?').join(',')})`, params: ids };
}

const displayStatus = (row) => {
  if (!row) return 'not_marked';
  if (row.status === 'present' && row.clock_in && !row.clock_out) return 'working';
  if (row.status === 'present' && row.late_minutes > 0) return 'late';
  return row.status;
};

const shapeRow = async (row, employee) => {
  const shift = await getShiftForDate(employee.id, row.date);
  return {
    ...camelize(row),
    employeeId: employee.id,
    employeeName: `${employee.first_name} ${employee.last_name}`,
    empCode: employee.emp_code,
    avatarColor: employee.avatar_color,
    departmentId: employee.department_id,
    departmentName: employee.department_name,
    designation: employee.designation_title,
    shiftName: shift?.name,
    shiftStart: shift?.startTime,
    shiftEnd: shift?.endTime,
    displayStatus: displayStatus(row),
  };
};

router.get(
  '/today',
  asyncHandler(async (req, res) => {
    if (!req.user.employeeId) return res.json({ employee: null });
    const date = localDate();
    const row = await db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ?', [req.user.employeeId, date]);
    const shift = await getShiftForDate(req.user.employeeId, date);
    const last = (
      await db.all(
        'SELECT date, clock_in, clock_out, worked_minutes FROM attendance WHERE employee_id = ? AND clock_in IS NOT NULL ORDER BY date DESC LIMIT 3',
        [req.user.employeeId]
      )
    ).map(camelize);
    const pendingCorrection = await db.get(
      "SELECT id, date, status FROM attendance_corrections WHERE employee_id = ? AND status = 'pending' ORDER BY date DESC LIMIT 1",
      [req.user.employeeId]
    );
    const holiday = await getHoliday(date);
    res.json({
      date,
      shift,
      isWeekOff: shift ? JSON.parse(shift.weeklyOffs || '[0,6]').includes(new Date(`${date}T00:00:00`).getDay()) : false,
      holiday,
      attendance: row ? camelize(row) : null,
      recent: last,
      pendingCorrection: pendingCorrection ? camelize(pendingCorrection) : null,
    });
  })
);

router.post(
  '/clock-in',
  asyncHandler(async (req, res) => {
    if (!req.user.employeeId) throw new ApiError(400, 'Your account is not linked to an employee profile.');
    const schema = z.object({ note: z.string().trim().max(300).optional() });
    const data = validate(schema, req.body);
    const row = await clockIn(req.user.employeeId, { note: data.note });
    const emp = await db.get('SELECT first_name, last_name FROM employees WHERE id = ?', [req.user.employeeId]);
    await writeAudit({ actor: req.user, action: 'clock_in', entity: 'attendance', entityId: row.id, summary: `Clocked in at ${new Date(row.clockIn).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`, ip: ipOf(req) });
    if (row.lateMinutes > 0) {
      const mgr = await db.get('SELECT manager_id FROM employees WHERE id = ?', [req.user.employeeId]);
      if (mgr?.manager_id) {
        const mgrUser = await db.get('SELECT id FROM users WHERE employee_id = ?', [mgr.manager_id]);
        if (mgrUser) await notify(mgrUser.id, { title: 'Late arrival', body: `${emp.first_name} ${emp.last_name} clocked in ${row.lateMinutes} minutes late today.`, kind: 'attendance', link: '/team/attendance' });
      }
    }
    res.json({ attendance: row });
  })
);

router.post(
  '/clock-out',
  asyncHandler(async (req, res) => {
    if (!req.user.employeeId) throw new ApiError(400, 'Your account is not linked to an employee profile.');
    const schema = z.object({ note: z.string().trim().max(300).optional() });
    const data = validate(schema, req.body);
    const row = await clockOut(req.user.employeeId, { note: data.note });
    await writeAudit({ actor: req.user, action: 'clock_out', entity: 'attendance', entityId: row.id, summary: `Clocked out (${row.workedMinutes} minutes worked)`, ip: ipOf(req) });
    res.json({ attendance: row });
  })
);

router.get(
  '/me',
  asyncHandler(async (req, res) => {
    const empId = req.query.employeeId && isHR(req.user) ? Number(req.query.employeeId) : req.user.employeeId;
    if (!empId) throw new ApiError(400, 'No employee profile linked to this account.');
    const month = (req.query.month || localDate().slice(0, 7)).toString();
    if (!/^\d{4}-\d{2}$/.test(month)) throw new ApiError(422, 'Month must be in YYYY-MM format.');
    const start = `${month}-01`;
    const end = localDate(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0));
    await reconcileAttendance([empId], start, end);
    const emp = await db.get(
      `SELECT e.*, d.name AS department_name, des.title AS designation_title FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id LEFT JOIN designations des ON des.id = e.designation_id WHERE e.id = ?`,
      [empId]
    );
    if (!emp) throw new ApiError(404, 'Employee not found.');
    const attRows = await db.all('SELECT * FROM attendance WHERE employee_id = ? AND date >= ? AND date <= ? ORDER BY date', [empId, start, end]);
    const rows = [];
    for (const r of attRows) rows.push(await shapeRow(r, emp));
    const summary = summarize(rows);
    const corrections = (
      await db.all('SELECT * FROM attendance_corrections WHERE employee_id = ? AND date >= ? AND date <= ? ORDER BY date DESC', [empId, start, end])
    ).map(camelize);
    res.json({ month, employee: { id: emp.id, name: `${emp.first_name} ${emp.last_name}`, empCode: emp.emp_code, department: emp.department_name, designation: emp.designation_title }, days: rows, summary, corrections });
  })
);

export function summarize(rows) {
  const s = {
    present: 0, absent: 0, late: 0, halfDay: 0, onLeave: 0, weekOff: 0, holiday: 0, workingDays: 0,
    workedMinutes: 0, overtimeMinutes: 0, lateMinutes: 0,
  };
  for (const r of rows) {
    if (['present', 'half_day', 'absent'].includes(r.status)) s.workingDays++;
    if (r.status === 'present') s.present++;
    if (r.status === 'absent') s.absent++;
    if (r.status === 'half_day') s.halfDay++;
    if (r.status === 'on_leave') s.onLeave++;
    if (r.status === 'week_off') s.weekOff++;
    if (r.status === 'holiday') s.holiday++;
    if (r.lateMinutes > 0 && ['present', 'half_day'].includes(r.status)) s.late++;
    s.workedMinutes += r.workedMinutes || 0;
    s.overtimeMinutes += r.overtimeMinutes || 0;
    s.lateMinutes += r.lateMinutes || 0;
  }
  s.avgMinutes = s.present + s.halfDay > 0 ? Math.round(s.workedMinutes / (s.present + s.halfDay * 0.5)) : 0;
  s.attendanceRate = s.workingDays > 0 ? Math.round(((s.present + s.halfDay * 0.5) / s.workingDays) * 1000) / 10 : null;
  return s;
}

router.get(
  '/register',
  asyncHandler(async (req, res) => {
    if (!isHR(req.user) && req.user.role !== ROLES.DEPARTMENT_MANAGER) {
      throw new ApiError(403, 'Only managers and HR can view the daily register.');
    }
    const date = (req.query.date || localDate()).toString();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError(422, 'Invalid date.');
    const filter = await employeeFilter(req.user);
    const params = [date];
    let where = " WHERE e.status != 'terminated' AND e.join_date <= ?";
    if (req.query.departmentId) {
      where += ' AND e.department_id = ?';
      params.push(Number(req.query.departmentId));
    }
    where += filter.sql;
    params.push(...filter.params);
    const employees = await db.all(
      `SELECT e.id, e.emp_code, e.first_name, e.last_name, e.avatar_color, e.department_id, e.join_date, e.exit_date,
              d.name AS department_name, des.title AS designation_title
       FROM employees e LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN designations des ON des.id = e.designation_id
       ${where} ORDER BY e.first_name`,
      params
    );
    const attRows = await db.all('SELECT * FROM attendance WHERE date = ?', [date]);
    const attMap = new Map(attRows.map((r) => [r.employee_id, r]));
    const leaves = await db.all(
      `SELECT lr.employee_id, lt.name FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE lr.status = 'approved' AND lr.from_date <= ? AND lr.to_date >= ?`,
      [date, date]
    );
    const leaveMap = new Map(leaves.map((l) => [l.employee_id, l.name]));
    const holiday = await getHoliday(date);
    const rows = [];
    for (const e of employees) {
      const row = attMap.get(e.id);
      if (row) {
        rows.push(await shapeRow(row, e));
        continue;
      }
      const kind = await classifyDay(e, date);
      const shift = await getShiftForDate(e.id, date);
      rows.push({
        id: null,
        employeeId: e.id,
        employeeName: `${e.first_name} ${e.last_name}`,
        empCode: e.emp_code,
        avatarColor: e.avatar_color,
        departmentId: e.department_id,
        departmentName: e.department_name,
        designation: e.designation_title,
        date,
        status: kind,
        displayStatus: kind === 'working' ? (date === localDate() ? 'not_marked' : 'absent') : kind,
        clockIn: null,
        clockOut: null,
        workedMinutes: 0,
        lateMinutes: 0,
        overtimeMinutes: 0,
        note: leaveMap.get(e.id) ?? (kind === 'holiday' ? holiday?.name : kind === 'week_off' ? 'Weekly off' : null),
        shiftName: shift?.name,
        shiftStart: shift?.startTime,
        shiftEnd: shift?.endTime,
      });
    }
    res.json({
      date,
      holiday,
      rows,
      summary: {
        total: rows.length,
        present: rows.filter((r) => r.displayStatus === 'present' || r.displayStatus === 'late' || r.displayStatus === 'working').length,
        absent: rows.filter((r) => r.displayStatus === 'absent').length,
        late: rows.filter((r) => (r.lateMinutes || 0) > 0).length,
        onLeave: rows.filter((r) => r.status === 'on_leave').length,
        notMarked: rows.filter((r) => r.displayStatus === 'not_marked').length,
        weekOff: rows.filter((r) => r.status === 'week_off').length,
        holiday: rows.filter((r) => r.status === 'holiday').length,
      },
    });
  })
);

router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    if (!isHR(req.user) && req.user.role !== ROLES.DEPARTMENT_MANAGER) {
      throw new ApiError(403, 'You do not have permission to view attendance analytics.');
    }
    const from = (req.query.from || addDays(localDate(), -29)).toString();
    const to = (req.query.to || localDate()).toString();
    if (from > to) throw new ApiError(422, 'Start date must be before the end date.');
    const filter = await employeeFilter(req.user);
    const params = [from, to];
    let where = " WHERE e.status != 'terminated'";
    if (req.query.departmentId) {
      where += ' AND e.department_id = ?';
      params.push(Number(req.query.departmentId));
    }
    where += filter.sql;
    params.push(...filter.params);
    const rows = await db.all(
      `SELECT e.id, e.emp_code, e.first_name, e.last_name, e.avatar_color, e.department_id, e.join_date,
              d.name AS department_name, des.title AS designation_title,
              COALESCE(SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END), 0) AS present,
              COALESCE(SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END), 0) AS absent,
              COALESCE(SUM(CASE WHEN a.status = 'half_day' THEN 1 ELSE 0 END), 0) AS half_day,
              COALESCE(SUM(CASE WHEN a.status = 'on_leave' THEN 1 ELSE 0 END), 0) AS on_leave,
              COALESCE(SUM(CASE WHEN a.late_minutes > 0 AND a.status = 'present' THEN 1 ELSE 0 END), 0) AS late,
              COALESCE(SUM(a.worked_minutes), 0) AS worked_minutes,
              COALESCE(SUM(a.overtime_minutes), 0) AS overtime_minutes,
              COALESCE(SUM(a.late_minutes), 0) AS late_minutes,
              COALESCE(SUM(CASE WHEN a.status IN ('present','absent','half_day') THEN 1 ELSE 0 END), 0) AS working_days
       FROM employees e
       LEFT JOIN attendance a ON a.employee_id = e.id AND a.date >= ? AND a.date <= ?
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN designations des ON des.id = e.designation_id
       ${where}
       GROUP BY e.id, e.emp_code, e.first_name, e.last_name, e.avatar_color, e.department_id, e.join_date, d.name, des.title
       ORDER BY e.first_name`,
      params
    );
    res.json(
      rows.map((r) => {
        const workingDays = r.working_days || 0;
        return {
          ...camelize(r),
          employeeName: `${r.first_name} ${r.last_name}`,
          attendanceRate: workingDays ? Math.round(((r.present + r.half_day * 0.5) / workingDays) * 1000) / 10 : null,
          avgMinutes: r.present + r.half_day > 0 ? Math.round(r.worked_minutes / (r.present + r.half_day * 0.5)) : 0,
        };
      })
    );
  })
);

const manualSchema = z.object({
  employeeId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['present', 'absent', 'half_day', 'on_leave', 'week_off', 'holiday', 'wfh']),
  clockIn: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().nullable(),
  clockOut: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().nullable(),
  note: z.string().trim().max(300).optional().nullable(),
});

const at = (date, hm) => {
  const [h, m] = hm.split(':').map(Number);
  const d = new Date(`${date}T00:00:00`);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

router.post(
  '/mark',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const data = validate(manualSchema, req.body);
    if (data.date > localDate()) throw new ApiError(422, 'You cannot mark attendance for a future date.');
    const emp = await db.get('SELECT * FROM employees WHERE id = ?', [data.employeeId]);
    if (!emp) throw new ApiError(404, 'Employee not found.');
    if (emp.join_date > data.date) throw new ApiError(422, 'This date is before the employee joined.');
    const shift = await getShiftForDate(emp.id, data.date);
    let metrics = { workedMinutes: 0, overtimeMinutes: 0, lateMinutes: 0, earlyMinutes: 0, breakMinutes: 0 };
    let clockInIso = data.clockIn ? at(data.date, data.clockIn) : null;
    let clockOutIso = data.clockOut ? at(data.date, data.clockOut) : null;
    if (clockInIso && clockOutIso) {
      if (new Date(clockOutIso) <= new Date(clockInIso)) clockOutIso = at(addDays(data.date, 1), data.clockOut);
      metrics = await computeMetrics(shift, clockInIso, clockOutIso);
    } else if (clockInIso) {
      metrics = await computeMetrics(shift, clockInIso, null);
    }
    const existing = await db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ?', [data.employeeId, data.date]);
    const values = [data.status, clockInIso, clockOutIso, shift.id, metrics.workedMinutes, metrics.overtimeMinutes, metrics.lateMinutes, metrics.earlyMinutes, data.note ?? null];
    const ts = nowIso();
    if (existing) {
      await db.run(
        `UPDATE attendance SET status = ?, clock_in = ?, clock_out = ?, shift_id = ?, worked_minutes = ?, overtime_minutes = ?,
         late_minutes = ?, early_minutes = ?, note = ?, is_manual = 1, source = 'manual', updated_at = ? WHERE id = ?`,
        [...values, ts, existing.id]
      );
    } else {
      await db.run(
        `INSERT INTO attendance (employee_id, date, status, clock_in, clock_out, shift_id, worked_minutes, overtime_minutes, late_minutes, early_minutes, note, is_manual, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'manual', ?, ?)`,
        [data.employeeId, data.date, ...values, ts, ts]
      );
    }
    await writeAudit({
      actor: req.user,
      action: 'attendance_marked',
      entity: 'attendance',
      entityId: data.employeeId,
      summary: `Marked ${data.status.replace('_', ' ')} for ${emp.first_name} ${emp.last_name} on ${data.date}`,
      ip: ipOf(req),
    });
    const user = await db.get('SELECT id FROM users WHERE employee_id = ?', [data.employeeId]);
    if (user) await notify(user.id, { title: 'Attendance updated', body: `HR updated your attendance for ${data.date} to ${data.status.replace('_', ' ')}.`, kind: 'attendance', link: '/attendance' });
    res.json({ ok: true });
  })
);

router.get(
  '/employee/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const ids = await scopeEmployeeIds(req.user);
    if (ids && !ids.includes(id)) throw new ApiError(403, 'You do not have access to this employee.');
    const month = (req.query.month || localDate().slice(0, 7)).toString();
    const start = `${month}-01`;
    const end = localDate(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0));
    await reconcileAttendance([id], start, end);
    const emp = await db.get('SELECT * FROM employees WHERE id = ?', [id]);
    if (!emp) throw new ApiError(404, 'Employee not found.');
    const rows = await db.all('SELECT * FROM attendance WHERE employee_id = ? AND date >= ? AND date <= ? ORDER BY date', [id, start, end]);
    const shaped = [];
    for (const r of rows) shaped.push(await shapeRow(r, emp));
    res.json({ days: shaped, summary: summarize(rows.map(camelize)) });
  })
);

// ---- Corrections ----

router.post(
  '/corrections',
  asyncHandler(async (req, res) => {
    if (!req.user.employeeId) throw new ApiError(400, 'No employee profile linked to this account.');
    const settings = await getSettings('attendance');
    if (!settings.allowSelfCorrection) throw new ApiError(403, 'Attendance corrections are disabled. Contact HR.');
    const schema = z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a date'),
        requestedIn: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a valid clock-in time').optional().or(z.literal('')).nullable(),
        requestedOut: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a valid clock-out time').optional().or(z.literal('')).nullable(),
        reason: z.string().trim().min(10, 'Please give a reason of at least 10 characters').max(500),
      })
      .refine((d) => d.requestedIn || d.requestedOut, { message: 'Provide a corrected clock-in or clock-out time', path: ['requestedIn'] });
    const data = validate(schema, req.body);
    const today = localDate();
    if (data.date > today) throw new ApiError(422, 'You cannot request a correction for a future date.');
    const window = settings.correctionWindowDays ?? 7;
    if (data.date < addDays(today, -window)) throw new ApiError(422, `Corrections can only be requested within ${window} days.`);
    const pending = await db.get(
      "SELECT id FROM attendance_corrections WHERE employee_id = ? AND date = ? AND status = 'pending'",
      [req.user.employeeId, data.date]
    );
    if (pending) throw new ApiError(409, 'A correction request for this date is already pending.');
    const info = await db.run(
      'INSERT INTO attendance_corrections (employee_id, date, requested_in, requested_out, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [req.user.employeeId, data.date, data.requestedIn || null, data.requestedOut || null, data.reason, nowIso()]
    );
    const mgr = await db.get('SELECT manager_id FROM employees WHERE id = ?', [req.user.employeeId]);
    const approvers = new Set();
    if (mgr?.manager_id) {
      const u = await db.get('SELECT id FROM users WHERE employee_id = ?', [mgr.manager_id]);
      if (u) approvers.add(u.id);
    }
    for (const u of await db.all("SELECT id FROM users WHERE role IN ('hr_manager','super_admin') AND is_active = 1")) approvers.add(u.id);
    for (const id of approvers) {
      if (id === req.user.id) continue;
      await notify(id, { title: 'Attendance correction requested', body: `${req.user.name} requested a correction for ${data.date}.`, kind: 'attendance', link: '/approvals/corrections' });
    }
    await writeAudit({ actor: req.user, action: 'correction_requested', entity: 'attendance_correction', entityId: Number(info.lastInsertRowid), summary: `Requested correction for ${data.date}`, ip: ipOf(req) });
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  })
);

router.get(
  '/corrections',
  asyncHandler(async (req, res) => {
    const status = (req.query.status || 'all').toString();
    const scope = (req.query.scope || 'me').toString();
    const params = [];
    let where = ' WHERE 1=1';
    if (status !== 'all') {
      where += ' AND c.status = ?';
      params.push(status);
    }
    if (scope === 'me') {
      where += ' AND c.employee_id = ?';
      params.push(req.user.employeeId ?? -1);
    } else if (!isHR(req.user)) {
      if (req.user.role !== ROLES.DEPARTMENT_MANAGER) throw new ApiError(403, 'You cannot view team corrections.');
      const ids = await teamEmployeeIds(req.user);
      if (!ids.length) return res.json([]);
      where += ` AND c.employee_id IN (${ids.map(() => '?').join(',')})`;
      params.push(...ids);
    }
    const rows = await db.all(
      `SELECT c.*, e.first_name, e.last_name, e.emp_code, e.avatar_color, d.name AS department_name,
              rv.first_name AS reviewer_first, rv.last_name AS reviewer_last,
              a.clock_in, a.clock_out, a.status AS attendance_status
       FROM attendance_corrections c
       JOIN employees e ON e.id = c.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN users ru ON ru.id = c.reviewed_by LEFT JOIN employees rv ON rv.id = ru.employee_id
       LEFT JOIN attendance a ON a.employee_id = c.employee_id AND a.date = c.date
       ${where} ORDER BY CASE c.status WHEN 'pending' THEN 0 ELSE 1 END, c.date DESC`,
      params
    );
    res.json(
      rows.map((r) => ({
        ...camelize(r),
        employeeName: `${r.first_name} ${r.last_name}`,
        reviewerName: r.reviewer_first ? `${r.reviewer_first} ${r.reviewer_last}` : null,
      }))
    );
  })
);

router.post(
  '/corrections/:id/:action(approve|reject)',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER, ROLES.DEPARTMENT_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const action = req.params.action;
    const row = await db.get(
      `SELECT c.*, e.first_name, e.last_name FROM attendance_corrections c JOIN employees e ON e.id = c.employee_id WHERE c.id = ?`,
      [id]
    );
    if (!row) throw new ApiError(404, 'Correction request not found.');
    if (row.status !== 'pending') throw new ApiError(409, 'This request has already been reviewed.');
    if (!isHR(req.user)) {
      const ids = await teamEmployeeIds(req.user);
      if (!ids.includes(row.employee_id)) throw new ApiError(403, 'You can only review corrections for your team.');
    }
    const { note } = validate(z.object({ note: z.string().trim().max(300).optional().nullable() }), req.body);
    if (action === 'reject' && !note) throw new ApiError(422, 'Add a note explaining the rejection.');
    await db.transaction(async () => {
      const ts = nowIso();
      await db.run(
        'UPDATE attendance_corrections SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?',
        [action === 'approve' ? 'approved' : 'rejected', req.user.id, ts, note ?? null, id]
      );
      if (action === 'approve') {
        const emp = await db.get('SELECT * FROM employees WHERE id = ?', [row.employee_id]);
        const shift = await getShiftForDate(emp.id, row.date);
        const existing = await db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ?', [row.employee_id, row.date]);
        const clockInIso = row.requested_in ? at(row.date, row.requested_in) : existing?.clock_in ?? null;
        let clockOutIso = row.requested_out ? at(row.date, row.requested_out) : existing?.clock_out ?? null;
        if (clockInIso && clockOutIso && new Date(clockOutIso) <= new Date(clockInIso)) clockOutIso = at(addDays(row.date, 1), row.requested_out);
        let metrics = { workedMinutes: 0, overtimeMinutes: 0, lateMinutes: 0, earlyMinutes: 0, breakMinutes: 0, status: 'present' };
        if (clockInIso) metrics = await computeMetrics(shift, clockInIso, clockOutIso);
        if (existing) {
          await db.run(
            `UPDATE attendance SET status = ?, clock_in = ?, clock_out = ?, shift_id = ?, worked_minutes = ?, overtime_minutes = ?,
             late_minutes = ?, early_minutes = ?, source = 'correction', updated_at = ? WHERE id = ?`,
            [metrics.status, clockInIso, clockOutIso, shift.id, metrics.workedMinutes, metrics.overtimeMinutes, metrics.lateMinutes, metrics.earlyMinutes, ts, existing.id]
          );
        } else {
          await db.run(
            `INSERT INTO attendance (employee_id, date, status, clock_in, clock_out, shift_id, worked_minutes, overtime_minutes, late_minutes, early_minutes, source, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'correction', ?, ?)`,
            [row.employee_id, row.date, metrics.status, clockInIso, clockOutIso, shift.id, metrics.workedMinutes, metrics.overtimeMinutes, metrics.lateMinutes, metrics.earlyMinutes, ts, ts]
          );
        }
      }
      const user = await db.get('SELECT id FROM users WHERE employee_id = ?', [row.employee_id]);
      if (user) {
        await notify(user.id, {
          title: action === 'approve' ? 'Correction approved' : 'Correction rejected',
          body: `Your attendance correction for ${row.date} was ${action === 'approve' ? 'approved' : 'rejected'}${note ? `: ${note}` : '.'}`,
          kind: 'attendance',
          link: '/attendance',
        });
      }
    });
    await writeAudit({ actor: req.user, action: `correction_${action}d`, entity: 'attendance_correction', entityId: id, summary: `${action === 'approve' ? 'Approved' : 'Rejected'} correction for ${row.first_name} ${row.last_name} on ${row.date}`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.get(
  '/export',
  asyncHandler(async (req, res) => {
    if (!isHR(req.user) && req.user.role !== ROLES.DEPARTMENT_MANAGER) throw new ApiError(403, 'Not allowed.');
    const from = (req.query.from || addDays(localDate(), -29)).toString();
    const to = (req.query.to || localDate()).toString();
    const filter = await employeeFilter(req.user);
    let where = " WHERE e.status != 'terminated'";
    const params = [];
    if (req.query.departmentId) {
      where += ' AND e.department_id = ?';
      params.push(Number(req.query.departmentId));
    }
    where += filter.sql;
    params.push(...filter.params, from, to);
    const rows = await db.all(
      `SELECT e.emp_code, e.first_name, e.last_name, d.name AS department, a.date, a.status, a.clock_in, a.clock_out,
              a.worked_minutes, a.overtime_minutes, a.late_minutes, a.note
       FROM attendance a JOIN employees e ON e.id = a.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       ${where} AND a.date >= ? AND a.date <= ? ORDER BY a.date, e.first_name`,
      params
    );
    const esc = (v) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Employee Code', 'Employee', 'Department', 'Date', 'Status', 'Clock In', 'Clock Out', 'Worked Minutes', 'Overtime Minutes', 'Late Minutes', 'Note'];
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.emp_code,
          `${r.first_name} ${r.last_name}`,
          r.department,
          r.date,
          r.status,
          r.clock_in ? new Date(r.clock_in).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '',
          r.clock_out ? new Date(r.clock_out).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '',
          r.worked_minutes,
          r.overtime_minutes,
          r.late_minutes,
          r.note,
        ]
          .map(esc)
          .join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${from}-to-${to}.csv"`);
    res.send(`\uFEFF${lines.join('\n')}`);
  })
);

export default router;
