import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { db, DATA_DIR, camelize } from '../db.js';

export class ApiError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export function validate(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new ApiError(
      422,
      'Please check the highlighted fields.',
      result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }))
    );
  }
  return result.data;
}

export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  HR_MANAGER: 'hr_manager',
  DEPARTMENT_MANAGER: 'department_manager',
  EMPLOYEE: 'employee',
};

export const ROLE_LABELS = {
  super_admin: 'Super Administrator',
  hr_manager: 'HR Manager',
  department_manager: 'Department Manager',
  employee: 'Employee',
};

const secretFile = path.join(DATA_DIR, 'jwt.secret');
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  try {
    if (fs.existsSync(secretFile)) JWT_SECRET = fs.readFileSync(secretFile, 'utf8').trim();
    else {
      JWT_SECRET = crypto.randomBytes(48).toString('hex');
      fs.writeFileSync(secretFile, JWT_SECRET, { mode: 0o600 });
    }
  } catch {
    JWT_SECRET = 'karya-hrms-cloudflare-worker-secret-2026';
  }
}

export function setJwtSecret(secret) {
  if (secret) JWT_SECRET = secret;
}

export const signToken = (user) =>
  jwt.sign(
    { uid: user.id, role: user.role, tv: user.token_version ?? 0 },
    JWT_SECRET,
    { expiresIn: '7d', issuer: 'karya-hrms' }
  );

export function parseToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET, { issuer: 'karya-hrms' });
  } catch {
    return null;
  }
}

export async function loadAuthUser(userId) {
  const row = await db.get(
    `SELECT u.*, e.first_name, e.last_name, e.emp_code, e.department_id, e.manager_id, e.avatar_color, e.status AS employee_status
     FROM users u LEFT JOIN employees e ON e.id = u.employee_id WHERE u.id = ?`,
    [userId]
  );
  if (!row || !row.is_active) return null;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    employeeId: row.employee_id,
    name: row.first_name ? `${row.first_name} ${row.last_name}` : row.email.split('@')[0],
    firstName: row.first_name,
    lastName: row.last_name,
    empCode: row.emp_code,
    departmentId: row.department_id,
    managerId: row.manager_id,
    avatarColor: row.avatar_color,
    tokenVersion: row.token_version,
    isActive: !!row.is_active,
  };
}

export const isHR = (user) => user.role === ROLES.SUPER_ADMIN || user.role === ROLES.HR_MANAGER;
export const isSuperAdmin = (user) => user.role === ROLES.SUPER_ADMIN;

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Please sign in to continue.'));
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, 'You do not have permission to perform this action.'));
    }
    next();
  };
}

/** Employees directly reporting to the user, plus everyone in departments they head. */
export async function teamEmployeeIds(user) {
  if (!user.employeeId) return [];
  const ids = new Set();
  for (const r of await db.all(
    "SELECT id FROM employees WHERE manager_id = ? AND status != 'terminated'",
    [user.employeeId]
  )) {
    ids.add(r.id);
  }
  const headed = await db.all('SELECT id FROM departments WHERE head_employee_id = ?', [user.employeeId]);
  for (const dept of headed) {
    for (const r of await db.all(
      "SELECT id FROM employees WHERE department_id = ? AND status != 'terminated'",
      [dept.id]
    )) {
      ids.add(r.id);
    }
  }
  ids.delete(user.employeeId);
  return [...ids];
}

export async function canAccessEmployee(user, employeeId, { write = false } = {}) {
  if (isHR(user)) return true;
  if (user.employeeId === employeeId) return true;
  if (user.role === ROLES.DEPARTMENT_MANAGER) {
    if (!write && (await teamEmployeeIds(user)).includes(employeeId)) return true;
  }
  return false;
}

export async function assertEmployeeAccess(user, employeeId, opts) {
  if (!(await canAccessEmployee(user, employeeId, opts))) {
    throw new ApiError(403, 'You do not have access to this employee record.');
  }
}

export const ipOf = (req) =>
  (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();

export const paginate = (req, defaultSize = 20, maxSize = 100) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, parseInt(req.query.pageSize, 10) || defaultSize));
  return { page, pageSize, offset: (page - 1) * pageSize };
};

export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Password must include at least one letter and one number.';
  return null;
}

export const initials = (first = '', last = '') => `${(first[0] || '')}${(last[0] || '')}`.toUpperCase();

const AVATAR_COLORS = ['#4f46e5', '#0d9488', '#c2410c', '#7c3aed', '#0369a1', '#be123c', '#15803d', '#b45309'];
export const avatarColor = (seed = '') => {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 997;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};

export function parseJson(value, fallback) {
  if (value == null) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export { camelize };
