process.env.TZ = process.env.TZ || 'Asia/Kolkata';

import 'dotenv/config';
import mysql from 'mysql2/promise';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const MYSQL_CONFIG = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT) || 3306,
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD ?? '',
  database: process.env.MYSQL_DATABASE || 'karya_hrms',
};

const txStorage = new AsyncLocalStorage();

// Ensure target database exists before creating the pool
const bootstrapConn = await mysql.createConnection({
  host: MYSQL_CONFIG.host,
  port: MYSQL_CONFIG.port,
  user: MYSQL_CONFIG.user,
  password: MYSQL_CONFIG.password,
});
await bootstrapConn.query(
  `CREATE DATABASE IF NOT EXISTS \`${MYSQL_CONFIG.database.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
);
await bootstrapConn.end();

export const pool = mysql.createPool({
  host: MYSQL_CONFIG.host,
  port: MYSQL_CONFIG.port,
  user: MYSQL_CONFIG.user,
  password: MYSQL_CONFIG.password,
  database: MYSQL_CONFIG.database,
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true,
  dateStrings: true,
});

function executor() {
  return txStorage.getStore() || pool;
}

export const db = {
  async all(sql, params = []) {
    const [rows] = await executor().query(sql, params);
    return rows;
  },
  async get(sql, params = []) {
    const [rows] = await executor().query(sql, params);
    return rows[0];
  },
  async run(sql, params = []) {
    const [result] = await executor().query(sql, params);
    return {
      lastInsertRowid: result.insertId,
      changes: result.affectedRows,
    };
  },
  async exec(sql) {
    await executor().query(sql);
  },
  async transaction(fn) {
    if (txStorage.getStore()) {
      return await fn();
    }
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const res = await txStorage.run(conn, fn);
      await conn.commit();
      return res;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  },
  async close() {
    await pool.end();
  },
};

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS settings (
    \`key\` VARCHAR(100) PRIMARY KEY,
    value LONGTEXT NOT NULL,
    updated_at VARCHAR(40) NOT NULL DEFAULT ''
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS departments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    code VARCHAR(32) NOT NULL UNIQUE,
    description TEXT,
    head_employee_id INT,
    parent_id INT,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    CONSTRAINT fk_dept_head FOREIGN KEY (head_employee_id) REFERENCES employees(id) ON DELETE SET NULL,
    CONSTRAINT fk_dept_parent FOREIGN KEY (parent_id) REFERENCES departments(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS designations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(120) NOT NULL,
    level VARCHAR(40),
    department_id INT,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    CONSTRAINT fk_desig_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS shifts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    code VARCHAR(32) NOT NULL UNIQUE,
    start_time VARCHAR(16) NOT NULL,
    end_time VARCHAR(16) NOT NULL,
    break_minutes INT NOT NULL DEFAULT 45,
    grace_minutes INT NOT NULL DEFAULT 10,
    full_day_minutes INT NOT NULL DEFAULT 480,
    half_day_minutes INT NOT NULL DEFAULT 240,
    weekly_offs VARCHAR(64) NOT NULL DEFAULT '[0,6]',
    is_night TINYINT(1) NOT NULL DEFAULT 0,
    color VARCHAR(32) NOT NULL DEFAULT '#4f46e5',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at VARCHAR(40) NOT NULL DEFAULT ''
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS employees (
    id INT AUTO_INCREMENT PRIMARY KEY,
    emp_code VARCHAR(32) NOT NULL UNIQUE,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(191) NOT NULL UNIQUE,
    personal_email VARCHAR(191),
    phone VARCHAR(32),
    alt_phone VARCHAR(32),
    dob VARCHAR(20),
    gender VARCHAR(20),
    marital_status VARCHAR(32),
    blood_group VARCHAR(16),
    address_line1 VARCHAR(255),
    address_line2 VARCHAR(255),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(20),
    permanent_address TEXT,
    emergency_name VARCHAR(120),
    emergency_relation VARCHAR(64),
    emergency_phone VARCHAR(32),
    join_date VARCHAR(20) NOT NULL,
    confirmation_date VARCHAR(20),
    probation_end_date VARCHAR(20),
    exit_date VARCHAR(20),
    exit_reason TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    department_id INT,
    designation_id INT,
    manager_id INT,
    default_shift_id INT,
    weekly_off_override VARCHAR(64),
    employment_type VARCHAR(32) NOT NULL DEFAULT 'full_time',
    work_mode VARCHAR(32) NOT NULL DEFAULT 'office',
    work_location VARCHAR(100) DEFAULT 'Bengaluru',
    ctc BIGINT,
    bank_name VARCHAR(120),
    bank_account VARCHAR(64),
    ifsc VARCHAR(32),
    pan VARCHAR(32),
    aadhaar VARCHAR(32),
    uan VARCHAR(32),
    pf_number VARCHAR(64),
    esi_number VARCHAR(64),
    notice_period_days INT DEFAULT 30,
    bio TEXT,
    avatar_color VARCHAR(32),
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    updated_at VARCHAR(40) NOT NULL DEFAULT '',
    CONSTRAINT fk_emp_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
    CONSTRAINT fk_emp_desig FOREIGN KEY (designation_id) REFERENCES designations(id) ON DELETE SET NULL,
    CONSTRAINT fk_emp_mgr FOREIGN KEY (manager_id) REFERENCES employees(id) ON DELETE SET NULL,
    CONSTRAINT fk_emp_shift FOREIGN KEY (default_shift_id) REFERENCES shifts(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(191) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'employee',
    employee_id INT,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    must_change_password TINYINT(1) NOT NULL DEFAULT 0,
    last_login_at VARCHAR(40),
    token_version INT NOT NULL DEFAULT 0,
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until VARCHAR(40),
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    CONSTRAINT fk_user_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS shift_assignments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    shift_id INT NOT NULL,
    effective_from VARCHAR(20) NOT NULL,
    effective_to VARCHAR(20),
    note TEXT,
    created_by INT,
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    INDEX idx_shift_assign_emp (employee_id, effective_from),
    CONSTRAINT fk_sa_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
    CONSTRAINT fk_sa_shift FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE CASCADE,
    CONSTRAINT fk_sa_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS holidays (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    date VARCHAR(20) NOT NULL,
    type VARCHAR(32) NOT NULL DEFAULT 'public',
    description TEXT,
    location VARCHAR(120),
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    UNIQUE KEY uq_holiday_date_name (date, name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS leave_types (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    code VARCHAR(32) NOT NULL UNIQUE,
    description TEXT,
    color VARCHAR(32) NOT NULL DEFAULT '#6366f1',
    annual_quota DOUBLE NOT NULL DEFAULT 0,
    is_paid TINYINT(1) NOT NULL DEFAULT 1,
    applies_to_gender VARCHAR(20),
    min_notice_days INT NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS leave_balances (
    id INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    leave_type_id INT NOT NULL,
    year INT NOT NULL,
    allocated DOUBLE NOT NULL DEFAULT 0,
    used DOUBLE NOT NULL DEFAULT 0,
    pending DOUBLE NOT NULL DEFAULT 0,
    UNIQUE KEY uq_lb_emp_type_year (employee_id, leave_type_id, year),
    CONSTRAINT fk_lb_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
    CONSTRAINT fk_lb_type FOREIGN KEY (leave_type_id) REFERENCES leave_types(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS leave_requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    leave_type_id INT NOT NULL,
    from_date VARCHAR(20) NOT NULL,
    to_date VARCHAR(20) NOT NULL,
    days DOUBLE NOT NULL,
    is_half_day TINYINT(1) NOT NULL DEFAULT 0,
    half_day_session VARCHAR(32),
    reason TEXT NOT NULL,
    contact_number VARCHAR(32),
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    current_step INT NOT NULL DEFAULT 1,
    total_steps INT NOT NULL DEFAULT 1,
    applied_at VARCHAR(40) NOT NULL DEFAULT '',
    decided_at VARCHAR(40),
    decided_by INT,
    decision_note TEXT,
    attachment_doc_id INT,
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    INDEX idx_leave_req_emp (employee_id, from_date),
    CONSTRAINT fk_lr_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
    CONSTRAINT fk_lr_type FOREIGN KEY (leave_type_id) REFERENCES leave_types(id) ON DELETE RESTRICT,
    CONSTRAINT fk_lr_decider FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS leave_request_steps (
    id INT AUTO_INCREMENT PRIMARY KEY,
    leave_request_id INT NOT NULL,
    step INT NOT NULL,
    approver_id INT,
    approver_role VARCHAR(64),
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    comment TEXT,
    acted_at VARCHAR(40),
    CONSTRAINT fk_lrs_req FOREIGN KEY (leave_request_id) REFERENCES leave_requests(id) ON DELETE CASCADE,
    CONSTRAINT fk_lrs_approver FOREIGN KEY (approver_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS attendance (
    id INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    date VARCHAR(20) NOT NULL,
    status VARCHAR(32) NOT NULL,
    clock_in VARCHAR(40),
    clock_out VARCHAR(40),
    shift_id INT,
    worked_minutes INT NOT NULL DEFAULT 0,
    overtime_minutes INT NOT NULL DEFAULT 0,
    late_minutes INT NOT NULL DEFAULT 0,
    early_minutes INT NOT NULL DEFAULT 0,
    break_minutes INT NOT NULL DEFAULT 0,
    source VARCHAR(32) NOT NULL DEFAULT 'web',
    note TEXT,
    is_manual TINYINT(1) NOT NULL DEFAULT 0,
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    updated_at VARCHAR(40) NOT NULL DEFAULT '',
    UNIQUE KEY uq_att_emp_date (employee_id, date),
    INDEX idx_attendance_date (date),
    INDEX idx_attendance_emp (employee_id, date),
    CONSTRAINT fk_att_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
    CONSTRAINT fk_att_shift FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS attendance_corrections (
    id INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    date VARCHAR(20) NOT NULL,
    requested_in VARCHAR(16),
    requested_out VARCHAR(16),
    reason TEXT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    reviewed_by INT,
    reviewed_at VARCHAR(40),
    review_note TEXT,
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    INDEX idx_corrections_emp (employee_id, status),
    CONSTRAINT fk_ac_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
    CONSTRAINT fk_ac_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS announcements (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    category VARCHAR(32) NOT NULL DEFAULT 'general',
    audience VARCHAR(32) NOT NULL DEFAULT 'all',
    department_id INT,
    priority VARCHAR(32) NOT NULL DEFAULT 'normal',
    is_pinned TINYINT(1) NOT NULL DEFAULT 0,
    author_id INT,
    published_at VARCHAR(40) NOT NULL DEFAULT '',
    expires_at VARCHAR(20),
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    CONSTRAINT fk_ann_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
    CONSTRAINT fk_ann_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS announcement_reads (
    announcement_id INT NOT NULL,
    user_id INT NOT NULL,
    read_at VARCHAR(40) NOT NULL DEFAULT '',
    PRIMARY KEY (announcement_id, user_id),
    CONSTRAINT fk_ar_ann FOREIGN KEY (announcement_id) REFERENCES announcements(id) ON DELETE CASCADE,
    CONSTRAINT fk_ar_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    body TEXT,
    kind VARCHAR(32) NOT NULL DEFAULT 'system',
    link VARCHAR(255),
    read_at VARCHAR(40),
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    INDEX idx_notifications_user (user_id, read_at),
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    actor_id INT,
    actor_name VARCHAR(150),
    action VARCHAR(64) NOT NULL,
    entity VARCHAR(64) NOT NULL,
    entity_id INT,
    summary TEXT,
    meta LONGTEXT,
    ip VARCHAR(64),
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    INDEX idx_audit_created (created_at),
    CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS onboarding_tasks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT 'documentation',
    due_date VARCHAR(20),
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    completed_at VARCHAR(40),
    sort_order INT NOT NULL DEFAULT 0,
    CONSTRAINT fk_ot_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS documents (
    id INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    name VARCHAR(200) NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT 'other',
    file_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(255) NOT NULL,
    mime VARCHAR(120),
    size INT NOT NULL DEFAULT 0,
    uploaded_by INT,
    created_at VARCHAR(40) NOT NULL DEFAULT '',
    CONSTRAINT fk_doc_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
    CONSTRAINT fk_doc_uploader FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

async function initSchema() {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const stmt of SCHEMA_STATEMENTS) {
      await conn.query(stmt);
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

await initSchema();

export const nowIso = () => new Date().toISOString();

export function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function localTimeHm(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

export function diffDays(a, b) {
  return Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 86400000);
}

export function weekday(dateStr) {
  return new Date(`${dateStr}T00:00:00`).getDay();
}

export function dateRange(from, to) {
  const out = [];
  let cur = from;
  let guard = 0;
  while (cur <= to && guard < 1000) {
    out.push(cur);
    cur = addDays(cur, 1);
    guard++;
  }
  return out;
}

const camel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
export function camelize(row) {
  if (!row) return row;
  if (Array.isArray(row)) return row.map(camelize);
  const out = {};
  for (const k of Object.keys(row)) out[camel(k)] = row[k];
  return out;
}

export const DEFAULT_SETTINGS = {
  company: {
    name: 'Vertexa Technologies',
    legalName: 'Vertexa Technologies Private Limited',
    tagline: 'Engineering the next decade of payments infrastructure',
    email: 'people@vertexa.in',
    phone: '+91 80 4718 2200',
    website: 'https://vertexa.in',
    addressLine1: 'Tower B, Prestige Tech Park, Kadubeesanahalli',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560103',
    country: 'India',
    gstin: '29AABCV3412K1Z6',
    cin: 'U72900KA2016PTC091882',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    logoMark: 'VX',
  },
  attendance: {
    autoAbsent: true,
    allowSelfCorrection: true,
    correctionWindowDays: 7,
    overtimeEnabled: true,
    overtimeAfterMinutes: 30,
    lateGraceOverride: null,
    halfDayFraction: 0.5,
    requireApprovalForCorrection: true,
  },
  leave: {
    approvalLevels: 2,
    allowHalfDay: true,
    maxBackdatedDays: 3,
    allowNegativeBalance: false,
    maxConsecutiveDays: 20,
  },
  general: {
    weekStartsOn: 1,
    fiscalYearStartMonth: 4,
    dateFormat: 'DD MMM YYYY',
    probationMonths: 6,
    annualLeaveRefreshMonth: 1,
  },
};

export async function getSettings(key) {
  const row = await db.get('SELECT value FROM settings WHERE `key` = ?', [key]);
  if (row) return JSON.parse(row.value);
  return DEFAULT_SETTINGS[key];
}

export async function getAllSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const row of await db.all('SELECT `key`, value FROM settings')) {
    out[row.key] = JSON.parse(row.value);
  }
  return out;
}

export async function saveSettings(key, value) {
  await db.run(
    `INSERT INTO settings (\`key\`, value, updated_at) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)`,
    [key, JSON.stringify(value), nowIso()]
  );
}

export async function writeAudit({ actor, action, entity, entityId, summary, meta, ip }) {
  await db.run(
    `INSERT INTO audit_logs (actor_id, actor_name, action, entity, entity_id, summary, meta, ip, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      actor?.id ?? null,
      actor?.name ?? 'System',
      action,
      entity,
      entityId ?? null,
      summary ?? null,
      meta ? JSON.stringify(meta) : null,
      ip ?? null,
      nowIso(),
    ]
  );
}

export async function notify(userId, { title, body, kind = 'system', link = null }) {
  if (!userId) return;
  await db.run(
    'INSERT INTO notifications (user_id, title, body, kind, link, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, title, body ?? null, kind, link, nowIso()]
  );
}

export async function notifyRole(role, payload) {
  const rows = await db.all('SELECT id FROM users WHERE role = ? AND is_active = 1', [role]);
  for (const r of rows) await notify(r.id, payload);
}
