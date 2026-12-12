import {
  db,
  camelize,
  localDate,
  addDays,
  weekday,
  dateRange,
  getSettings,
  nowIso,
} from '../db.js';
import { ApiError, ROLES, parseJson } from './util.js';

const dayStart = (dateStr) => new Date(`${dateStr}T00:00:00`);
const toDateTime = (dateStr, hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  const d = dayStart(dateStr);
  d.setHours(h, m, 0, 0);
  return d;
};

export function shiftWindow(dateStr, shift) {
  const start = toDateTime(dateStr, shift.startTime);
  let end = toDateTime(dateStr, shift.endTime);
  if (end <= start) end = new Date(end.getTime() + 86400000);
  return { start, end };
}

export async function getShiftForDate(employeeId, dateStr) {
  const row = await db.get(
    `SELECT s.* FROM shift_assignments sa JOIN shifts s ON s.id = sa.shift_id
     WHERE sa.employee_id = ? AND sa.effective_from <= ? AND (sa.effective_to IS NULL OR sa.effective_to >= ?)
     ORDER BY sa.effective_from DESC, sa.id DESC LIMIT 1`,
    [employeeId, dateStr, dateStr]
  );
  if (row) return camelize(row);
  const emp = await db.get('SELECT default_shift_id FROM employees WHERE id = ?', [employeeId]);
  if (emp?.default_shift_id) {
    const s = await db.get('SELECT * FROM shifts WHERE id = ?', [emp.default_shift_id]);
    if (s) return camelize(s);
  }
  return camelize(await db.get('SELECT * FROM shifts WHERE is_active = 1 ORDER BY id LIMIT 1'));
}

export async function getHoliday(dateStr) {
  return camelize(await db.get('SELECT * FROM holidays WHERE date = ? ORDER BY id LIMIT 1', [dateStr]));
}

export function isWeekOff(shift, dateStr) {
  const offs = parseJson(shift?.weeklyOffs, [0, 6]);
  return offs.includes(weekday(dateStr));
}

export async function computeMetrics(shift, clockInIso, clockOutIso) {
  const inD = new Date(clockInIso);
  const dateStr = localDate(inD);
  const { start, end } = shiftWindow(dateStr, shift);
  const lateMinutes = Math.max(0, Math.round((inD - start) / 60000) - (shift.graceMinutes ?? 0));
  let worked = 0;
  let overtime = 0;
  let earlyMinutes = 0;
  if (clockOutIso) {
    const outD = new Date(clockOutIso);
    worked = Math.max(0, Math.round((outD - inD) / 60000));
    if (worked > 360) worked -= shift.breakMinutes ?? 0;
    worked = Math.max(0, worked);
    const settings = await getSettings('attendance');
    if (settings?.overtimeEnabled) {
      const threshold = settings?.overtimeAfterMinutes ?? 30;
      overtime = Math.max(0, worked - (shift.fullDayMinutes ?? 480) - threshold);
    }
    earlyMinutes = Math.max(0, Math.round((end - outD) / 60000));
  }
  let status = 'present';
  if (clockOutIso) {
    if (worked >= (shift.fullDayMinutes ?? 480) * 0.85) status = 'present';
    else if (worked >= (shift.halfDayMinutes ?? 240)) status = 'half_day';
    else status = 'absent';
  }
  return { status, workedMinutes: worked, overtimeMinutes: overtime, lateMinutes, earlyMinutes, breakMinutes: worked > 360 ? shift.breakMinutes ?? 0 : 0 };
}

export async function classifyDay(employee, dateStr) {
  if (employee.join_date && dateStr < employee.join_date) return 'not_joined';
  if (employee.exit_date && dateStr >= employee.exit_date) return 'exited';
  const shift = await getShiftForDate(employee.id, dateStr);
  if (await getHoliday(dateStr)) return 'holiday';
  if (isWeekOff(shift, dateStr)) return 'week_off';
  const leave = await db.get(
    `SELECT lr.id, lt.name AS leave_type FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
     WHERE lr.employee_id = ? AND lr.status = 'approved' AND lr.from_date <= ? AND lr.to_date >= ? LIMIT 1`,
    [employee.id, dateStr, dateStr]
  );
  if (leave) return 'on_leave';
  return 'working';
}

/** Fill in missing attendance rows for past dates so registers and reports are complete. */
export async function reconcileAttendance(employeeIds, from, to) {
  const today = localDate();
  const maxDate = to < addDays(today, -1) ? to : addDays(today, -1);
  if (from > maxDate) return 0;
  const employees = employeeIds?.length
    ? await db.all(`SELECT id, join_date, exit_date FROM employees WHERE id IN (${employeeIds.map(() => '?').join(',')})`, employeeIds)
    : await db.all('SELECT id, join_date, exit_date FROM employees');
  let created = 0;
  await db.transaction(async () => {
    for (const emp of employees) {
      for (const d of dateRange(from, maxDate)) {
        if (await db.get('SELECT id, status FROM attendance WHERE employee_id = ? AND date = ?', [emp.id, d])) continue;
        const kind = await classifyDay(emp, d);
        if (kind === 'not_joined' || kind === 'exited') continue;
        const shift = await getShiftForDate(emp.id, d);
        const note =
          kind === 'holiday'
            ? (await getHoliday(d))?.name
            : kind === 'on_leave'
              ? 'Approved leave'
              : kind === 'week_off'
                ? 'Weekly off'
                : null;
        await db.run(
          'INSERT IGNORE INTO attendance (employee_id, date, status, shift_id, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [emp.id, d, kind, shift?.id ?? null, note, nowIso(), nowIso()]
        );
        created++;
      }
    }
  });
  return created;
}

export async function clockIn(employeeId, { note, source = 'web' } = {}) {
  const now = new Date();
  const dateStr = localDate(now);
  const shift = await getShiftForDate(employeeId, dateStr);
  const existing = await db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ?', [employeeId, dateStr]);
  if (existing?.clock_in) {
    throw new ApiError(409, 'You have already clocked in today.');
  }
  const metrics = await computeMetrics(shift, now.toISOString(), null);
  const ts = nowIso();
  if (existing) {
    await db.run(
      `UPDATE attendance SET clock_in = ?, status = 'present', shift_id = ?, late_minutes = ?, source = ?, note = ?, updated_at = ? WHERE id = ?`,
      [now.toISOString(), shift.id, metrics.lateMinutes, source, note ?? existing.note, ts, existing.id]
    );
  } else {
    await db.run(
      `INSERT INTO attendance (employee_id, date, status, clock_in, shift_id, late_minutes, source, note, created_at, updated_at)
       VALUES (?, ?, 'present', ?, ?, ?, ?, ?, ?, ?)`,
      [employeeId, dateStr, now.toISOString(), shift.id, metrics.lateMinutes, source, note ?? null, ts, ts]
    );
  }
  return camelize(await db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ?', [employeeId, dateStr]));
}

export async function clockOut(employeeId, { note } = {}) {
  const now = new Date();
  const dateStr = localDate(now);
  const row = await db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ?', [employeeId, dateStr]);
  if (!row?.clock_in) throw new ApiError(409, 'You need to clock in before clocking out.');
  if (row.clock_out) throw new ApiError(409, 'You have already clocked out today.');
  const shift = await getShiftForDate(employeeId, dateStr);
  const metrics = await computeMetrics(shift, row.clock_in, now.toISOString());
  await db.run(
    `UPDATE attendance SET clock_out = ?, status = ?, worked_minutes = ?, overtime_minutes = ?, early_minutes = ?,
     break_minutes = ?, note = COALESCE(?, note), updated_at = ? WHERE id = ?`,
    [
      now.toISOString(),
      metrics.status,
      metrics.workedMinutes,
      metrics.overtimeMinutes,
      metrics.earlyMinutes,
      metrics.breakMinutes,
      note ?? null,
      nowIso(),
      row.id,
    ]
  );
  return camelize(await db.get('SELECT * FROM attendance WHERE id = ?', [row.id]));
}

export async function leaveDays(employeeId, fromDate, toDate, { isHalfDay = false, includeWeeklyOffs = false } = {}) {
  if (toDate < fromDate) throw new ApiError(422, 'The end date cannot be before the start date.');
  const breakdown = [];
  let days = 0;
  for (const d of dateRange(fromDate, toDate)) {
    const shift = await getShiftForDate(employeeId, d);
    const holiday = await getHoliday(d);
    const off = isWeekOff(shift, d);
    if (holiday) breakdown.push({ date: d, type: 'holiday', label: holiday.name });
    else if (off && !includeWeeklyOffs) breakdown.push({ date: d, type: 'week_off', label: 'Weekly off' });
    else {
      days += 1;
      breakdown.push({ date: d, type: 'working' });
    }
  }
  if (isHalfDay) {
    if (fromDate !== toDate) throw new ApiError(422, 'Half-day leave must be applied for a single date.');
    if (days === 0) throw new ApiError(422, 'The selected date is a holiday or weekly off.');
    days = 0.5;
  }
  return { days, breakdown };
}

export async function getLeaveType(id) {
  return camelize(await db.get('SELECT * FROM leave_types WHERE id = ?', [id]));
}

export async function ensureBalances(employeeId, year = new Date().getFullYear()) {
  const emp = await db.get('SELECT gender FROM employees WHERE id = ?', [employeeId]);
  const types = await db.all('SELECT * FROM leave_types WHERE is_active = 1');
  for (const t of types) {
    if (t.applies_to_gender && t.applies_to_gender !== emp?.gender) {
      await db.run('DELETE FROM leave_balances WHERE employee_id = ? AND leave_type_id = ? AND year = ?', [employeeId, t.id, year]);
      continue;
    }
    await db.run(
      'INSERT IGNORE INTO leave_balances (employee_id, leave_type_id, year, allocated) VALUES (?, ?, ?, ?)',
      [employeeId, t.id, year, t.annual_quota]
    );
  }
  await recalcBalances(employeeId, year);
}

export async function recalcBalances(employeeId, year) {
  const emp = await db.get('SELECT gender FROM employees WHERE id = ?', [employeeId]);
  const types = await db.all('SELECT * FROM leave_types');
  for (const t of types) {
    if (t.applies_to_gender && t.applies_to_gender !== emp?.gender) {
      await db.run('DELETE FROM leave_balances WHERE employee_id = ? AND leave_type_id = ? AND year = ?', [employeeId, t.id, year]);
      continue;
    }
    const usedRow = await db.get(
      `SELECT COALESCE(SUM(days),0) AS v FROM leave_requests WHERE employee_id = ? AND leave_type_id = ?
       AND status = 'approved' AND SUBSTRING(from_date, 1, 4) = ?`,
      [employeeId, t.id, String(year)]
    );
    const pendingRow = await db.get(
      `SELECT COALESCE(SUM(days),0) AS v FROM leave_requests WHERE employee_id = ? AND leave_type_id = ?
       AND status = 'pending' AND SUBSTRING(from_date, 1, 4) = ?`,
      [employeeId, t.id, String(year)]
    );
    const used = Number(usedRow?.v ?? 0);
    const pending = Number(pendingRow?.v ?? 0);
    const existing = await db.get(
      'SELECT id, allocated FROM leave_balances WHERE employee_id = ? AND leave_type_id = ? AND year = ?',
      [employeeId, t.id, year]
    );
    if (existing) {
      await db.run('UPDATE leave_balances SET used = ?, pending = ? WHERE id = ?', [used, pending, existing.id]);
    } else {
      await db.run(
        'INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending) VALUES (?, ?, ?, ?, ?, ?)',
        [employeeId, t.id, year, t.annual_quota, used, pending]
      );
    }
  }
}

export async function balanceFor(employeeId, leaveTypeId, year = new Date().getFullYear()) {
  const type = await getLeaveType(leaveTypeId);
  if (!type) throw new ApiError(404, 'Leave type not found.');
  let row = await db.get(
    'SELECT * FROM leave_balances WHERE employee_id = ? AND leave_type_id = ? AND year = ?',
    [employeeId, leaveTypeId, year]
  );
  if (!row) {
    await db.run(
      'INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated) VALUES (?, ?, ?, ?)',
      [employeeId, leaveTypeId, year, type.annualQuota]
    );
    row = await db.get(
      'SELECT * FROM leave_balances WHERE employee_id = ? AND leave_type_id = ? AND year = ?',
      [employeeId, leaveTypeId, year]
    );
  }
  const available = row.allocated - row.used - row.pending;
  return { ...camelize(row), available, isUnlimited: type.annualQuota === 0 };
}

/** Builds the sequential approval chain for a leave request. */
export async function buildApprovalSteps(employeeId) {
  const employee = await db.get('SELECT * FROM employees WHERE id = ?', [employeeId]);
  const settings = await getSettings('leave');
  const steps = [];
  const seen = new Set();
  if (employee?.manager_id && employee.manager_id !== employeeId) {
    const mgr = await db.get(
      'SELECT u.id AS user_id FROM users u JOIN employees e ON e.id = u.employee_id WHERE e.id = ? AND u.is_active = 1',
      [employee.manager_id]
    );
    if (mgr) {
      steps.push({ approverId: mgr.user_id, role: 'Reporting Manager' });
      seen.add(mgr.user_id);
    }
  }
  const needHR = settings.approvalLevels >= 2 || steps.length === 0;
  if (needHR) {
    const hr = await db.get(
      "SELECT u.id FROM users u WHERE u.role IN ('hr_manager','super_admin') AND u.is_active = 1 ORDER BY CASE u.role WHEN 'hr_manager' THEN 0 ELSE 1 END LIMIT 1"
    );
    if (hr && !seen.has(hr.id)) {
      steps.push({ approverId: hr.id, role: 'HR Manager' });
      seen.add(hr.id);
    }
  }
  if (steps.length === 0) {
    const sa = await db.get("SELECT id FROM users WHERE role = 'super_admin' AND is_active = 1 LIMIT 1");
    if (sa) steps.push({ approverId: sa.id, role: 'Super Administrator' });
  }
  return steps;
}

export async function syncLeaveAttendance(request) {
  const dates = dateRange(request.from_date, request.to_date);
  const emp = await db.get('SELECT join_date, exit_date FROM employees WHERE id = ?', [request.employee_id]);
  for (const d of dates) {
    if (emp?.join_date && d < emp.join_date) continue;
    const existing = await db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ?', [request.employee_id, d]);
    if (request.status === 'approved') {
      const holiday = await getHoliday(d);
      const off = isWeekOff(await getShiftForDate(request.employee_id, d), d);
      const status = holiday ? 'holiday' : off ? 'week_off' : 'on_leave';
      const note = holiday ? holiday.name : off ? 'Weekly off' : 'Approved leave';
      const ts = nowIso();
      if (!existing) {
        await db.run(
          'INSERT INTO attendance (employee_id, date, status, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          [request.employee_id, d, status, note, ts, ts]
        );
      } else if (!existing.clock_in) {
        await db.run('UPDATE attendance SET status = ?, note = ?, updated_at = ? WHERE id = ?', [
          status,
          note,
          ts,
          existing.id,
        ]);
      }
    } else if (existing && existing.status === 'on_leave' && !existing.clock_in) {
      const kind = await classifyDay(emp, d);
      if (kind === 'working') {
        await db.run('DELETE FROM attendance WHERE id = ?', [existing.id]);
      } else {
        await db.run('UPDATE attendance SET status = ?, updated_at = ? WHERE id = ?', [kind, nowIso(), existing.id]);
      }
    }
  }
}

export async function leaveRequestWithDetails(id) {
  const row = await db.get(
    `SELECT lr.*, lt.name AS leave_type, lt.color AS leave_color, lt.is_paid,
            e.first_name, e.last_name, e.emp_code, e.avatar_color, e.department_id, e.manager_id,
            d.name AS department_name, des.title AS designation,
            du.id AS decided_by_user_id
     FROM leave_requests lr
     JOIN leave_types lt ON lt.id = lr.leave_type_id
     JOIN employees e ON e.id = lr.employee_id
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN designations des ON des.id = e.designation_id
     LEFT JOIN users du ON du.id = lr.decided_by
     WHERE lr.id = ?`,
    [id]
  );
  if (!row) return null;
  const stepRows = await db.all(
    `SELECT s.*, u.email AS approver_email, e.first_name AS approver_first, e.last_name AS approver_last
     FROM leave_request_steps s
     LEFT JOIN users u ON u.id = s.approver_id
     LEFT JOIN employees e ON e.id = u.employee_id
     WHERE s.leave_request_id = ? ORDER BY s.step`,
    [id]
  );
  const steps = stepRows.map((s) => ({
    ...camelize(s),
    approverName: s.approver_first ? `${s.approver_first} ${s.approver_last}` : s.approver_email,
  }));
  return { ...camelize(row), steps };
}

export async function leaveSummary(employeeId, year = new Date().getFullYear()) {
  await ensureBalances(employeeId, year);
  const emp = await db.get('SELECT gender FROM employees WHERE id = ?', [employeeId]);
  const rows = await db.all(
    `SELECT lb.*, lt.name, lt.code, lt.color, lt.annual_quota, lt.is_paid
     FROM leave_balances lb JOIN leave_types lt ON lt.id = lb.leave_type_id
     WHERE lb.employee_id = ? AND lb.year = ? AND lt.is_active = 1
       AND (lt.applies_to_gender IS NULL OR lt.applies_to_gender = ?)
     ORDER BY lt.sort_order, lt.id`,
    [employeeId, year, emp?.gender ?? '']
  );
  return rows.map((r) => ({
    ...camelize(r),
    available: r.annual_quota === 0 ? null : r.allocated - r.used - r.pending,
    isUnlimited: r.annual_quota === 0,
  }));
}

export const APPROVER_ROLES = [ROLES.SUPER_ADMIN, ROLES.HR_MANAGER, ROLES.DEPARTMENT_MANAGER];
