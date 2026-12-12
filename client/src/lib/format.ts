import { format, parseISO, isValid, differenceInMinutes, formatDistanceToNow } from 'date-fns';

const IST = 'Asia/Kolkata';

export const todayISO = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return parts;
};

export const monthOf = (iso: string) => iso.slice(0, 7);

export const currentMonth = () => todayISO().slice(0, 7);

export const addDaysISO = (iso: string, days: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export const monthEndISO = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m, 0);
  return `${month}-${String(d.getDate()).padStart(2, '0')}`;
};

export const monthStartISO = (month: string) => `${month}-01`;

export function formatDate(value?: string | null, pattern = 'dd MMM yyyy') {
  if (!value) return '—';
  const iso = value.length > 10 ? value.slice(0, 10) : value;
  const d = parseISO(iso);
  if (!isValid(d)) return '—';
  return format(d, pattern);
}

export function formatDateFromIso(value?: string | null, pattern = 'dd MMM yyyy') {
  if (!value) return '—';
  return format(new Date(value), pattern);
}

export function parseTimestamp(value?: string | null): Date | null {
  if (!value) return null;
  const normalized = value.includes('T') || value.endsWith('Z') ? value : `${value.replace(' ', 'T')}+05:30`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatTime(value?: string | null) {
  if (!value) return '—';
  const d = parseTimestamp(value);
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: IST,
  }).format(d);
}

export function formatTime24(value?: string | null) {
  if (!value) return '—';
  const d = parseTimestamp(value);
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: IST }).format(d);
}

export function formatDateTime(value?: string | null) {
  const d = parseTimestamp(value);
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: IST,
  }).format(d);
}

export function timeAgo(value?: string | null) {
  const d = parseTimestamp(value);
  if (!d) return '';
  return formatDistanceToNow(d, { addSuffix: true });
}

export function minutesBetween(a: string, b: string) {
  return Math.max(0, differenceInMinutes(new Date(b), new Date(a)));
}

export function formatMinutes(mins?: number | null, style: 'short' | 'clock' = 'short') {
  if (mins === null || mins === undefined) return '—';
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (style === 'clock') return `${h}:${String(rem).padStart(2, '0')}`;
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}

export function formatCurrency(value?: number | null) {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);
}

export function formatCompact(value?: number | null) {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

export function monthLabel(month: string) {
  const [y, m] = month.split('-').map(Number);
  return format(new Date(y, m - 1, 1), 'MMMM yyyy');
}

export function dayLabel(iso: string) {
  return format(parseISO(iso), 'EEE');
}

export function shortDay(iso: string) {
  return format(parseISO(iso), 'd');
}

export function initialsOf(first?: string, last?: string) {
  return `${(first ?? '').charAt(0)}${(last ?? '').charAt(0)}`.toUpperCase() || '?';
}

export function toTitle(value?: string | null) {
  if (!value) return '';
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Administrator',
  hr_manager: 'HR Manager',
  department_manager: 'Department Manager',
  employee: 'Employee',
};

export const ATTENDANCE_LABELS: Record<string, string> = {
  present: 'Present',
  absent: 'Absent',
  half_day: 'Half day',
  on_leave: 'On leave',
  week_off: 'Weekly off',
  holiday: 'Holiday',
  working: 'Working',
  not_marked: 'Not marked',
  wfh: 'Work from home',
  late: 'Late',
};

export type Tone = 'green' | 'amber' | 'red' | 'blue' | 'violet' | 'slate' | 'teal';

export function attendanceTone(status?: string | null): Tone {
  switch (status) {
    case 'present':
      return 'green';
    case 'late':
      return 'amber';
    case 'absent':
      return 'red';
    case 'half_day':
      return 'blue';
    case 'on_leave':
      return 'violet';
    case 'week_off':
      return 'slate';
    case 'holiday':
      return 'teal';
    case 'working':
      return 'blue';
    default:
      return 'slate';
  }
}

export const LEAVE_STATUS_TONES: Record<string, Tone> = {
  pending: 'amber',
  approved: 'green',
  rejected: 'red',
  cancelled: 'slate',
};

export const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  full_time: 'Full time',
  part_time: 'Part time',
  contract: 'Contract',
  intern: 'Intern',
};

export const WORK_MODE_LABELS: Record<string, string> = {
  office: 'In office',
  remote: 'Remote',
  hybrid: 'Hybrid',
};

export const STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  probation: 'Probation',
  notice_period: 'Notice period',
  terminated: 'Exited',
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function parseWeeklyOffs(value: unknown): number[] {
  if (Array.isArray(value)) return value as number[];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [0, 6];
    } catch {
      return [0, 6];
    }
  }
  return [0, 6];
}

export function percent(value?: number | null) {
  if (value === null || value === undefined) return '—';
  return `${value}%`;
}
