import { db } from '../db.js';
import { ApiError, parseToken, loadAuthUser, isHR, ROLES } from './util.js';

export const AUTH_COOKIE = 'karya_token';

export async function authMiddleware(req, res, next) {
  try {
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : null;
    const token = req.cookies?.[AUTH_COOKIE] || bearer;
    if (!token) return next();
    const payload = parseToken(token);
    if (!payload) return next();
    const user = await loadAuthUser(payload.uid);
    if (!user) return next();
    if ((payload.tv ?? 0) !== (user.tokenVersion ?? 0)) return next();
    req.user = user;
    req.authViaCookie = !bearer;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(new ApiError(401, 'Your session has expired. Please sign in again.'));
  next();
}

/** Lightweight CSRF guard: cookie-authenticated state changes must carry the client header. */
export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!req.authViaCookie) return next();
  if (req.get('x-karya-client') === '1') return next();
  const origin = req.get('origin');
  const host = req.get('host');
  if (origin && host && origin.includes(host)) return next();
  return next(new ApiError(403, 'Request blocked: missing client verification header.'));
}

export function permissionsFor(user) {
  const hr = isHR(user);
  const sa = user.role === ROLES.SUPER_ADMIN;
  const manager = user.role === ROLES.DEPARTMENT_MANAGER;
  return {
    viewAllEmployees: hr || manager,
    manageEmployees: hr,
    viewSensitiveEmployeeData: hr,
    approveLeaves: hr || manager,
    viewTeamAttendance: hr || manager,
    manageAttendance: hr,
    manageShifts: hr,
    manageHolidays: hr,
    manageAnnouncements: hr,
    manageLeaveTypes: hr,
    viewReports: hr || manager,
    viewAudit: sa,
    manageSettings: sa,
    manageUsers: sa,
    manageDepartments: hr,
    viewDirectory: true,
  };
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    employeeId: user.employeeId,
    name: user.name,
    firstName: user.firstName,
    lastName: user.lastName,
    empCode: user.empCode,
    departmentId: user.departmentId,
    avatarColor: user.avatarColor,
    permissions: permissionsFor(user),
  };
}

export const loginAttempts = new Map();

export function checkLoginThrottle(key) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry) return;
  if (entry.until && entry.until > now) {
    const mins = Math.ceil((entry.until - now) / 60000);
    throw new ApiError(429, `Too many failed attempts. Please try again in ${mins} minute${mins > 1 ? 's' : ''}.`);
  }
  if (entry.until && entry.until <= now) loginAttempts.delete(key);
}

export function recordLoginFailure(key) {
  const entry = loginAttempts.get(key) ?? { count: 0, until: 0 };
  entry.count += 1;
  if (entry.count >= 5) {
    entry.until = Date.now() + 15 * 60000;
    entry.count = 0;
  }
  loginAttempts.set(key, entry);
  return entry;
}

export function clearLoginFailures(key) {
  loginAttempts.delete(key);
}
