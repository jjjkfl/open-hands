import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db, writeAudit, localDate, nowIso } from '../db.js';
import { ApiError, asyncHandler, validate, ipOf, passwordProblem, signToken } from '../lib/util.js';
import {
  AUTH_COOKIE,
  authMiddleware,
  requireAuth,
  publicUser,
  checkLoginThrottle,
  recordLoginFailure,
  clearLoginFailures,
} from '../lib/auth.js';

const router = express.Router();

const cookieOptions = (req) => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: req.secure || req.get('x-forwarded-proto') === 'https',
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: '/',
});

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = validate(loginSchema, req.body);
    const key = `${ipOf(req)}|${email.toLowerCase()}`;
    checkLoginThrottle(key);
    const user = await db.get(
      `SELECT u.*, e.first_name, e.last_name, e.status AS employee_status FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id WHERE LOWER(u.email) = ?`,
      [email.toLowerCase()]
    );
    const genericError = new ApiError(401, 'Incorrect email or password.');
    if (!user) {
      recordLoginFailure(key);
      throw genericError;
    }
    if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
      throw new ApiError(423, 'This account is temporarily locked. Please try again later.');
    }
    if (!user.is_active) throw new ApiError(403, 'This account has been deactivated. Contact your HR administrator.');
    if (user.employee_status === 'terminated') throw new ApiError(403, 'This account is no longer active.');
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      recordLoginFailure(key);
      const failures = (await db.get('SELECT failed_attempts FROM users WHERE id = ?', [user.id])).failed_attempts + 1;
      if (failures >= 10) {
        const lockedUntil = new Date(Date.now() + 15 * 60000).toISOString();
        await db.run('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?', [
          failures,
          lockedUntil,
          user.id,
        ]);
        await writeAudit({ actor: { id: user.id, name: email }, action: 'account_locked', entity: 'user', entityId: user.id, summary: 'Account locked after repeated failed logins', ip: ipOf(req) });
        throw new ApiError(423, 'Too many failed attempts. This account is locked for 15 minutes.');
      }
      await db.run('UPDATE users SET failed_attempts = ? WHERE id = ?', [failures, user.id]);
      throw genericError;
    }
    await db.run(
      'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?',
      [nowIso(), user.id]
    );
    clearLoginFailures(key);
    const token = signToken(user);
    res.cookie(AUTH_COOKIE, token, cookieOptions(req));
    const full = await db.get(
      `SELECT u.id, u.email, u.role, u.employee_id, e.first_name, e.last_name, e.emp_code, e.avatar_color, e.department_id
       FROM users u LEFT JOIN employees e ON e.id = u.employee_id WHERE u.id = ?`,
      [user.id]
    );
    const name = full.first_name ? `${full.first_name} ${full.last_name}` : user.email;
    await writeAudit({ actor: { id: user.id, name }, action: 'login', entity: 'user', entityId: user.id, summary: 'Signed in', ip: ipOf(req) });
    res.json({
      user: publicUser({
        id: full.id,
        email: full.email,
        role: full.role,
        employeeId: full.employee_id,
        name,
        firstName: full.first_name,
        lastName: full.last_name,
        empCode: full.emp_code,
        departmentId: full.department_id,
        avatarColor: full.avatar_color,
      }),
    });
  })
);

router.post('/logout', (req, res) => {
  res.clearCookie(AUTH_COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get(
  '/me',
  authMiddleware,
  requireAuth,
  asyncHandler(async (req, res) => {
    const unread = (await db.get(
      'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL',
      [req.user.id]
    )).c;
    const employee = req.user.employeeId
      ? await db.get(
          `SELECT e.*, d.name AS department_name, des.title AS designation, s.name AS shift_name,
                  s.start_time, s.end_time, s.weekly_offs
           FROM employees e LEFT JOIN departments d ON d.id = e.department_id
           LEFT JOIN designations des ON des.id = e.designation_id
           LEFT JOIN shifts s ON s.id = e.default_shift_id WHERE e.id = ?`,
          [req.user.employeeId]
        )
      : null;
    const today = localDate();
    const attendance = req.user.employeeId
      ? await db.get('SELECT * FROM attendance WHERE employee_id = ? AND date = ?', [req.user.employeeId, today])
      : null;
    res.json({
      user: publicUser(req.user),
      employee: employee
        ? {
            id: employee.id,
            empCode: employee.emp_code,
            firstName: employee.first_name,
            lastName: employee.last_name,
            departmentName: employee.department_name,
            designation: employee.designation,
            joinDate: employee.join_date,
            status: employee.status,
            phone: employee.phone,
            workMode: employee.work_mode,
            shiftName: employee.shift_name,
            shiftStart: employee.start_time,
            shiftEnd: employee.end_time,
            weeklyOffs: employee.weekly_offs,
          }
        : null,
      todayAttendance: attendance
        ? {
            status: attendance.status,
            clockIn: attendance.clock_in,
            clockOut: attendance.clock_out,
            workedMinutes: attendance.worked_minutes,
            lateMinutes: attendance.late_minutes,
          }
        : null,
      unreadNotifications: unread,
    });
  })
);

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(1, 'New password is required'),
    confirmPassword: z.string().min(1, 'Please confirm the new password'),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

router.post(
  '/change-password',
  authMiddleware,
  requireAuth,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = validate(changePasswordSchema, req.body);
    const problem = passwordProblem(newPassword);
    if (problem) throw new ApiError(422, problem, [{ field: 'newPassword', message: problem }]);
    const row = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    const ok = await bcrypt.compare(currentPassword, row.password_hash);
    if (!ok) throw new ApiError(400, 'Your current password is incorrect.', [{ field: 'currentPassword', message: 'Incorrect password' }]);
    if (currentPassword === newPassword) throw new ApiError(422, 'The new password must be different from the current one.');
    const hash = await bcrypt.hash(newPassword, 10);
    await db.run(
      'UPDATE users SET password_hash = ?, token_version = token_version + 1, must_change_password = 0 WHERE id = ?',
      [hash, req.user.id]
    );
    const updated = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    res.cookie(AUTH_COOKIE, signToken(updated), cookieOptions(req));
    await writeAudit({ actor: req.user, action: 'password_changed', entity: 'user', entityId: req.user.id, summary: 'Changed own password', ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.get(
  '/demo-accounts',
  asyncHandler(async (req, res) => {
    const rows = await db.all(
      `SELECT u.email, u.role, e.first_name, e.last_name, d.name AS department
       FROM users u JOIN employees e ON e.id = u.employee_id LEFT JOIN departments d ON d.id = e.department_id
       WHERE u.is_active = 1 AND u.email IN ('ananya.rao@vertexa.in','rohit.menon@vertexa.in','priya.nair@vertexa.in','arjun.sharma@vertexa.in')`
    );
    const order = { super_admin: 0, hr_manager: 1, department_manager: 2, employee: 3 };
    rows.sort((a, b) => order[a.role] - order[b.role]);
    res.json({
      demoPassword: 'Karya@2026',
      accounts: rows.map((r) => ({
        email: r.email,
        role: r.role,
        name: `${r.first_name} ${r.last_name}`,
        department: r.department,
      })),
    });
  })
);

export default router;
