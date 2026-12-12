import express from 'express';
import { db, camelize, localDate, addDays, dateRange } from '../db.js';
import { asyncHandler, isHR, teamEmployeeIds, ROLES } from '../lib/util.js';
import { getShiftForDate, reconcileAttendance, getHoliday, isWeekOff } from '../lib/domain.js';

const router = express.Router();

async function trendFor(employeeIds, days = 14) {
  const today = localDate();
  const from = addDays(today, -(days - 1));
  const params = [from, today];
  let filter = '';
  if (employeeIds) {
    if (!employeeIds.length) return [];
    filter = ` AND employee_id IN (${employeeIds.map(() => '?').join(',')})`;
    params.push(...employeeIds);
  }
  const rows = await db.all(
    `SELECT date,
      COALESCE(SUM(CASE WHEN status IN ('present','half_day') THEN 1 ELSE 0 END), 0) AS present,
      COALESCE(SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END), 0) AS absent,
      COALESCE(SUM(CASE WHEN status = 'on_leave' THEN 1 ELSE 0 END), 0) AS on_leave,
      COALESCE(SUM(CASE WHEN late_minutes > 0 AND status = 'present' THEN 1 ELSE 0 END), 0) AS late
     FROM attendance WHERE date >= ? AND date <= ?${filter} GROUP BY date ORDER BY date`,
    params
  );
  return rows.map(camelize);
}

async function snapshot(employeeIds) {
  const today = localDate();
  const employees = employeeIds
    ? await db.all(
        `SELECT e.id, e.first_name, e.last_name, e.emp_code, e.avatar_color, e.department_id, e.join_date, e.exit_date, d.name AS department_name
         FROM employees e LEFT JOIN departments d ON d.id = e.department_id
         WHERE e.status != 'terminated' ${employeeIds.length ? `AND e.id IN (${employeeIds.map(() => '?').join(',')})` : 'AND 1=0'}`,
        employeeIds
      )
    : await db.all(
        `SELECT e.id, e.first_name, e.last_name, e.emp_code, e.avatar_color, e.department_id, e.join_date, e.exit_date, d.name AS department_name
         FROM employees e LEFT JOIN departments d ON d.id = e.department_id WHERE e.status != 'terminated'`
      );
  const attRows = await db.all('SELECT * FROM attendance WHERE date = ?', [today]);
  const att = new Map(attRows.map((r) => [r.employee_id, r]));
  const holiday = await getHoliday(today);
  const out = { total: employees.length, present: 0, absent: 0, onLeave: 0, late: 0, notMarked: 0, weekOff: 0, holiday: 0, working: 0, onLeavePeople: [], latePeople: [] };
  for (const e of employees) {
    if (e.join_date > today) continue;
    const shift = await getShiftForDate(e.id, today);
    if (holiday) {
      out.holiday++;
      continue;
    }
    if (isWeekOff(shift, today)) {
      out.weekOff++;
      continue;
    }
    out.working++;
    const a = att.get(e.id);
    if (!a) {
      out.notMarked++;
      continue;
    }
    if (a.status === 'on_leave') {
      out.onLeave++;
      out.onLeavePeople.push({ id: e.id, name: `${e.first_name} ${e.last_name}`, avatarColor: e.avatar_color, department: e.department_name, leaveType: a.note });
    } else if (a.status === 'absent') out.absent++;
    else if (a.status === 'present' || a.status === 'half_day') {
      if (a.clock_in) out.present++;
      if (a.late_minutes > 0 && a.status === 'present') {
        out.late++;
        out.latePeople.push({ id: e.id, name: `${e.first_name} ${e.last_name}`, avatarColor: e.avatar_color, minutes: a.late_minutes, clockIn: a.clock_in });
      }
    } else if (a.status === 'week_off') out.weekOff++;
  }
  return out;
}

async function upcomingHolidays(limit = 3) {
  return (
    await db.all('SELECT * FROM holidays WHERE date >= ? ORDER BY date LIMIT ?', [localDate(), limit])
  ).map(camelize);
}

async function birthdaysThisMonth() {
  const month = String(new Date().getMonth() + 1).padStart(2, '0');
  return (
    await db.all(
      `SELECT id, first_name, last_name, dob, avatar_color, department_id FROM employees
       WHERE status != 'terminated' AND dob IS NOT NULL AND SUBSTRING(dob, 6, 2) = ? ORDER BY SUBSTRING(dob, 9, 2)`,
      [month]
    )
  ).map((r) => ({ ...camelize(r), name: `${r.first_name} ${r.last_name}` }));
}

async function myLeaveBalances(employeeId) {
  if (!employeeId) return [];
  return (
    await db.all(
      `SELECT lt.id, lt.name, lt.code, lt.color, lb.allocated, lb.used, lb.pending,
              CASE WHEN lt.annual_quota = 0 THEN NULL ELSE lb.allocated - lb.used - lb.pending END AS available
       FROM leave_balances lb JOIN leave_types lt ON lt.id = lb.leave_type_id
       WHERE lb.employee_id = ? AND lb.year = ? AND lt.is_active = 1 ORDER BY lt.sort_order`,
      [employeeId, new Date().getFullYear()]
    )
  ).map(camelize);
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    const today = localDate();
    const monthStart = `${today.slice(0, 7)}-01`;
    await reconcileAttendance(null, addDays(today, -2), today);

    const myAttendance = user.employeeId
      ? await db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ?', [user.employeeId, today])
      : null;
    const myShift = user.employeeId ? await getShiftForDate(user.employeeId, today) : null;
    const myMonth = user.employeeId
      ? camelize(
          await db.get(
            `SELECT COALESCE(SUM(CASE WHEN status IN ('present','half_day') THEN 1 ELSE 0 END), 0) AS present,
                    COALESCE(SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END), 0) AS absent,
                    COALESCE(SUM(CASE WHEN status = 'on_leave' THEN 1 ELSE 0 END), 0) AS on_leave,
                    COALESCE(SUM(CASE WHEN late_minutes > 0 AND status = 'present' THEN 1 ELSE 0 END), 0) AS late,
                    COALESCE(SUM(worked_minutes), 0) AS worked_minutes,
                    COALESCE(SUM(overtime_minutes), 0) AS overtime_minutes
             FROM attendance WHERE employee_id = ? AND date >= ?`,
            [user.employeeId, monthStart]
          )
        )
      : null;
    const myPendingLeave = user.employeeId
      ? (await db.get("SELECT COUNT(*) AS c FROM leave_requests WHERE employee_id = ? AND status = 'pending'", [user.employeeId])).c
      : 0;
    const myUpcomingLeave = user.employeeId
      ? (
          await db.all(
            `SELECT lr.id, lr.from_date, lr.to_date, lr.days, lr.status, lt.name AS leave_type, lt.color
             FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
             WHERE lr.employee_id = ? AND lr.to_date >= ? AND lr.status IN ('approved','pending') ORDER BY lr.from_date LIMIT 3`,
            [user.employeeId, today]
          )
        ).map(camelize)
      : [];
    const myCorrections = user.employeeId
      ? (await db.get("SELECT COUNT(*) AS c FROM attendance_corrections WHERE employee_id = ? AND status = 'pending'", [user.employeeId])).c
      : 0;
    const announcements = (
      await db.all(
        `SELECT a.id, a.title, a.category, a.priority, a.published_at, a.is_pinned FROM announcements a
         WHERE (a.audience = 'all' OR (a.audience = 'department' AND a.department_id = ?)
                OR (a.audience = 'managers' AND ? IN ('department_manager','hr_manager','super_admin')))
           AND (a.expires_at IS NULL OR a.expires_at >= ?)
         ORDER BY a.is_pinned DESC, a.published_at DESC LIMIT 4`,
        [user.departmentId ?? -1, user.role, today]
      )
    ).map(camelize);

    const weekSchedule = [];
    if (user.employeeId) {
      for (const d of dateRange(today, addDays(today, 6))) {
        const shift = await getShiftForDate(user.employeeId, d);
        weekSchedule.push({
          date: d,
          shiftName: shift?.name,
          startTime: shift?.startTime,
          endTime: shift?.endTime,
          isWeekOff: isWeekOff(shift, d),
          isHoliday: !!(await getHoliday(d)),
        });
      }
    }

    const payload = {
      role: user.role,
      today,
      holiday: await getHoliday(today),
      my: {
        attendance: myAttendance ? camelize(myAttendance) : null,
        shift: myShift,
        month: myMonth,
        leaveBalances: await myLeaveBalances(user.employeeId),
        pendingLeave: myPendingLeave,
        pendingCorrections: myCorrections,
        upcomingLeave: myUpcomingLeave,
      },
      weekSchedule,
      announcements,
      upcomingHolidays: await upcomingHolidays(),
      birthdays: await birthdaysThisMonth(),
      trend: await trendFor(null, 14),
    };

    if (user.role === ROLES.EMPLOYEE && user.employeeId) {
      payload.trend = await trendFor([user.employeeId], 14);
    }

    if (isHR(user)) {
      const snap = await snapshot(null);
      const pendingLeave = (await db.get("SELECT COUNT(*) AS c FROM leave_requests WHERE status = 'pending'")).c;
      const pendingCorrections = (await db.get("SELECT COUNT(*) AS c FROM attendance_corrections WHERE status = 'pending'")).c;
      const headcount = (await db.get("SELECT COUNT(*) AS c FROM employees WHERE status != 'terminated'")).c;
      const newJoiners = (
        await db.get("SELECT COUNT(*) AS c FROM employees WHERE join_date >= ? AND status != 'terminated'", [addDays(today, -30)])
      ).c;
      const exits = (await db.get('SELECT COUNT(*) AS c FROM employees WHERE exit_date >= ?', [addDays(today, -365)])).c;
      const departments = (
        await db.all(
          `SELECT d.id, d.name, d.code, (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id AND e.status != 'terminated') AS headcount
           FROM departments d ORDER BY headcount DESC`
        )
      ).map(camelize);
      const attendanceRate = snap.working > 0 ? Math.round((snap.present / snap.working) * 1000) / 10 : null;
      const probations = (
        await db.all(
          `SELECT e.id, e.first_name, e.last_name, e.avatar_color, e.probation_end_date, d.name AS department_name
           FROM employees e LEFT JOIN departments d ON d.id = e.department_id
           WHERE e.status IN ('active','probation') AND e.probation_end_date BETWEEN ? AND ?
           ORDER BY e.probation_end_date LIMIT 5`,
          [today, addDays(today, 45)]
        )
      ).map((r) => ({ ...camelize(r), name: `${r.first_name} ${r.last_name}` }));
      const recentJoiners = (
        await db.all(
          `SELECT e.id, e.first_name, e.last_name, e.join_date, e.avatar_color, e.status, d.name AS department_name, des.title AS designation
           FROM employees e LEFT JOIN departments d ON d.id = e.department_id LEFT JOIN designations des ON des.id = e.designation_id
           WHERE e.status != 'terminated' ORDER BY e.join_date DESC LIMIT 5`
        )
      ).map((r) => ({ ...camelize(r), name: `${r.first_name} ${r.last_name}` }));
      const upcomingLeave = (
        await db.all(
          `SELECT lr.id, lr.from_date, lr.to_date, lr.days, lr.status, lt.name AS leave_type, lt.color,
                  e.first_name, e.last_name, e.avatar_color, d.name AS department_name
           FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
           JOIN employees e ON e.id = lr.employee_id LEFT JOIN departments d ON d.id = e.department_id
           WHERE lr.status = 'approved' AND lr.from_date >= ? AND lr.from_date <= ?
           ORDER BY lr.from_date LIMIT 6`,
          [today, addDays(today, 14)]
        )
      ).map((r) => ({ ...camelize(r), name: `${r.first_name} ${r.last_name}` }));
      const recentAudit = (await db.all('SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 6')).map(camelize);
      const presentList = (
        await db.all(
          `SELECT e.id, e.first_name, e.last_name, e.avatar_color, a.clock_in, a.status, d.name AS department_name
           FROM attendance a JOIN employees e ON e.id = a.employee_id LEFT JOIN departments d ON d.id = e.department_id
           WHERE a.date = ? AND a.clock_in IS NOT NULL ORDER BY a.clock_in DESC LIMIT 6`,
          [today]
        )
      ).map((r) => ({ ...camelize(r), name: `${r.first_name} ${r.last_name}` }));
      payload.admin = {
        ...snap,
        headcount,
        newJoiners,
        exits,
        attendanceRate,
        pendingLeave,
        pendingCorrections,
        departments,
        probations,
        recentJoiners,
        upcomingLeave,
        recentAudit,
        presentList,
      };
    } else if (user.role === ROLES.DEPARTMENT_MANAGER) {
      const ids = await teamEmployeeIds(user);
      const snap = await snapshot(ids);
      const pending = ids.length
        ? (
            await db.get(
              `SELECT COUNT(DISTINCT lr.id) AS c FROM leave_requests lr JOIN leave_request_steps s ON s.leave_request_id = lr.id
               WHERE lr.status = 'pending' AND s.status = 'pending' AND s.approver_id = ?`,
              [user.id]
            )
          ).c
        : 0;
      const teamMembers = ids.length
        ? (
            await db.all(
              `SELECT e.id, e.first_name, e.last_name, e.emp_code, e.avatar_color, des.title AS designation,
                      d.name AS department_name,
                      (SELECT status FROM attendance a WHERE a.employee_id = e.id AND a.date = ?) AS today_status,
                      (SELECT clock_in FROM attendance a WHERE a.employee_id = e.id AND a.date = ?) AS clock_in
               FROM employees e LEFT JOIN departments d ON d.id = e.department_id
               LEFT JOIN designations des ON des.id = e.designation_id
               WHERE e.id IN (${ids.map(() => '?').join(',')}) AND e.status != 'terminated' ORDER BY e.first_name`,
              [today, today, ...ids]
            )
          ).map((r) => ({ ...camelize(r), name: `${r.first_name} ${r.last_name}` }))
        : [];
      const upcomingTeamLeave = ids.length
        ? (
            await db.all(
              `SELECT lr.id, lr.from_date, lr.to_date, lr.days, lr.status, lt.name AS leave_type, lt.color,
                      e.first_name, e.last_name, e.avatar_color
               FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
               JOIN employees e ON e.id = lr.employee_id
               WHERE lr.employee_id IN (${ids.map(() => '?').join(',')}) AND lr.status IN ('approved','pending') AND lr.to_date >= ?
               ORDER BY lr.from_date LIMIT 5`,
              [...ids, today]
            )
          ).map((r) => ({ ...camelize(r), name: `${r.first_name} ${r.last_name}` }))
        : [];
      payload.manager = {
        ...snap,
        teamSize: ids.length,
        pendingApprovals: pending,
        teamMembers,
        upcomingTeamLeave,
        trend: await trendFor(ids, 14),
      };
    }

    res.json(payload);
  })
);

export default router;
