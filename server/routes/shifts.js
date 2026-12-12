import express from 'express';
import { z } from 'zod';
import { db, camelize, writeAudit, notify, dateRange, localDate, addDays, nowIso } from '../db.js';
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
import { getShiftForDate, isWeekOff } from '../lib/domain.js';

const router = express.Router();

const shiftSchema = z.object({
  name: z.string().trim().min(2, 'Shift name is required').max(50),
  code: z.string().trim().min(2, 'Code is required').max(12).transform((v) => v.toUpperCase()),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Start time is required'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'End time is required'),
  breakMinutes: z.coerce.number().int().min(0).max(180).optional(),
  graceMinutes: z.coerce.number().int().min(0).max(120).optional(),
  fullDayMinutes: z.coerce.number().int().min(240).max(720).optional(),
  halfDayMinutes: z.coerce.number().int().min(60).max(480).optional(),
  weeklyOffs: z.array(z.coerce.number().int().min(0).max(6)).optional(),
  isNight: z.boolean().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  isActive: z.boolean().optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const rows = await db.all(
      `SELECT s.*,
         (SELECT COUNT(*) FROM employees e WHERE e.default_shift_id = s.id AND e.status != 'terminated') AS default_count,
         (SELECT COUNT(*) FROM shift_assignments sa WHERE sa.shift_id = s.id AND (sa.effective_to IS NULL OR sa.effective_to >= ?)) AS assigned_count
       FROM shifts s ORDER BY s.start_time`,
      [localDate()]
    );
    res.json(rows.map(camelize));
  })
);

router.post(
  '/',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const data = validate(shiftSchema, req.body);
    if (await db.get('SELECT id FROM shifts WHERE code = ?', [data.code])) {
      throw new ApiError(409, 'A shift with this code already exists.', [{ field: 'code', message: 'Duplicate code' }]);
    }
    const isNight = data.isNight ?? data.endTime <= data.startTime;
    const info = await db.run(
      `INSERT INTO shifts (name, code, start_time, end_time, break_minutes, grace_minutes, full_day_minutes, half_day_minutes, weekly_offs, is_night, color, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.name,
        data.code,
        data.startTime,
        data.endTime,
        data.breakMinutes ?? 45,
        data.graceMinutes ?? 10,
        data.fullDayMinutes ?? 480,
        data.halfDayMinutes ?? 240,
        JSON.stringify(data.weeklyOffs ?? [0, 6]),
        isNight ? 1 : 0,
        data.color ?? '#4f46e5',
        nowIso(),
      ]
    );
    await writeAudit({ actor: req.user, action: 'shift_created', entity: 'shift', entityId: Number(info.lastInsertRowid), summary: `Created shift ${data.name}`, ip: ipOf(req) });
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  })
);

router.patch(
  '/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = validate(shiftSchema.partial(), req.body);
    const existing = await db.get('SELECT * FROM shifts WHERE id = ?', [id]);
    if (!existing) throw new ApiError(404, 'Shift not found.');
    if (data.code && (await db.get('SELECT id FROM shifts WHERE code = ? AND id != ?', [data.code, id]))) {
      throw new ApiError(409, 'A shift with this code already exists.', [{ field: 'code', message: 'Duplicate code' }]);
    }
    const map = {
      name: data.name,
      code: data.code,
      start_time: data.startTime,
      end_time: data.endTime,
      break_minutes: data.breakMinutes,
      grace_minutes: data.graceMinutes,
      full_day_minutes: data.fullDayMinutes,
      half_day_minutes: data.halfDayMinutes,
      weekly_offs: data.weeklyOffs ? JSON.stringify(data.weeklyOffs) : undefined,
      is_night: data.isNight === undefined ? undefined : data.isNight ? 1 : 0,
      color: data.color,
      is_active: data.isActive === undefined ? undefined : data.isActive ? 1 : 0,
    };
    const keys = Object.keys(map).filter((k) => map[k] !== undefined);
    if (keys.length) {
      await db.run(
        `UPDATE shifts SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
        [...keys.map((k) => map[k]), id]
      );
    }
    await writeAudit({ actor: req.user, action: 'shift_updated', entity: 'shift', entityId: id, summary: `Updated shift ${existing.name}`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const used = (await db.get('SELECT COUNT(*) AS c FROM employees WHERE default_shift_id = ?', [id])).c;
    const assigned = (await db.get('SELECT COUNT(*) AS c FROM shift_assignments WHERE shift_id = ?', [id])).c;
    if (used + assigned > 0) throw new ApiError(409, 'This shift is assigned to employees. Reassign them before deleting.');
    await db.run('DELETE FROM shifts WHERE id = ?', [id]);
    await writeAudit({ actor: req.user, action: 'shift_deleted', entity: 'shift', entityId: id, summary: 'Deleted shift', ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.get(
  '/schedule',
  asyncHandler(async (req, res) => {
    if (!isHR(req.user) && req.user.role !== ROLES.DEPARTMENT_MANAGER) throw new ApiError(403, 'Not allowed.');
    const from = (req.query.from || localDate()).toString();
    const to = (req.query.to || addDays(from, 6)).toString();
    if (from > to) throw new ApiError(422, 'Invalid date range.');
    if (dateRange(from, to).length > 62) throw new ApiError(422, 'Select a range of 62 days or fewer.');
    const params = [];
    let where = " WHERE e.status != 'terminated'";
    if (req.query.departmentId) {
      where += ' AND e.department_id = ?';
      params.push(Number(req.query.departmentId));
    }
    if (!isHR(req.user)) {
      const ids = await teamEmployeeIds(req.user);
      if (!ids.length) return res.json({ from, to, days: dateRange(from, to), rows: [] });
      where += ` AND e.id IN (${ids.map(() => '?').join(',')})`;
      params.push(...ids);
    }
    const employees = await db.all(
      `SELECT e.id, e.emp_code, e.first_name, e.last_name, e.avatar_color, e.department_id, d.name AS department_name
       FROM employees e LEFT JOIN departments d ON d.id = e.department_id ${where} ORDER BY e.first_name`,
      params
    );
    const days = dateRange(from, to);
    const holidays = new Set((await db.all('SELECT date FROM holidays WHERE date >= ? AND date <= ?', [from, to])).map((h) => h.date));
    const rows = [];
    for (const e of employees) {
      const empDays = [];
      for (const d of days) {
        const shift = await getShiftForDate(e.id, d);
        empDays.push({
          date: d,
          shiftId: shift?.id,
          shiftName: shift?.name,
          shiftCode: shift?.code,
          color: shift?.color,
          startTime: shift?.startTime,
          endTime: shift?.endTime,
          isWeekOff: shift ? isWeekOff(shift, d) : false,
          isHoliday: holidays.has(d),
        });
      }
      rows.push({
        employeeId: e.id,
        employeeName: `${e.first_name} ${e.last_name}`,
        empCode: e.emp_code,
        avatarColor: e.avatar_color,
        departmentName: e.department_name,
        days: empDays,
      });
    }
    res.json({ from, to, days, rows });
  })
);

router.get(
  '/my',
  asyncHandler(async (req, res) => {
    if (!req.user.employeeId) return res.json({ days: [] });
    const from = (req.query.from || localDate()).toString();
    const to = (req.query.to || addDays(from, 6)).toString();
    const holidays = new Set((await db.all('SELECT date FROM holidays WHERE date >= ? AND date <= ?', [from, to])).map((h) => h.date));
    const days = [];
    for (const d of dateRange(from, to)) {
      const shift = await getShiftForDate(req.user.employeeId, d);
      days.push({
        date: d,
        shiftId: shift?.id,
        shiftName: shift?.name,
        startTime: shift?.startTime,
        endTime: shift?.endTime,
        isWeekOff: shift ? isWeekOff(shift, d) : false,
        isHoliday: holidays.has(d),
      });
    }
    res.json({ from, to, days });
  })
);

router.get(
  '/assignments',
  asyncHandler(async (req, res) => {
    if (!isHR(req.user) && req.user.role !== ROLES.DEPARTMENT_MANAGER) throw new ApiError(403, 'Not allowed.');
    const params = [];
    let where = " WHERE e.status != 'terminated'";
    if (req.query.employeeId) {
      where += ' AND sa.employee_id = ?';
      params.push(Number(req.query.employeeId));
    }
    if (req.query.departmentId) {
      where += ' AND e.department_id = ?';
      params.push(Number(req.query.departmentId));
    }
    if (!isHR(req.user)) {
      const ids = await teamEmployeeIds(req.user);
      if (!ids.length) return res.json([]);
      where += ` AND e.id IN (${ids.map(() => '?').join(',')})`;
      params.push(...ids);
    }
    const rows = await db.all(
      `SELECT sa.*, s.name AS shift_name, s.start_time, s.end_time, s.color,
              e.first_name, e.last_name, e.emp_code, e.avatar_color
       FROM shift_assignments sa JOIN shifts s ON s.id = sa.shift_id
       JOIN employees e ON e.id = sa.employee_id ${where}
       ORDER BY sa.effective_from DESC LIMIT 200`,
      params
    );
    res.json(rows.map((r) => ({ ...camelize(r), employeeName: `${r.first_name} ${r.last_name}` })));
  })
);

const assignSchema = z.object({
  employeeIds: z.array(z.coerce.number().int().positive()).min(1, 'Select at least one employee'),
  shiftId: z.coerce.number().int().positive('Select a shift'),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a start date'),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  note: z.string().trim().max(200).optional().nullable(),
});

router.post(
  '/assign',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const data = validate(assignSchema, req.body);
    if (data.effectiveTo && data.effectiveTo < data.effectiveFrom) {
      throw new ApiError(422, 'The end date cannot be before the start date.', [{ field: 'effectiveTo', message: 'Invalid date' }]);
    }
    const shift = await db.get('SELECT * FROM shifts WHERE id = ?', [data.shiftId]);
    if (!shift) throw new ApiError(422, 'Select a valid shift.');
    const emps = await db.all(
      `SELECT id, first_name, last_name FROM employees WHERE id IN (${data.employeeIds.map(() => '?').join(',')})`,
      data.employeeIds
    );
    if (emps.length !== data.employeeIds.length) throw new ApiError(422, 'One or more employees could not be found.');
    const ts = nowIso();
    await db.transaction(async () => {
      for (const id of data.employeeIds) {
        await db.run(
          'INSERT INTO shift_assignments (employee_id, shift_id, effective_from, effective_to, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [id, data.shiftId, data.effectiveFrom, data.effectiveTo ?? null, data.note ?? null, req.user.id, ts]
        );
      }
      for (const e of emps) {
        const u = await db.get('SELECT id FROM users WHERE employee_id = ?', [e.id]);
        if (u) {
          await notify(u.id, {
            title: 'Shift updated',
            body: `You are now assigned to ${shift.name} (${shift.start_time}–${shift.end_time}) from ${data.effectiveFrom}.`,
            kind: 'attendance',
            link: '/shifts',
          });
        }
      }
    });
    await writeAudit({ actor: req.user, action: 'shift_assigned', entity: 'shift', entityId: data.shiftId, summary: `Assigned ${emps.length} employee(s) to ${shift.name} from ${data.effectiveFrom}`, ip: ipOf(req) });
    res.status(201).json({ ok: true, assigned: emps.length });
  })
);

router.delete(
  '/assignments/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await db.get('SELECT * FROM shift_assignments WHERE id = ?', [id]);
    if (!row) throw new ApiError(404, 'Assignment not found.');
    await db.run('DELETE FROM shift_assignments WHERE id = ?', [id]);
    await writeAudit({ actor: req.user, action: 'shift_assignment_removed', entity: 'shift_assignment', entityId: id, summary: 'Removed a shift assignment', ip: ipOf(req) });
    res.json({ ok: true });
  })
);

export default router;
