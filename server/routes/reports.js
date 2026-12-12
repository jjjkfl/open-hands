import express from 'express';
import { db, camelize, localDate, addDays } from '../db.js';
import { asyncHandler, ApiError, isHR, teamEmployeeIds, ROLES } from '../lib/util.js';

const router = express.Router();

const dateParam = (value, fallback) => {
  const v = (value || fallback || '').toString();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ApiError(422, 'Dates must be in YYYY-MM-DD format.');
  return v;
};

async function scopedWhere(user, alias = 'e') {
  if (isHR(user)) return { sql: '', params: [] };
  if (user.role === ROLES.DEPARTMENT_MANAGER) {
    const ids = await teamEmployeeIds(user);
    if (!ids.length) return { sql: ` AND ${alias}.id = -1`, params: [] };
    return { sql: ` AND ${alias}.id IN (${ids.map(() => '?').join(',')})`, params: ids };
  }
  return { sql: ` AND ${alias}.id = ?`, params: [user.employeeId ?? -1] };
}

router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    if (!isHR(req.user) && req.user.role !== ROLES.DEPARTMENT_MANAGER) throw new ApiError(403, 'Not allowed.');
    const from = dateParam(req.query.from, addDays(localDate(), -29));
    const to = dateParam(req.query.to, localDate());
    if (from > to) throw new ApiError(422, 'The start date must be before the end date.');
    const scope = await scopedWhere(req.user);
    const deptFilter = req.query.departmentId ? ` AND e.department_id = ${Number(req.query.departmentId)}` : '';

    const totals = await db.get(
      `SELECT COUNT(*) AS records,
         COALESCE(SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END), 0) AS present,
         COALESCE(SUM(CASE WHEN a.status = 'half_day' THEN 1 ELSE 0 END), 0) AS half_day,
         COALESCE(SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END), 0) AS absent,
         COALESCE(SUM(CASE WHEN a.status = 'on_leave' THEN 1 ELSE 0 END), 0) AS on_leave,
         COALESCE(SUM(CASE WHEN a.status = 'week_off' THEN 1 ELSE 0 END), 0) AS week_off,
         COALESCE(SUM(CASE WHEN a.status = 'holiday' THEN 1 ELSE 0 END), 0) AS holiday,
         COALESCE(SUM(CASE WHEN a.late_minutes > 0 AND a.status = 'present' THEN 1 ELSE 0 END), 0) AS late,
         COALESCE(SUM(a.worked_minutes), 0) AS worked_minutes,
         COALESCE(SUM(a.overtime_minutes), 0) AS overtime_minutes,
         COALESCE(SUM(a.late_minutes), 0) AS late_minutes,
         COALESCE(SUM(CASE WHEN a.status IN ('present','absent','half_day') THEN 1 ELSE 0 END), 0) AS working_days
       FROM attendance a JOIN employees e ON e.id = a.employee_id
       WHERE a.date >= ? AND a.date <= ? AND e.status != 'terminated'${scope.sql}${deptFilter}`,
      [from, to, ...scope.params]
    );
    const workingDays = totals.working_days || 0;
    const attendanceRate = workingDays ? Math.round(((totals.present + totals.half_day * 0.5) / workingDays) * 1000) / 10 : null;

    const byDepartment = (
      await db.all(
        `SELECT d.id, d.name,
           COUNT(DISTINCT e.id) AS headcount,
           COALESCE(SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END), 0) AS present,
           COALESCE(SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END), 0) AS absent,
           COALESCE(SUM(CASE WHEN a.status = 'half_day' THEN 1 ELSE 0 END), 0) AS half_day,
           COALESCE(SUM(CASE WHEN a.status = 'on_leave' THEN 1 ELSE 0 END), 0) AS on_leave,
           COALESCE(SUM(CASE WHEN a.late_minutes > 0 AND a.status = 'present' THEN 1 ELSE 0 END), 0) AS late,
           COALESCE(SUM(a.worked_minutes), 0) AS worked_minutes,
           COALESCE(SUM(CASE WHEN a.status IN ('present','absent','half_day') THEN 1 ELSE 0 END), 0) AS working_days
         FROM employees e
         LEFT JOIN attendance a ON a.employee_id = e.id AND a.date >= ? AND a.date <= ?
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE e.status != 'terminated'${scope.sql}${deptFilter}
         GROUP BY d.id, d.name ORDER BY d.name`,
        [from, to, ...scope.params]
      )
    ).map((r) => ({
      ...camelize(r),
      attendanceRate: r.working_days ? Math.round(((r.present + r.half_day * 0.5) / r.working_days) * 1000) / 10 : null,
      avgMinutes: r.present + r.half_day ? Math.round(r.worked_minutes / (r.present + r.half_day * 0.5)) : 0,
    }));

    const trend = (
      await db.all(
        `SELECT a.date,
           COALESCE(SUM(CASE WHEN a.status IN ('present','half_day') THEN 1 ELSE 0 END), 0) AS present,
           COALESCE(SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END), 0) AS absent,
           COALESCE(SUM(CASE WHEN a.status = 'on_leave' THEN 1 ELSE 0 END), 0) AS on_leave,
           COALESCE(SUM(CASE WHEN a.late_minutes > 0 AND a.status = 'present' THEN 1 ELSE 0 END), 0) AS late
         FROM attendance a JOIN employees e ON e.id = a.employee_id
         WHERE a.date >= ? AND a.date <= ? AND e.status != 'terminated'${scope.sql}${deptFilter}
         GROUP BY a.date ORDER BY a.date`,
        [from, to, ...scope.params]
      )
    ).map(camelize);

    const topLate = (
      await db.all(
        `SELECT e.id, e.first_name, e.last_name, e.avatar_color, d.name AS department_name,
           COUNT(*) AS late_days, COALESCE(SUM(a.late_minutes), 0) AS minutes
         FROM attendance a JOIN employees e ON e.id = a.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE a.date >= ? AND a.date <= ? AND a.late_minutes > 0 AND a.status = 'present' AND e.status != 'terminated'${scope.sql}${deptFilter}
         GROUP BY e.id, e.first_name, e.last_name, e.avatar_color, d.name ORDER BY minutes DESC LIMIT 5`,
        [from, to, ...scope.params]
      )
    ).map((r) => ({ ...camelize(r), name: `${r.first_name} ${r.last_name}` }));

    const overtimeLeaders = (
      await db.all(
        `SELECT e.id, e.first_name, e.last_name, e.avatar_color, d.name AS department_name,
           COALESCE(SUM(a.overtime_minutes), 0) AS minutes
         FROM attendance a JOIN employees e ON e.id = a.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE a.date >= ? AND a.date <= ? AND a.overtime_minutes > 0 AND e.status != 'terminated'${scope.sql}${deptFilter}
         GROUP BY e.id, e.first_name, e.last_name, e.avatar_color, d.name ORDER BY minutes DESC LIMIT 5`,
        [from, to, ...scope.params]
      )
    ).map((r) => ({ ...camelize(r), name: `${r.first_name} ${r.last_name}` }));

    const statusDistribution = [
      { status: 'present', value: totals.present },
      { status: 'absent', value: totals.absent },
      { status: 'half_day', value: totals.half_day },
      { status: 'on_leave', value: totals.on_leave },
    ];

    res.json({
      from,
      to,
      totals: { ...camelize(totals), attendanceRate, avgMinutes: totals.present ? Math.round(totals.worked_minutes / totals.present) : 0 },
      byDepartment,
      trend,
      topLate,
      overtimeLeaders,
      statusDistribution,
    });
  })
);

router.get(
  '/headcount',
  asyncHandler(async (req, res) => {
    if (!isHR(req.user) && req.user.role !== ROLES.DEPARTMENT_MANAGER) throw new ApiError(403, 'Not allowed.');
    const scope = await scopedWhere(req.user);
    const total = (await db.get(`SELECT COUNT(*) AS c FROM employees e WHERE e.status != 'terminated'${scope.sql}`, scope.params)).c;
    const byDepartment = (
      await db.all(
        `SELECT d.name, COUNT(e.id) AS value FROM departments d
         LEFT JOIN employees e ON e.department_id = d.id AND e.status != 'terminated'${scope.sql}
         GROUP BY d.id, d.name ORDER BY value DESC`,
        scope.params
      )
    ).map(camelize);
    const byType = (
      await db.all(`SELECT employment_type AS name, COUNT(*) AS value FROM employees e WHERE e.status != 'terminated'${scope.sql} GROUP BY employment_type`, scope.params)
    ).map(camelize);
    const byMode = (
      await db.all(`SELECT work_mode AS name, COUNT(*) AS value FROM employees e WHERE e.status != 'terminated'${scope.sql} GROUP BY work_mode`, scope.params)
    ).map(camelize);
    const byGender = (
      await db.all(
        `SELECT COALESCE(gender, 'unspecified') AS name, COUNT(*) AS value FROM employees e WHERE e.status != 'terminated'${scope.sql} GROUP BY COALESCE(gender, 'unspecified')`,
        scope.params
      )
    ).map(camelize);
    const twelveMonthsAgo = addDays(localDate(), -365);
    const joiners = (
      await db.all(
        `SELECT SUBSTRING(join_date, 1, 7) AS month, COUNT(*) AS count FROM employees e
         WHERE join_date >= ?${scope.sql} GROUP BY SUBSTRING(join_date, 1, 7) ORDER BY month`,
        [twelveMonthsAgo, ...scope.params]
      )
    ).map(camelize);
    const exits = (
      await db.all(
        `SELECT SUBSTRING(exit_date, 1, 7) AS month, COUNT(*) AS count FROM employees e
         WHERE exit_date IS NOT NULL AND exit_date >= ?${scope.sql} GROUP BY SUBSTRING(exit_date, 1, 7) ORDER BY month`,
        [twelveMonthsAgo, ...scope.params]
      )
    ).map(camelize);
    const today = localDate();
    const tenure = (
      await db.all(
        `SELECT bucket AS name, COUNT(*) AS value FROM (
           SELECT CASE
             WHEN DATEDIFF(?, STR_TO_DATE(join_date, '%Y-%m-%d')) < 365 THEN '< 1 year'
             WHEN DATEDIFF(?, STR_TO_DATE(join_date, '%Y-%m-%d')) < 730 THEN '1–2 years'
             WHEN DATEDIFF(?, STR_TO_DATE(join_date, '%Y-%m-%d')) < 1095 THEN '2–3 years'
             ELSE '3+ years' END AS bucket
           FROM employees e WHERE status != 'terminated'${scope.sql}
         ) t GROUP BY bucket`,
        [today, today, today, ...scope.params]
      )
    ).map(camelize);
    res.json({ total, byDepartment, byType, byMode, byGender, joiners, exits, tenure });
  })
);

router.get(
  '/employees/export',
  asyncHandler(async (req, res) => {
    if (!isHR(req.user)) throw new ApiError(403, 'Only HR can export employee data.');
    const rows = await db.all(
      `SELECT e.emp_code, e.first_name, e.last_name, e.email, e.phone, e.join_date, e.status, e.employment_type,
              e.work_mode, d.name AS department, des.title AS designation, m.emp_code AS manager_code, e.ctc
       FROM employees e LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN designations des ON des.id = e.designation_id LEFT JOIN employees m ON m.id = e.manager_id
       WHERE e.status != 'terminated' ORDER BY e.first_name`
    );
    const esc = (v) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Employee Code', 'First Name', 'Last Name', 'Email', 'Phone', 'Join Date', 'Status', 'Employment Type', 'Work Mode', 'Department', 'Designation', 'Manager', 'CTC'];
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push(
        [r.emp_code, r.first_name, r.last_name, r.email, r.phone, r.join_date, r.status, r.employment_type, r.work_mode, r.department, r.designation, r.manager_code, r.ctc]
          .map(esc)
          .join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="employees.csv"');
    res.send(`\uFEFF${lines.join('\n')}`);
  })
);

export default router;
