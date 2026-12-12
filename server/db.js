process.env.TZ = process.env.TZ || 'Asia/Kolkata';

import fs from 'node:fs';
import path from 'node:path';

let dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'server', 'data');
export const DATA_DIR = dataDir;
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
} catch {
  // Read-only / virtual filesystem (e.g. Cloudflare Workers)
}

let activeAdapter = null;

export function setDbAdapter(adapter) {
  activeAdapter = adapter;
}

function getAdapter() {
  if (!activeAdapter) {
    throw new Error('Database adapter not initialized. Import db-mysql.js or call setDbAdapter() first.');
  }
  return activeAdapter;
}

export const db = {
  all(sql, params = []) {
    return getAdapter().all(sql, params);
  },
  get(sql, params = []) {
    return getAdapter().get(sql, params);
  },
  run(sql, params = []) {
    return getAdapter().run(sql, params);
  },
  exec(sql) {
    return getAdapter().exec(sql);
  },
  transaction(fn) {
    return getAdapter().transaction(fn);
  },
  close() {
    return getAdapter().close ? getAdapter().close() : Promise.resolve();
  },
};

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
