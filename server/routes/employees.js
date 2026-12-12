import express from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { z } from 'zod';
import { db, camelize, writeAudit, notify, UPLOAD_DIR, localDate, addDays, nowIso } from '../db.js';
import {
  ApiError,
  asyncHandler,
  validate,
  paginate,
  requireRole,
  ROLES,
  isHR,
  teamEmployeeIds,
  assertEmployeeAccess,
  avatarColor,
  ipOf,
  passwordProblem,
} from '../lib/util.js';
import { ensureBalances, leaveSummary } from '../lib/domain.js';

const router = express.Router();

const EMP_SELECT = `
  SELECT e.*, d.name AS department_name, des.title AS designation_title,
         m.first_name AS manager_first, m.last_name AS manager_last, m.emp_code AS manager_code,
         s.name AS shift_name, u.role AS user_role, u.is_active AS user_active
  FROM employees e
  LEFT JOIN departments d ON d.id = e.department_id
  LEFT JOIN designations des ON des.id = e.designation_id
  LEFT JOIN employees m ON m.id = e.manager_id
  LEFT JOIN shifts s ON s.id = e.default_shift_id
  LEFT JOIN users u ON u.employee_id = e.id`;

const fullName = (r) => `${r.first_name} ${r.last_name}`.trim();

function shape(row, { sensitive = false } = {}) {
  if (!row) return null;
  const out = camelize(row);
  out.fullName = fullName(row);
  out.initials = `${row.first_name?.[0] ?? ''}${row.last_name?.[0] ?? ''}`.toUpperCase();
  out.managerName = row.manager_first ? `${row.manager_first} ${row.manager_last}` : null;
  delete out.managerFirst;
  delete out.managerLast;
  if (!sensitive) {
    for (const key of ['ctc', 'bankName', 'bankAccount', 'ifsc', 'pan', 'aadhaar', 'uan', 'pfNumber', 'esiNumber', 'emergencyPhone', 'emergencyName', 'emergencyRelation', 'personalEmail', 'addressLine1', 'addressLine2', 'permanentAddress', 'dob']) {
      delete out[key];
    }
  }
  return out;
}

router.get(
  '/options',
  asyncHandler(async (req, res) => {
    let rows;
    if (isHR(req.user)) {
      rows = await db.all("SELECT id, emp_code, first_name, last_name, department_id FROM employees WHERE status != 'terminated' ORDER BY first_name");
    } else if (req.user.role === ROLES.DEPARTMENT_MANAGER) {
      const ids = [req.user.employeeId, ...(await teamEmployeeIds(req.user))].filter(Boolean);
      if (!ids.length) return res.json([]);
      rows = await db.all(
        `SELECT id, emp_code, first_name, last_name, department_id FROM employees WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY first_name`,
        ids
      );
    } else {
      rows = await db.all('SELECT id, emp_code, first_name, last_name, department_id FROM employees WHERE id = ?', [req.user.employeeId]);
    }
    res.json(rows.map((r) => ({ ...camelize(r), fullName: fullName(r) })));
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = paginate(req, 12, 100);
    const where = [];
    const params = [];
    const search = (req.query.search || '').toString().trim();
    if (search) {
      where.push("(e.first_name LIKE ? OR e.last_name LIKE ? OR e.emp_code LIKE ? OR e.email LIKE ? OR e.phone LIKE ? OR CONCAT(e.first_name, ' ', e.last_name) LIKE ?)");
      const q = `%${search}%`;
      params.push(q, q, q, q, q, q);
    }
    if (req.query.departmentId) {
      where.push('e.department_id = ?');
      params.push(Number(req.query.departmentId));
    }
    if (req.query.status && req.query.status !== 'all') {
      where.push('e.status = ?');
      params.push(req.query.status);
    }
    if (req.query.role && req.query.role !== 'all') {
      where.push('u.role = ?');
      params.push(req.query.role);
    }
    if (req.query.employmentType) {
      where.push('e.employment_type = ?');
      params.push(req.query.employmentType);
    }
    if (req.query.managerId === 'me' && req.user.employeeId) {
      where.push('e.manager_id = ?');
      params.push(req.user.employeeId);
    }
    if (req.query.scope === 'team' && req.user.role === ROLES.DEPARTMENT_MANAGER) {
      const ids = [req.user.employeeId, ...(await teamEmployeeIds(req.user))].filter(Boolean);
      where.push(`e.id IN (${ids.map(() => '?').join(',') || 'NULL'})`);
      params.push(...ids);
    }
    const sortMap = { name: 'e.first_name', joinDate: 'e.join_date', empCode: 'e.emp_code', department: 'd.name' };
    const sort = sortMap[req.query.sort] ?? 'e.first_name';
    const dir = req.query.dir === 'desc' ? 'DESC' : 'ASC';
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (await db.get(`SELECT COUNT(*) AS c FROM employees e LEFT JOIN users u ON u.employee_id = e.id ${whereSql}`, params)).c;
    const rows = await db.all(
      `${EMP_SELECT} ${whereSql} ORDER BY ${sort} ${dir}, e.id ASC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    res.json({
      data: rows.map((r) => shape(r, { sensitive: isHR(req.user) || r.id === req.user.employeeId })),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await db.get(`${EMP_SELECT} WHERE e.id = ?`, [id]);
    if (!row) throw new ApiError(404, 'Employee not found.');
    const isSelf = req.user.employeeId === id;
    const fullAccess = isHR(req.user) || isSelf || (req.user.role === ROLES.DEPARTMENT_MANAGER && (await teamEmployeeIds(req.user)).includes(id));
    const sensitive = isHR(req.user) || isSelf;
    const employee = shape(row, { sensitive });
    if (!fullAccess) {
      return res.json({
        employee,
        documents: [],
        onboardingTasks: [],
        directReports: [],
        shiftHistory: [],
        recentAttendance: [],
        recentLeave: [],
        leaveBalances: [],
        attendanceSummary: null,
        canEdit: false,
        isSelf: false,
        limited: true,
      });
    }
    const docs = (
      await db.all('SELECT id, name, category, file_name, mime, size, created_at FROM documents WHERE employee_id = ? ORDER BY created_at DESC', [id])
    ).map(camelize);
    const tasks = (await db.all('SELECT * FROM onboarding_tasks WHERE employee_id = ? ORDER BY sort_order, id', [id])).map(camelize);
    const reports = (
      await db.all(`${EMP_SELECT} WHERE e.manager_id = ? AND e.status != 'terminated' ORDER BY e.first_name`, [id])
    ).map((r) => shape(r));
    const shiftHistory = (
      await db.all(
        `SELECT sa.*, s.name AS shift_name, s.start_time, s.end_time FROM shift_assignments sa
         JOIN shifts s ON s.id = sa.shift_id WHERE sa.employee_id = ? ORDER BY sa.effective_from DESC LIMIT 10`,
        [id]
      )
    ).map(camelize);
    const recentAttendance = (
      await db.all('SELECT * FROM attendance WHERE employee_id = ? ORDER BY date DESC LIMIT 14', [id])
    ).map(camelize);
    const recentLeave = (
      await db.all(
        `SELECT lr.id, lr.from_date, lr.to_date, lr.days, lr.status, lr.is_half_day, lt.name AS leave_type, lt.color
         FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.employee_id = ? ORDER BY lr.from_date DESC LIMIT 8`,
        [id]
      )
    ).map(camelize);
    const leave = await leaveSummary(id, new Date().getFullYear());
    const year = new Date().getFullYear();
    const monthStart = `${year}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`;
    const attendanceSummary = await db.get(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END), 0) AS present,
        COALESCE(SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END), 0) AS absent,
        COALESCE(SUM(CASE WHEN status = 'on_leave' THEN 1 ELSE 0 END), 0) AS on_leave,
        COALESCE(SUM(CASE WHEN status = 'half_day' THEN 1 ELSE 0 END), 0) AS half_day,
        COALESCE(SUM(CASE WHEN late_minutes > 0 THEN 1 ELSE 0 END), 0) AS late,
        COALESCE(SUM(worked_minutes), 0) AS worked_minutes,
        COALESCE(SUM(overtime_minutes), 0) AS overtime_minutes
       FROM attendance WHERE employee_id = ? AND date >= ?`,
      [id, monthStart]
    );
    const privateRecords = isHR(req.user) || isSelf;
    res.json({
      employee,
      documents: privateRecords ? docs : [],
      onboardingTasks: privateRecords ? tasks : [],
      directReports: reports,
      shiftHistory,
      recentAttendance,
      recentLeave,
      leaveBalances: leave,
      attendanceSummary: camelize(attendanceSummary),
      canEdit: isHR(req.user),
      isSelf: req.user.employeeId === id,
    });
  })
);

const baseEmployeeSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  lastName: z.string().trim().min(1, 'Last name is required').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid work email'),
  personalEmail: z.string().trim().toLowerCase().email('Enter a valid personal email').optional().or(z.literal('')).nullable(),
  phone: z.string().trim().regex(/^[0-9+\-\s()]{7,16}$/, 'Enter a valid phone number').optional().or(z.literal('')).nullable(),
  altPhone: z.string().trim().optional().nullable(),
  dob: z.string().optional().nullable(),
  gender: z.enum(['male', 'female', 'other', '']).optional().nullable(),
  maritalStatus: z.enum(['single', 'married', 'divorced', 'widowed', '']).optional().nullable(),
  bloodGroup: z.string().optional().nullable(),
  addressLine1: z.string().trim().optional().nullable(),
  addressLine2: z.string().trim().optional().nullable(),
  city: z.string().trim().optional().nullable(),
  state: z.string().trim().optional().nullable(),
  pincode: z.string().trim().regex(/^[0-9]{0,6}$/, 'PIN code must be 6 digits').optional().or(z.literal('')).nullable(),
  permanentAddress: z.string().trim().optional().nullable(),
  emergencyName: z.string().trim().optional().nullable(),
  emergencyRelation: z.string().trim().optional().nullable(),
  emergencyPhone: z.string().trim().optional().nullable(),
  joinDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Join date is required'),
  confirmationDate: z.string().optional().nullable(),
  probationEndDate: z.string().optional().nullable(),
  status: z.enum(['active', 'probation', 'notice_period', 'terminated']).optional(),
  departmentId: z.coerce.number().int().positive('Select a department'),
  designationId: z.coerce.number().int().positive().optional().nullable(),
  managerId: z.coerce.number().int().positive().optional().nullable(),
  defaultShiftId: z.coerce.number().int().positive().optional().nullable(),
  employmentType: z.enum(['full_time', 'part_time', 'contract', 'intern']).optional(),
  workMode: z.enum(['office', 'remote', 'hybrid']).optional(),
  workLocation: z.string().trim().optional().nullable(),
  ctc: z.coerce.number().int().min(0).optional().nullable(),
  bankName: z.string().trim().optional().nullable(),
  bankAccount: z.string().trim().optional().nullable(),
  ifsc: z.string().trim().optional().nullable(),
  pan: z.string().trim().regex(/^[A-Z]{0,5}[0-9]{0,4}[A-Z]{0,1}$/i, 'Enter a valid PAN').optional().or(z.literal('')).nullable(),
  aadhaar: z.string().trim().optional().nullable(),
  uan: z.string().trim().optional().nullable(),
  pfNumber: z.string().trim().optional().nullable(),
  esiNumber: z.string().trim().optional().nullable(),
  noticePeriodDays: z.coerce.number().int().min(0).max(180).optional(),
  bio: z.string().trim().max(600).optional().nullable(),
  role: z.enum(['super_admin', 'hr_manager', 'department_manager', 'employee']).optional(),
  password: z.string().optional(),
  sendWelcomeEmail: z.boolean().optional(),
});

const nullify = (v) => (v === '' || v === undefined ? null : v);

const EMP_FIELDS = [
  'first_name', 'last_name', 'email', 'personal_email', 'phone', 'alt_phone', 'dob', 'gender', 'marital_status',
  'blood_group', 'address_line1', 'address_line2', 'city', 'state', 'pincode', 'permanent_address', 'emergency_name',
  'emergency_relation', 'emergency_phone', 'join_date', 'confirmation_date', 'probation_end_date', 'status',
  'department_id', 'designation_id', 'manager_id', 'default_shift_id', 'employment_type', 'work_mode',
  'work_location', 'ctc', 'bank_name', 'bank_account', 'ifsc', 'pan', 'aadhaar', 'uan', 'pf_number', 'esi_number',
  'notice_period_days', 'bio',
];

const camelToSnake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const bodyToColumns = (data) => {
  const out = {};
  for (const [key, value] of Object.entries(data)) {
    const field = camelToSnake(key);
    if (EMP_FIELDS.includes(field)) out[field] = nullify(value);
  }
  return out;
};

async function nextEmpCode() {
  const rows = await db.all("SELECT emp_code FROM employees WHERE emp_code LIKE 'VX-%'");
  let max = 0;
  for (const r of rows) {
    const n = parseInt(r.emp_code.split('-')[1], 10);
    if (!Number.isNaN(n) && n > max) max = n;
  }
  return `VX-${String(max + 1).padStart(4, '0')}`;
}

const ONBOARDING_TASKS = [
  ['Offer letter signed and filed', 'documentation'],
  ['ID & address proof collected', 'documentation'],
  ['Educational certificates verified', 'documentation'],
  ['Bank account & PF details submitted', 'payroll'],
  ['Laptop and access card issued', 'it'],
  ['Email and tool accounts provisioned', 'it'],
  ['HR orientation completed', 'onboarding'],
  ['Reporting manager 1:1 scheduled', 'onboarding'],
  ['Company policies acknowledged', 'compliance'],
];

router.post(
  '/',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const data = validate(baseEmployeeSchema, req.body);
    if (data.role === ROLES.SUPER_ADMIN && req.user.role !== ROLES.SUPER_ADMIN) {
      throw new ApiError(403, 'Only a Super Administrator can create another Super Administrator.');
    }
    if (await db.get('SELECT id FROM employees WHERE LOWER(email) = ?', [data.email])) {
      throw new ApiError(409, 'An employee with this work email already exists.', [{ field: 'email', message: 'Email already in use' }]);
    }
    if (!(await db.get('SELECT id FROM departments WHERE id = ?', [data.departmentId]))) {
      throw new ApiError(422, 'Select a valid department.', [{ field: 'departmentId', message: 'Invalid department' }]);
    }
    const password = data.password || 'Welcome@2026';
    const problem = passwordProblem(password);
    if (problem) throw new ApiError(422, problem, [{ field: 'password', message: problem }]);
    const cols = bodyToColumns(data);
    cols.emp_code = await nextEmpCode();
    cols.avatar_color = avatarColor(data.email);
    const ts = nowIso();
    cols.created_at = ts;
    cols.updated_at = ts;
    if (!cols.status) cols.status = data.joinDate > localDate() ? 'probation' : 'active';
    if (!cols.probation_end_date) cols.probation_end_date = addDays(data.joinDate, 180);
    const keys = Object.keys(cols);
    const hash = await bcrypt.hash(password, 10);
    const empId = await db.transaction(async () => {
      const info = await db.run(
        `INSERT INTO employees (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
        keys.map((k) => cols[k])
      );
      const id = Number(info.lastInsertRowid);
      await db.run(
        'INSERT INTO users (email, password_hash, role, employee_id, is_active, must_change_password, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
        [data.email, hash, data.role ?? 'employee', id, data.password ? 0 : 1, ts]
      );
      await ensureBalances(id, new Date().getFullYear());
      for (let i = 0; i < ONBOARDING_TASKS.length; i++) {
        const [title, cat] = ONBOARDING_TASKS[i];
        await db.run(
          'INSERT INTO onboarding_tasks (employee_id, title, category, due_date, sort_order) VALUES (?, ?, ?, ?, ?)',
          [id, title, cat, addDays(data.joinDate, 3 + i * 2), i]
        );
      }
      if (data.managerId) {
        const mgrUser = await db.get('SELECT id FROM users WHERE employee_id = ?', [data.managerId]);
        if (mgrUser) await notify(mgrUser.id, { title: 'New team member joining', body: `${data.firstName} ${data.lastName} joins your team on ${data.joinDate}.`, kind: 'employee', link: `/employees/${id}` });
      }
      const newUser = await db.get('SELECT id FROM users WHERE employee_id = ?', [id]);
      await notify(newUser.id, { title: 'Welcome to Vertexa', body: 'Your employee profile is ready. Please complete your onboarding tasks and change your temporary password.', kind: 'system', link: '/profile' });
      return id;
    });
    await writeAudit({
      actor: req.user,
      action: 'employee_created',
      entity: 'employee',
      entityId: empId,
      summary: `Onboarded ${data.firstName} ${data.lastName} (${cols.emp_code}) as ${data.role ?? 'employee'}`,
      ip: ipOf(req),
    });
    const row = await db.get(`${EMP_SELECT} WHERE e.id = ?`, [empId]);
    res.status(201).json({ employee: shape(row, { sensitive: true }), temporaryPassword: data.password ? null : password });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await assertEmployeeAccess(req.user, id, { write: true });
    const existing = await db.get('SELECT * FROM employees WHERE id = ?', [id]);
    if (!existing) throw new ApiError(404, 'Employee not found.');
    const selfOnlyFields = ['phone', 'altPhone', 'personalEmail', 'addressLine1', 'addressLine2', 'city', 'state', 'pincode', 'emergencyName', 'emergencyRelation', 'emergencyPhone', 'bloodGroup', 'maritalStatus', 'bio'];
    const schema = baseEmployeeSchema.partial();
    let data = validate(schema, req.body);
    const self = req.user.employeeId === id;
    if (!isHR(req.user) && self) {
      const allowed = {};
      for (const [k, v] of Object.entries(data)) if (selfOnlyFields.includes(k)) allowed[k] = v;
      data = allowed;
      if (!Object.keys(data).length) throw new ApiError(403, 'You can only update your contact and personal details.');
    }
    if (data.email && data.email !== existing.email) {
      if (await db.get('SELECT id FROM employees WHERE LOWER(email) = ? AND id != ?', [data.email, id])) {
        throw new ApiError(409, 'Another employee already uses this email.', [{ field: 'email', message: 'Email already in use' }]);
      }
    }
    if (data.managerId === id) throw new ApiError(422, 'An employee cannot be their own manager.', [{ field: 'managerId', message: 'Invalid manager' }]);
    const cols = bodyToColumns(data);
    if (!Object.keys(cols).length) return res.json({ employee: shape(await db.get(`${EMP_SELECT} WHERE e.id = ?`, [id]), { sensitive: isHR(req.user) || self }) });
    await db.transaction(async () => {
      await db.run(
        `UPDATE employees SET ${Object.keys(cols).map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
        [...Object.values(cols), nowIso(), id]
      );
      if (data.email && data.email !== existing.email) {
        await db.run('UPDATE users SET email = ? WHERE employee_id = ?', [data.email, id]);
      }
      if (data.role) {
        if (req.user.role !== ROLES.SUPER_ADMIN) throw new ApiError(403, 'Only a Super Administrator can change roles.');
        await db.run('UPDATE users SET role = ? WHERE employee_id = ?', [data.role, id]);
      }
    });
    await writeAudit({
      actor: req.user,
      action: 'employee_updated',
      entity: 'employee',
      entityId: id,
      summary: `${self ? 'Updated own profile' : `Updated profile for ${existing.first_name} ${existing.last_name}`}`,
      meta: { fields: Object.keys(cols) },
      ip: ipOf(req),
    });
    res.json({ employee: shape(await db.get(`${EMP_SELECT} WHERE e.id = ?`, [id]), { sensitive: isHR(req.user) || self }) });
  })
);

router.post(
  '/:id/exit',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      exitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Exit date is required'),
      exitReason: z.string().trim().min(3, 'Add a short reason'),
      status: z.enum(['terminated', 'notice_period']).optional(),
    });
    const data = validate(schema, req.body);
    const emp = await db.get('SELECT * FROM employees WHERE id = ?', [id]);
    if (!emp) throw new ApiError(404, 'Employee not found.');
    if (emp.id === req.user.employeeId) throw new ApiError(422, 'You cannot offboard your own record.');
    await db.transaction(async () => {
      const ts = nowIso();
      await db.run('UPDATE employees SET status = ?, exit_date = ?, exit_reason = ?, updated_at = ? WHERE id = ?', [
        data.status ?? 'terminated',
        data.exitDate,
        data.exitReason,
        ts,
        id,
      ]);
      if ((data.status ?? 'terminated') === 'terminated') {
        await db.run('UPDATE users SET is_active = 0, token_version = token_version + 1 WHERE employee_id = ?', [id]);
        await db.run(
          "UPDATE leave_requests SET status = 'cancelled', decision_note = 'Employee exited', decided_at = ? WHERE employee_id = ? AND status = 'pending'",
          [ts, id]
        );
      }
    });
    await writeAudit({ actor: req.user, action: 'employee_offboarded', entity: 'employee', entityId: id, summary: `${emp.first_name} ${emp.last_name} marked ${data.status ?? 'terminated'} effective ${data.exitDate}`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.post(
  '/:id/reset-password',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({ newPassword: z.string().min(1) });
    const { newPassword } = validate(schema, req.body);
    const problem = passwordProblem(newPassword);
    if (problem) throw new ApiError(422, problem, [{ field: 'newPassword', message: problem }]);
    const user = await db.get('SELECT * FROM users WHERE employee_id = ?', [id]);
    if (!user) throw new ApiError(404, 'This employee does not have a login account.');
    await db.run(
      'UPDATE users SET password_hash = ?, must_change_password = 1, token_version = token_version + 1, failed_attempts = 0, locked_until = NULL WHERE id = ?',
      [await bcrypt.hash(newPassword, 10), user.id]
    );
    await notify(user.id, { title: 'Password reset', body: 'Your password was reset by HR. Please sign in with the temporary password and change it.', kind: 'security', link: '/profile' });
    await writeAudit({ actor: req.user, action: 'password_reset', entity: 'user', entityId: user.id, summary: `Reset password for employee #${id}`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.post(
  '/:id/onboarding-tasks',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      title: z.string().trim().min(3, 'Task title is required'),
      category: z.string().trim().optional(),
      dueDate: z.string().optional().nullable(),
    });
    const data = validate(schema, req.body);
    const count = (await db.get('SELECT COUNT(*) AS c FROM onboarding_tasks WHERE employee_id = ?', [id])).c;
    await db.run(
      'INSERT INTO onboarding_tasks (employee_id, title, category, due_date, sort_order) VALUES (?, ?, ?, ?, ?)',
      [id, data.title, data.category ?? 'general', data.dueDate ?? null, count]
    );
    res.status(201).json({ ok: true });
  })
);

router.patch(
  '/:id/onboarding-tasks/:taskId',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await assertEmployeeAccess(req.user, id, { write: true });
    const task = await db.get('SELECT * FROM onboarding_tasks WHERE id = ? AND employee_id = ?', [Number(req.params.taskId), id]);
    if (!task) throw new ApiError(404, 'Task not found.');
    const { status } = validate(z.object({ status: z.enum(['pending', 'completed']) }), req.body);
    await db.run('UPDATE onboarding_tasks SET status = ?, completed_at = ? WHERE id = ?', [
      status,
      status === 'completed' ? new Date().toISOString() : null,
      task.id,
    ]);
    res.json({ ok: true });
  })
);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
});
const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'].includes(file.mimetype);
    cb(ok ? null : new ApiError(422, 'Only PDF, image, Word or text files can be uploaded.'), ok);
  },
});

router.post(
  '/:id/documents',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await assertEmployeeAccess(req.user, id, { write: true });
    if (!req.file) throw new ApiError(422, 'Choose a file to upload.');
    const name = (req.body.name || req.file.originalname).slice(0, 120);
    const category = req.body.category || 'other';
    const info = await db.run(
      'INSERT INTO documents (employee_id, name, category, file_name, stored_name, mime, size, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, name, category, req.file.originalname, req.file.filename, req.file.mimetype, req.file.size, req.user.id, nowIso()]
    );
    await writeAudit({ actor: req.user, action: 'document_uploaded', entity: 'employee', entityId: id, summary: `Uploaded document "${name}"`, ip: ipOf(req) });
    const row = await db.get('SELECT id, name, category, file_name, mime, size, created_at FROM documents WHERE id = ?', [Number(info.lastInsertRowid)]);
    res.status(201).json({ document: camelize(row) });
  })
);

router.get(
  '/:id/documents/:docId/download',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await assertEmployeeAccess(req.user, id);
    const doc = await db.get('SELECT * FROM documents WHERE id = ? AND employee_id = ?', [Number(req.params.docId), id]);
    if (!doc) throw new ApiError(404, 'Document not found.');
    const filePath = path.join(UPLOAD_DIR, doc.stored_name);
    if (!fs.existsSync(filePath)) throw new ApiError(404, 'The stored file is no longer available.');
    res.download(filePath, doc.file_name);
  })
);

router.delete(
  '/:id/documents/:docId',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await assertEmployeeAccess(req.user, id, { write: true });
    const doc = await db.get('SELECT * FROM documents WHERE id = ? AND employee_id = ?', [Number(req.params.docId), id]);
    if (!doc) throw new ApiError(404, 'Document not found.');
    await db.run('DELETE FROM documents WHERE id = ?', [doc.id]);
    fs.rm(path.join(UPLOAD_DIR, doc.stored_name), { force: true }, () => {});
    await writeAudit({ actor: req.user, action: 'document_deleted', entity: 'employee', entityId: id, summary: `Deleted document "${doc.name}"`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

export default router;
