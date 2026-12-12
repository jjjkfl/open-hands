process.env.TZ = process.env.TZ || 'Asia/Kolkata';

import './db-mysql.js';
import bcrypt from 'bcryptjs';
import { db, localDate, addDays, saveSettings, DEFAULT_SETTINGS, nowIso } from './db.js';
import { buildApprovalSteps, recalcBalances, ensureBalances, leaveDays } from './lib/domain.js';

const DEMO_PASSWORD = 'Karya@2026';
const HASH = bcrypt.hashSync(DEMO_PASSWORD, 10);

let seedState = 987654321;
const rnd = () => {
  seedState = (seedState * 1664525 + 1013904223) % 4294967296;
  return seedState / 4294967296;
};
const randInt = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;
const pad = (n) => String(n).padStart(2, '0');

const today = localDate();
const now = new Date();
const nowMinutes = now.getHours() * 60 + now.getMinutes();

function isoAt(dateStr, minutes) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setMinutes(minutes);
  return d.toISOString();
}
const hhmm = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
const minutesOf = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

async function wipe() {
  const tables = [
    'announcement_reads', 'notifications', 'audit_logs', 'onboarding_tasks', 'documents',
    'attendance_corrections', 'attendance', 'leave_request_steps', 'leave_requests', 'leave_balances',
    'shift_assignments', 'users', 'employees', 'designations', 'departments', 'shifts', 'holidays',
    'leave_types', 'announcements', 'settings',
  ];
  await db.exec('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of tables) await db.run(`TRUNCATE TABLE ${t}`);
  await db.exec('SET FOREIGN_KEY_CHECKS = 1');
}

const firstNames = [
  'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan',
  'Shaurya', 'Atharva', 'Rudra', 'Kabir', 'Anirudh', 'Dhruv', 'Kunal', 'Manish', 'Naveen', 'Pranav',
  'Rahul', 'Sanjay', 'Tarun', 'Uday', 'Varun', 'Yash', 'Ananya', 'Diya', 'Aadhya', 'Saanvi',
  'Anika', 'Ira', 'Kavya', 'Meera', 'Nisha', 'Pooja', 'Riya', 'Sneha', 'Tara', 'Trisha',
  'Aishwarya', 'Divya', 'Gauri', 'Ishita', 'Janani', 'Lakshmi', 'Madhuri', 'Neha', 'Payal', 'Radhika',
  'Shruti', 'Swati', 'Vaishnavi', 'Vidya', 'Zoya', 'Farhan', 'Imran', 'Rehan', 'Sameer', 'Zain',
];
const lastNames = [
  'Sharma', 'Verma', 'Gupta', 'Agarwal', 'Bansal', 'Mehta', 'Shah', 'Patel', 'Desai', 'Joshi',
  'Iyer', 'Rao', 'Nair', 'Menon', 'Pillai', 'Reddy', 'Naidu', 'Chowdhury', 'Banerjee', 'Mukherjee',
  'Das', 'Ghosh', 'Sen', 'Bose', 'Kulkarni', 'Deshmukh', 'Patil', 'Jadhav', 'Shetty', 'Hegde',
  'Kamath', 'Prabhu', 'Subramanian', 'Krishnan', 'Raman', 'Vaidyanathan', 'Khan', 'Ahmed', 'Shaikh', 'Sethi',
];

const deptSpec = [
  { name: 'Engineering', code: 'ENG', count: 40, desc: 'Platform, payments and product engineering', color: '#4f46e5' },
  { name: 'Product', code: 'PRD', count: 10, desc: 'Product strategy, discovery and delivery', color: '#0d9488' },
  { name: 'Design', code: 'DSN', count: 8, desc: 'Product design, brand and user research', color: '#c2410c' },
  { name: 'Data & Analytics', code: 'DAT', count: 10, desc: 'Data platform, analytics and ML', color: '#7c3aed' },
  { name: 'Quality Assurance', code: 'QA', count: 8, desc: 'Automation and release quality', color: '#0369a1' },
  { name: 'People & Culture', code: 'HR', count: 6, desc: 'Talent, culture and employee experience', color: '#be123c' },
  { name: 'Finance', code: 'FIN', count: 6, desc: 'Accounting, compliance and FP&A', color: '#15803d' },
  { name: 'Sales', code: 'SLS', count: 16, desc: 'New business and partnerships', color: '#b45309' },
  { name: 'Customer Success', code: 'CS', count: 9, desc: 'Onboarding and customer outcomes', color: '#0891b2' },
  { name: 'IT & Security', code: 'ITS', count: 7, desc: 'Workplace IT and information security', color: '#334155' },
  { name: 'Executive Office', code: 'EXE', count: 2, desc: 'Company leadership', color: '#1e293b' },
];

const designationSpec = {
  ENG: [['Software Engineer', 'L3'], ['Senior Software Engineer', 'L4'], ['Staff Engineer', 'L5'], ['Engineering Manager', 'M2']],
  PRD: [['Product Analyst', 'L3'], ['Product Manager', 'L4'], ['Senior Product Manager', 'L5']],
  DSN: [['Product Designer', 'L3'], ['Senior Product Designer', 'L4'], ['Design Lead', 'M2']],
  DAT: [['Data Analyst', 'L3'], ['Data Engineer', 'L4'], ['Data Scientist', 'L4'], ['Data Science Manager', 'M2']],
  QA: [['QA Engineer', 'L3'], ['Senior QA Engineer', 'L4'], ['QA Manager', 'M2']],
  HR: [['HR Executive', 'L3'], ['Talent Acquisition Specialist', 'L4'], ['HR Business Partner', 'L4'], ['HR Manager', 'M2']],
  FIN: [['Accounts Executive', 'L3'], ['Financial Analyst', 'L4'], ['Finance Controller', 'M2']],
  SLS: [['Sales Development Rep', 'L2'], ['Account Executive', 'L4'], ['Sales Director', 'M3']],
  CS: [['Customer Success Associate', 'L3'], ['Customer Success Manager', 'L4'], ['CS Manager', 'M2']],
  ITS: [['IT Support Engineer', 'L3'], ['Security Engineer', 'L4'], ['IT Manager', 'M2']],
  EXE: [['Chief Executive Officer', 'E1'], ['Executive Assistant', 'L3']],
};

const ctcByLevel = { L2: 600000, L3: 1200000, L4: 2200000, L5: 3400000, M2: 4200000, M3: 5600000, E1: 9000000 };

const cities = [
  { city: 'Bengaluru', state: 'Karnataka', pin: '560103', area: 'Kadubeesanahalli' },
  { city: 'Bengaluru', state: 'Karnataka', pin: '560076', area: 'HSR Layout' },
  { city: 'Bengaluru', state: 'Karnataka', pin: '560037', area: 'Marathahalli' },
  { city: 'Bengaluru', state: 'Karnataka', pin: '560100', area: 'Electronic City' },
  { city: 'Hyderabad', state: 'Telangana', pin: '500081', area: 'Madhapur' },
  { city: 'Pune', state: 'Maharashtra', pin: '411045', area: 'Baner' },
  { city: 'Mumbai', state: 'Maharashtra', pin: '400070', area: 'Powai' },
  { city: 'Chennai', state: 'Tamil Nadu', pin: '600096', area: 'Perungudi' },
];

const BANKS = ['HDFC Bank', 'ICICI Bank', 'Axis Bank', 'State Bank of India', 'Kotak Mahindra Bank', 'Yes Bank'];

const demoPeople = [
  { first: 'Ananya', last: 'Rao', dept: 'HR', title: 'Head of People Operations', level: 'M3', role: 'super_admin', join: '2019-04-01', gender: 'female', manager: null, workMode: 'hybrid', city: 'Bengaluru', ctc: 6200000, dob: '1987-02-14', shift: 'GEN' },
  { first: 'Aditya', last: 'Verma', dept: 'EXE', title: 'Chief Executive Officer', level: 'E1', role: 'employee', join: '2016-01-11', gender: 'male', manager: null, workMode: 'office', city: 'Bengaluru', ctc: 9000000, dob: '1980-09-23', shift: 'GEN' },
  { first: 'Rohit', last: 'Menon', dept: 'HR', title: 'HR Manager', level: 'M2', role: 'hr_manager', join: '2020-07-06', gender: 'male', manager: 'Ananya Rao', workMode: 'hybrid', city: 'Bengaluru', ctc: 2800000, dob: '1988-11-02', shift: 'GEN' },
  { first: 'Priya', last: 'Nair', dept: 'ENG', title: 'Engineering Manager', level: 'M2', role: 'department_manager', join: '2019-09-16', gender: 'female', manager: 'Aditya Verma', workMode: 'hybrid', city: 'Bengaluru', ctc: 4600000, dob: '1986-06-19', shift: 'GEN' },
  { first: 'Arjun', last: 'Sharma', dept: 'ENG', title: 'Senior Software Engineer', level: 'L4', role: 'employee', join: '2021-02-15', gender: 'male', manager: 'Priya Nair', workMode: 'hybrid', city: 'Bengaluru', ctc: 2400000, dob: '1993-03-08', shift: 'GEN' },
];

const deptManagers = {
  ENG: 'Priya Nair',
  PRD: 'Nikhil Bansal',
  DSN: 'Meera Krishnan',
  DAT: 'Siddharth Rao',
  QA: 'Deepa Shetty',
  HR: 'Rohit Menon',
  FIN: 'Ramesh Gupta',
  SLS: 'Vikram Malhotra',
  CS: 'Sneha Kulkarni',
  ITS: 'Karthik Subramanian',
  EXE: 'Aditya Verma',
};
const managerMeta = {
  'Nikhil Bansal': { title: 'Senior Product Manager', level: 'L5', join: '2020-03-02', gender: 'male', ctc: 3800000, dob: '1989-01-17' },
  'Meera Krishnan': { title: 'Design Lead', level: 'M2', join: '2020-08-24', gender: 'female', ctc: 3200000, dob: '1990-05-30' },
  'Siddharth Rao': { title: 'Data Science Manager', level: 'M2', join: '2021-01-18', gender: 'male', ctc: 4000000, dob: '1988-12-05' },
  'Deepa Shetty': { title: 'QA Manager', level: 'M2', join: '2020-11-09', gender: 'female', ctc: 3000000, dob: '1991-07-22' },
  'Ramesh Gupta': { title: 'Finance Controller', level: 'M2', join: '2019-06-03', gender: 'male', ctc: 3400000, dob: '1984-10-11' },
  'Vikram Malhotra': { title: 'Sales Director', level: 'M3', join: '2019-02-25', gender: 'male', ctc: 5200000, dob: '1985-04-19' },
  'Sneha Kulkarni': { title: 'CS Manager', level: 'M2', join: '2020-05-11', gender: 'female', ctc: 3000000, dob: '1990-09-14' },
  'Karthik Subramanian': { title: 'IT Manager', level: 'M2', join: '2021-04-05', gender: 'male', ctc: 3100000, dob: '1989-08-27' },
};

function makeEmpCode(i) {
  return `VX-${String(i).padStart(4, '0')}`;
}

async function run() {
  const force = process.argv.includes('--force') || process.env.RESEED === '1';
  const existing = (await db.get('SELECT COUNT(*) AS c FROM employees')).c;
  if (existing > 0 && !force) {
    console.log(`Database already has ${existing} employees. Use --force to reseed.`);
    await db.close();
    return;
  }
  if (force) await wipe();

  console.log('Seeding Karya HRMS (MySQL)…');
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) await saveSettings(key, value);

  // Departments
  const deptIds = {};
  for (const d of deptSpec) {
    const info = await db.run('INSERT INTO departments (name, code, description, created_at) VALUES (?, ?, ?, ?)', [d.name, d.code, d.desc, nowIso()]);
    deptIds[d.code] = Number(info.lastInsertRowid);
  }

  // Designations
  const desIds = {};
  for (const [code, list] of Object.entries(designationSpec)) {
    desIds[code] = {};
    for (const [title, level] of list) {
      const info = await db.run('INSERT INTO designations (title, level, department_id) VALUES (?, ?, ?)', [title, level, deptIds[code]]);
      desIds[code][title] = Number(info.lastInsertRowid);
    }
  }

  // Shifts
  const shiftRows = [
    { name: 'General Shift', code: 'GEN', start: '09:00', end: '18:00', break: 45, grace: 10, offs: [0, 6], color: '#4f46e5' },
    { name: 'Morning Shift', code: 'MOR', start: '07:00', end: '16:00', break: 45, grace: 10, offs: [0], color: '#0d9488' },
    { name: 'Evening Shift', code: 'EVE', start: '14:00', end: '23:00', break: 45, grace: 10, offs: [0], color: '#c2410c' },
    { name: 'Night Shift', code: 'NGT', start: '22:00', end: '07:00', break: 60, grace: 15, offs: [0, 6], color: '#334155', night: 1 },
  ];
  const shiftIds = {};
  for (const s of shiftRows) {
    const info = await db.run(
      `INSERT INTO shifts (name, code, start_time, end_time, break_minutes, grace_minutes, full_day_minutes, half_day_minutes, weekly_offs, is_night, color, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 480, 240, ?, ?, ?, ?)`,
      [s.name, s.code, s.start, s.end, s.break, s.grace, JSON.stringify(s.offs), s.night ?? 0, s.color, nowIso()]
    );
    shiftIds[s.code] = Number(info.lastInsertRowid);
  }
  const shiftList = shiftRows.map((s, i) => ({ ...s, id: shiftIds[s.code] }));

  // Employees
  const employees = [];
  const usedEmails = new Set();
  let codeSeq = 0;
  const allDeptCodes = deptSpec.map((d) => d.code);
  const usedNames = new Set();

  const makeEmail = (first, last) => {
    let base = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '');
    let email = `${base}@vertexa.in`;
    let n = 1;
    while (usedEmails.has(email)) {
      email = `${base}${n}@vertexa.in`;
      n++;
    }
    usedEmails.add(email);
    return email;
  };

  const addEmployee = (spec) => {
    codeSeq++;
    const email = makeEmail(spec.first, spec.last);
    const cityInfo = cities.find((c) => c.city === spec.city) ?? pick(cities);
    const joinDate = spec.join;
    const emp = {
      id: null,
      code: makeEmpCode(codeSeq),
      first: spec.first,
      last: spec.last,
      email,
      dept: spec.dept,
      title: spec.title,
      level: spec.level,
      role: spec.role,
      joinDate,
      gender: spec.gender,
      manager: spec.manager,
      workMode: spec.workMode ?? pick(['office', 'office', 'hybrid', 'hybrid', 'remote']),
      city: cityInfo.city,
      state: cityInfo.state,
      pin: cityInfo.pin,
      area: cityInfo.area,
      ctc: spec.ctc,
      dob: spec.dob ?? `${randInt(1984, 2001)}-${pad(randInt(1, 12))}-${pad(randInt(1, 28))}`,
      shift: spec.shift ?? pick(['GEN', 'GEN', 'GEN', 'GEN', 'GEN', 'GEN', 'GEN', 'MOR', 'EVE', 'NGT']),
      employmentType: spec.employmentType ?? (chance(0.06) ? 'contract' : chance(0.03) ? 'intern' : 'full_time'),
      status: spec.status ?? (joinDate > addDays(today, -180) ? 'probation' : chance(0.05) ? 'notice_period' : 'active'),
      exitDate: spec.exitDate ?? null,
      exitReason: spec.exitReason ?? null,
      phone: `+91 ${randInt(70, 99)}${randInt(10000000, 99999999)}`,
    };
    employees.push(emp);
  };

  for (const p of demoPeople) addEmployee(p);
  for (const [code, name] of Object.entries(deptManagers)) {
    if (employees.some((e) => `${e.first} ${e.last}` === name)) continue;
    const [first, last] = name.split(' ');
    const meta = managerMeta[name];
    addEmployee({
      first,
      last,
      dept: code,
      title: meta.title,
      level: meta.level,
      role: 'department_manager',
      join: meta.join,
      gender: meta.gender,
      manager: code === 'EXE' ? null : 'Aditya Verma',
      ctc: meta.ctc,
      dob: meta.dob,
      city: 'Bengaluru',
      workMode: 'hybrid',
      shift: 'GEN',
    });
  }

  const existingCounts = {};
  for (const e of employees) existingCounts[e.dept] = (existingCounts[e.dept] ?? 0) + 1;
  const isManagerName = new Set(Object.values(deptManagers));

  for (const d of deptSpec) {
    const need = Math.max(0, d.count - (existingCounts[d.code] ?? 0));
    for (let i = 0; i < need; i++) {
      let first;
      let last;
      let full;
      do {
        first = pick(firstNames);
        last = pick(lastNames);
        full = `${first} ${last}`;
      } while (usedNames.has(full) || isManagerName.has(full));
      usedNames.add(full);
      const options = designationSpec[d.code].filter(([t]) => !t.includes('Manager') && !t.includes('Director') && !t.includes('Lead') && !t.includes('Controller') && !t.includes('CEO'));
      const [title, level] = pick(options.length ? options : designationSpec[d.code]);
      const yearsAgo = randInt(0, 6);
      const joinDate =
        yearsAgo === 0
          ? addDays(today, -randInt(10, 300))
          : `${new Date().getFullYear() - yearsAgo}-${pad(randInt(1, 12))}-${pad(randInt(1, 28))}`;
      const managerName = d.code === 'EXE' ? null : deptManagers[d.code];
      addEmployee({
        first,
        last,
        dept: d.code,
        title,
        level,
        role: 'employee',
        join: joinDate,
        gender: chance(0.42) ? 'female' : 'male',
        manager: managerName,
        ctc: Math.round((ctcByLevel[level] ?? 1200000) * (0.9 + rnd() * 0.25)),
        city: pick(['Bengaluru', 'Bengaluru', 'Bengaluru', 'Hyderabad', 'Pune', 'Mumbai', 'Chennai']),
        shift: d.code === 'CS' ? pick(['GEN', 'EVE', 'GEN']) : d.code === 'ITS' ? pick(['GEN', 'GEN', 'NGT']) : pick(['GEN', 'GEN', 'GEN', 'GEN', 'GEN', 'MOR']),
        workMode: d.code === 'SLS' ? pick(['office', 'remote', 'hybrid']) : undefined,
        employmentType: chance(0.05) ? 'contract' : chance(0.02) ? 'intern' : 'full_time',
      });
    }
  }

  // A few exited employees
  const exitCandidates = employees.filter((e) => !demoPeople.some((d) => `${d.first} ${d.last}` === `${e.first} ${e.last}`) && e.role === 'employee');
  for (let i = 0; i < 5; i++) {
    const e = exitCandidates[randInt(0, exitCandidates.length - 1)];
    e.status = 'terminated';
    e.exitDate = addDays(today, -randInt(20, 300));
    e.exitReason = pick(['Resignation – better opportunity', 'Resignation – relocation', 'Performance exit', 'Contract ended']);
  }

  const empSql = `INSERT INTO employees (emp_code, first_name, last_name, email, personal_email, phone, dob, gender, marital_status,
      blood_group, address_line1, city, state, pincode, permanent_address, emergency_name, emergency_relation, emergency_phone,
      join_date, probation_end_date, exit_date, exit_reason, status, department_id, designation_id, manager_id, default_shift_id,
      employment_type, work_mode, work_location, ctc, bank_name, bank_account, ifsc, pan, aadhaar, uan, pf_number, notice_period_days,
      avatar_color, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  const colors = ['#4f46e5', '#0d9488', '#c2410c', '#7c3aed', '#0369a1', '#be123c', '#15803d', '#b45309'];
  const empIdByName = new Map();
  const ts = nowIso();
  await db.transaction(async () => {
    for (const e of employees) {
      const designationId = desIds[e.dept]?.[e.title] ?? Object.values(desIds[e.dept] ?? {})[0] ?? null;
      const bank = pick(BANKS);
      const info = await db.run(empSql, [
        e.code,
        e.first,
        e.last,
        e.email,
        `${e.first.toLowerCase()}.${e.last.toLowerCase()}${randInt(10, 99)}@gmail.com`,
        e.phone,
        e.dob,
        e.gender,
        chance(0.55) ? 'married' : 'single',
        pick(['O+', 'A+', 'B+', 'AB+', 'O-', 'A-']),
        `${randInt(1, 120)}, ${randInt(1, 20)}th Main, ${e.area}`,
        e.city,
        e.state,
        e.pin,
        `${randInt(1, 120)}, ${randInt(1, 20)}th Main, ${e.area}, ${e.city}, ${e.state} ${e.pin}`,
        `${pick(firstNames)} ${e.last}`,
        pick(['Spouse', 'Parent', 'Sibling', 'Friend']),
        `+91 ${randInt(70, 99)}${randInt(10000000, 99999999)}`,
        e.joinDate,
        addDays(e.joinDate, 180),
        e.exitDate,
        e.exitReason,
        e.status,
        deptIds[e.dept],
        designationId,
        null,
        shiftIds[e.shift],
        e.employmentType,
        e.workMode,
        e.city,
        e.ctc,
        bank,
        String(randInt(10000000000, 99999999999)),
        `${pick(['HDFC', 'ICIC', 'UTIB', 'SBIN', 'KKBK'])}0${randInt(100000, 999999)}`,
        `A${String.fromCharCode(65 + randInt(0, 25))}${String.fromCharCode(65 + randInt(0, 25))}PV${randInt(1000, 9999)}${String.fromCharCode(65 + randInt(0, 25))}`,
        `${randInt(1000, 9999)} ${randInt(1000, 9999)} ${randInt(1000, 9999)}`,
        `${randInt(10, 99)}${randInt(100000000000, 999999999999)}`,
        `PF/${randInt(100000, 999999)}/${randInt(100, 999)}`,
        pick([30, 30, 60, 90]),
        colors[randInt(0, colors.length - 1)],
        ts,
        ts,
      ]);
      e.id = Number(info.lastInsertRowid);
      empIdByName.set(`${e.first} ${e.last}`, e.id);
    }
    for (const e of employees) {
      if (e.manager && empIdByName.has(e.manager)) {
        await db.run('UPDATE employees SET manager_id = ? WHERE id = ?', [empIdByName.get(e.manager), e.id]);
      }
    }
    for (const [code, name] of Object.entries(deptManagers)) {
      if (empIdByName.has(name)) {
        await db.run('UPDATE departments SET head_employee_id = ? WHERE id = ?', [empIdByName.get(name), deptIds[code]]);
      }
    }
  });

  // Users
  const userIdByEmp = new Map();
  await db.transaction(async () => {
    for (const e of employees) {
      const active = e.status === 'terminated' ? 0 : 1;
      const info = await db.run(
        'INSERT INTO users (email, password_hash, role, employee_id, is_active, must_change_password, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
        [e.email, HASH, e.role, e.id, active, ts]
      );
      userIdByEmp.set(e.id, Number(info.lastInsertRowid));
    }
  });

  // Holidays (India, 2026 & 2027)
  const holidays = [
    ['2026-01-01', "New Year's Day", 'public'],
    ['2026-01-26', 'Republic Day', 'public'],
    ['2026-02-15', 'Maha Shivaratri', 'optional'],
    ['2026-03-03', 'Holika Dahan', 'optional'],
    ['2026-03-04', 'Holi', 'public'],
    ['2026-03-21', 'Id-ul-Fitr', 'public'],
    ['2026-04-03', 'Good Friday', 'optional'],
    ['2026-04-14', 'Dr. Ambedkar Jayanti', 'public'],
    ['2026-05-01', 'May Day', 'public'],
    ['2026-08-15', 'Independence Day', 'public'],
    ['2026-09-14', 'Ganesh Chaturthi', 'public'],
    ['2026-10-02', 'Gandhi Jayanti', 'public'],
    ['2026-10-20', 'Dussehra', 'public'],
    ['2026-11-08', 'Diwali', 'public'],
    ['2026-11-10', 'Balipadyami', 'optional'],
    ['2026-11-25', 'Guru Nanak Jayanti', 'optional'],
    ['2026-12-25', 'Christmas Day', 'public'],
    ['2027-01-01', "New Year's Day", 'public'],
    ['2027-01-26', 'Republic Day', 'public'],
    ['2027-03-10', 'Id-ul-Fitr', 'public'],
    ['2027-03-22', 'Holi', 'public'],
    ['2027-04-14', 'Dr. Ambedkar Jayanti', 'public'],
    ['2027-05-01', 'May Day', 'public'],
    ['2027-08-15', 'Independence Day', 'public'],
    ['2027-10-02', 'Gandhi Jayanti', 'public'],
    ['2027-10-20', 'Diwali', 'public'],
    ['2027-12-25', 'Christmas Day', 'public'],
  ];
  for (const [date, name, type] of holidays) {
    await db.run(
      'INSERT INTO holidays (name, date, type, description, location, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [name, date, type, type === 'optional' ? 'Optional holiday — apply for leave to avail' : 'Company-wide holiday', 'All locations', ts]
    );
  }

  // Leave types
  const leaveTypes = [
    { name: 'Earned Leave', code: 'EL', quota: 18, paid: 1, color: '#6366f1', desc: 'Planned annual leave. Apply at least 3 days in advance.', notice: 3, order: 1 },
    { name: 'Sick Leave', code: 'SL', quota: 12, paid: 1, color: '#f43f5e', desc: 'For illness and medical recovery. Inform your manager on day one.', notice: 0, order: 2 },
    { name: 'Casual Leave', code: 'CL', quota: 8, paid: 1, color: '#f59e0b', desc: 'Short personal leave for unplanned needs.', notice: 0, order: 3 },
    { name: 'Work From Home', code: 'WFH', quota: 24, paid: 1, color: '#0ea5e9', desc: 'Remote working days, subject to manager approval.', notice: 1, order: 4 },
    { name: 'Maternity Leave', code: 'ML', quota: 182, paid: 1, color: '#a855f7', desc: 'Statutory maternity benefit for 26 weeks.', notice: 30, order: 5, gender: 'female' },
    { name: 'Paternity Leave', code: 'PL', quota: 15, paid: 1, color: '#14b8a6', desc: 'Paid leave for new fathers.', notice: 7, order: 6, gender: 'male' },
    { name: 'Loss of Pay', code: 'LOP', quota: 0, paid: 0, color: '#64748b', desc: 'Unpaid leave when paid leave balance is exhausted.', notice: 0, order: 7 },
  ];
  const leaveTypeIds = {};
  for (const t of leaveTypes) {
    const info = await db.run(
      'INSERT INTO leave_types (name, code, description, color, annual_quota, is_paid, applies_to_gender, min_notice_days, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [t.name, t.code, t.desc, t.color, t.quota, t.paid, t.gender ?? null, t.notice, t.order]
    );
    leaveTypeIds[t.code] = Number(info.lastInsertRowid);
  }
  for (const e of employees) await ensureBalances(e.id, new Date().getFullYear());

  // Leave requests
  const approvedLeaveByEmp = new Map();
  const insertLeaveSql = `INSERT INTO leave_requests (employee_id, leave_type_id, from_date, to_date, days, is_half_day, half_day_session, reason,
      contact_number, status, current_step, total_steps, applied_at, decided_at, decision_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  const insertStepSql =
    'INSERT INTO leave_request_steps (leave_request_id, step, approver_id, approver_role, status, comment, acted_at) VALUES (?, ?, ?, ?, ?, ?, ?)';
  const reasons = {
    EL: ['Family function in hometown', 'Annual vacation with family', 'Wedding in the family', 'Short break after a busy quarter', 'Travel plans with friends'],
    SL: ['Fever and body ache', 'Migraine, advised rest', 'Food poisoning', 'Dental procedure', 'Recovering from viral infection'],
    CL: ['Personal errand', 'Apartment maintenance work', 'Child’s school event', 'Local travel', 'Bank work'],
    WFH: ['Home internet installation', 'Family visiting, working from home', 'Society maintenance noise', 'Recovering, prefer working from home', 'Personal errands during the day'],
    LOP: ['Extended personal leave', 'Sabbatical extension', 'Unpaid leave request'],
    ML: ['Maternity leave as advised by doctor'],
    PL: ['Paternity leave for newborn care'],
  };
  await db.transaction(async () => {
    for (const e of employees) {
      if (e.status === 'terminated') continue;
      const count = randInt(0, 4);
      for (let i = 0; i < count; i++) {
        const typeCode = pick(['EL', 'EL', 'CL', 'SL', 'SL', 'WFH', 'WFH', 'LOP']);
        const type = leaveTypes.find((t) => t.code === typeCode);
        if (type.gender && type.gender !== e.gender) continue;
        const startOffset = randInt(-240, -5);
        const from = addDays(today, startOffset);
        const span = typeCode === 'WFH' ? randInt(1, 2) : randInt(1, 4);
        let to = addDays(from, span - 1);
        const days = (await leaveDays(e.id, from, to)).days;
        if (days <= 0) continue;
        const status = chance(0.85) ? 'approved' : chance(0.5) ? 'rejected' : 'cancelled';
        const steps = await buildApprovalSteps(e.id);
        const appliedAt = `${addDays(from, -randInt(2, 10))} 10:${pad(randInt(0, 59))}:00`;
        const info = await db.run(insertLeaveSql, [
          e.id,
          leaveTypeIds[typeCode],
          from,
          to,
          days,
          0,
          null,
          pick(reasons[typeCode] ?? reasons.EL),
          `+91 ${randInt(70, 99)}${randInt(10000000, 99999999)}`,
          status,
          steps.length,
          steps.length,
          appliedAt,
          status === 'approved' ? `${from} 11:${pad(randInt(0, 59))}:00` : null,
          status === 'rejected' ? 'Team bandwidth is tight for these dates' : null,
          appliedAt,
        ]);
        const id = Number(info.lastInsertRowid);
        for (let idx = 0; idx < steps.length; idx++) {
          const s = steps[idx];
          const stepStatus = status === 'approved' ? 'approved' : status === 'rejected' ? (idx === 0 ? 'rejected' : 'skipped') : 'skipped';
          await db.run(insertStepSql, [id, idx + 1, s.approverId, s.role, stepStatus, stepStatus === 'rejected' ? 'Team bandwidth is tight for these dates' : null, status === 'cancelled' ? null : `${addDays(from, -1)} 16:00:00`]);
        }
        if (status === 'approved') {
          const key = e.id;
          if (!approvedLeaveByEmp.has(key)) approvedLeaveByEmp.set(key, []);
          approvedLeaveByEmp.get(key).push({ from, to, name: type.name });
        }
      }
    }

    // Pending requests for the demo approvals queue
    const pendingSpecs = [
      { name: 'Arjun Sharma', type: 'EL', offset: 4, span: 3, reason: 'Family wedding in Kochi — travel booked.' },
      { name: 'Arjun Sharma', type: 'WFH', offset: 1, span: 1, reason: 'Home internet upgrade scheduled; will be online all day.' },
      { name: 'Priya Nair', type: 'CL', offset: 2, span: 1, reason: 'Parent-teacher meeting at school.' },
      { name: 'Rohit Menon', type: 'EL', offset: 9, span: 4, reason: 'Annual family vacation to Kerala.' },
      { name: 'Ananya Rao', type: 'EL', offset: 15, span: 3, reason: 'Short break after the appraisal cycle.' },
      { name: 'Ananya Rao', type: 'WFH', offset: 2, span: 1, reason: 'Working from home while the apartment is painted.' },
    ];
    const engTeam = employees.filter((e) => e.dept === 'ENG' && e.role === 'employee' && e.status !== 'terminated').slice(0, 6);
    const extraPending = engTeam.slice(0, 4).map((e, i) => ({
      name: `${e.first} ${e.last}`,
      type: i % 2 === 0 ? 'SL' : 'CL',
      offset: i + 1,
      span: 1,
      reason: i % 2 === 0 ? 'Down with viral fever, doctor advised rest.' : 'Need a day off for personal work.',
    }));
    const queue = [...pendingSpecs, ...extraPending];
    const byName = new Map(employees.map((e) => [`${e.first} ${e.last}`, e]));
    for (const spec of queue) {
      const e = byName.get(spec.name);
      if (!e) continue;
      const from = addDays(today, spec.offset);
      let to = addDays(from, spec.span - 1);
      let days = (await leaveDays(e.id, from, to)).days;
      for (let guard = 0; days === 0 && guard < 7; guard++) {
        to = addDays(to, 1);
        days = (await leaveDays(e.id, from, to)).days;
      }
      if (days <= 0) continue;
      const steps = await buildApprovalSteps(e.id);
      const appliedAt = `${addDays(today, -randInt(0, 3))} 09:${pad(randInt(0, 59))}:00`;
      const info = await db.run(insertLeaveSql, [
        e.id,
        leaveTypeIds[spec.type],
        from,
        to,
        days,
        0,
        null,
        spec.reason,
        `+91 ${randInt(70, 99)}${randInt(10000000, 99999999)}`,
        'pending',
        1,
        steps.length,
        appliedAt,
        null,
        null,
        appliedAt,
      ]);
      const id = Number(info.lastInsertRowid);
      for (let idx = 0; idx < steps.length; idx++) {
        const s = steps[idx];
        await db.run(insertStepSql, [id, idx + 1, s.approverId, s.role, 'pending', null, null]);
      }
    }
  });

  // Attendance
  const insertAttSql = `INSERT INTO attendance (employee_id, date, status, clock_in, clock_out, shift_id, worked_minutes, overtime_minutes,
      late_minutes, early_minutes, break_minutes, source, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  const shiftById = Object.fromEntries(shiftList.map((s) => [s.id, s]));
  const holidaySet = new Set(holidays.filter((h) => h[0] >= '2026-01-01').map((h) => h[0]));
  const attendanceDays = 150;
  const demoToday = new Set(['ananya.rao@vertexa.in', 'rohit.menon@vertexa.in', 'priya.nair@vertexa.in', 'arjun.sharma@vertexa.in', 'aditya.verma@vertexa.in']);

  await db.transaction(async () => {
    for (const e of employees) {
      const shift = shiftById[shiftIds[e.shift]];
      const startMin = minutesOf(shift.start);
      const offs = shift.offs;
      const leaves = approvedLeaveByEmp.get(e.id) ?? [];
      for (let offset = attendanceDays; offset >= 0; offset--) {
        const date = addDays(today, -offset);
        if (date < e.joinDate) continue;
        if (e.exitDate && date >= e.exitDate) continue;
        const dow = new Date(`${date}T00:00:00`).getDay();
        if (holidaySet.has(date)) {
          await db.run(insertAttSql, [e.id, date, 'holiday', null, null, shift.id, 0, 0, 0, 0, 0, 'system', 'Public holiday', ts, ts]);
          continue;
        }
        if (offs.includes(dow)) {
          await db.run(insertAttSql, [e.id, date, 'week_off', null, null, shift.id, 0, 0, 0, 0, 0, 'system', 'Weekly off', ts, ts]);
          continue;
        }
        const onLeave = leaves.find((l) => date >= l.from && date <= l.to);
        if (onLeave) {
          await db.run(insertAttSql, [e.id, date, 'on_leave', null, null, shift.id, 0, 0, 0, 0, 0, 'system', onLeave.name, ts, ts]);
          continue;
        }
        const isToday = date === today;
        const source = chance(0.25) ? 'biometric' : 'web';
        if (isToday && demoToday.has(e.email)) {
          const demoIn = { 'ananya.rao@vertexa.in': 535, 'rohit.menon@vertexa.in': 559, 'priya.nair@vertexa.in': 541, 'arjun.sharma@vertexa.in': 551, 'aditya.verma@vertexa.in': 520 }[e.email];
          await db.run(insertAttSql, [e.id, date, 'present', isoAt(date, demoIn), null, shift.id, 0, 0, Math.max(0, demoIn - startMin - shift.grace), 0, 0, 'web', null, ts, ts]);
          continue;
        }
        if (isToday) {
          if (chance(0.12)) continue;
          if (chance(0.05)) {
            await db.run(insertAttSql, [e.id, date, 'on_leave', null, null, shift.id, 0, 0, 0, 0, 0, 'system', 'Casual leave', ts, ts]);
            continue;
          }
          const late = chance(0.14);
          let inMin = startMin + (late ? randInt(11, 65) : randInt(-15, 5));
          if (inMin > nowMinutes) inMin = Math.max(startMin - 20, nowMinutes - randInt(60, 240));
          const half = chance(0.05);
          const plannedOut = inMin + (half ? 270 : 510) + randInt(-10, 25);
          const outMin = plannedOut <= nowMinutes ? plannedOut : null;
          const worked = outMin ? Math.max(0, outMin - inMin - (outMin - inMin > 360 ? 45 : 0)) : 0;
          const lateMinutes = Math.max(0, inMin - startMin - shift.grace);
          await db.run(insertAttSql, [
            e.id, date, outMin ? (worked >= 408 ? 'present' : worked >= 240 ? 'half_day' : 'absent') : 'present',
            isoAt(date, inMin), outMin ? isoAt(date, outMin) : null, shift.id, worked,
            Math.max(0, worked - 480 - 30), lateMinutes, 0, worked > 360 ? 45 : 0, source,
            chance(0.08) ? 'Work from home' : null, ts, ts,
          ]);
          continue;
        }
        const r = rnd();
        if (r < 0.045) {
          await db.run(insertAttSql, [e.id, date, 'absent', null, null, shift.id, 0, 0, 0, 0, 0, 'system', null, ts, ts]);
          continue;
        }
        const half = r < 0.065;
        const late = !half && chance(0.08);
        let inMin = startMin + (late ? randInt(11, 55) : randInt(-15, 4));
        let outMin = inMin + (half ? 265 : 510) + randInt(-20, 55);
        const worked = Math.max(0, outMin - inMin - (outMin - inMin > 360 ? 45 : 0));
        const overtime = !half && chance(0.15) ? randInt(30, 120) : 0;
        if (overtime) outMin += overtime;
        const workedFinal = worked + overtime;
        const status = workedFinal >= 408 ? 'present' : workedFinal >= 240 ? 'half_day' : 'absent';
        const lateMinutes = Math.max(0, inMin - startMin - shift.grace);
        await db.run(insertAttSql, [
          e.id, date, status, isoAt(date, inMin), isoAt(date, outMin), shift.id, workedFinal,
          Math.max(0, workedFinal - 480 - 30), lateMinutes, 0, workedFinal > 360 ? 45 : 0, source,
          chance(0.09) ? 'Work from home' : null, ts, ts,
        ]);
      }
    }
  });

  // Corrections
  const correctionCandidates = employees.filter((e) => e.status !== 'terminated' && e.id !== empIdByName.get('Arjun Sharma'));
  for (let i = 0; i < 9; i++) {
    const e = correctionCandidates[randInt(0, correctionCandidates.length - 1)];
    const date = addDays(today, -randInt(1, 6));
    const shift = shiftById[shiftIds[e.shift]];
    const startMin = minutesOf(shift.start);
    const pending = i < 5;
    await db.run(
      'INSERT INTO attendance_corrections (employee_id, date, requested_in, requested_out, reason, status, reviewed_by, reviewed_at, review_note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        e.id,
        date,
        hhmm((startMin + randInt(-10, 5) + 1440) % 1440),
        hhmm((startMin + randInt(490, 540)) % 1440),
        pick(['Biometric device did not capture my punch.', 'I forgot to clock out before leaving the office.', 'Client call ran late, missed the clock-out window.', 'Was working from the Bengaluru office, punch failed.']),
        pending ? 'pending' : i < 8 ? 'approved' : 'rejected',
        pending ? null : userIdByEmp.get(empIdByName.get('Rohit Menon')),
        pending ? null : `${addDays(today, -1)} 17:20:00`,
        pending ? null : i < 8 ? 'Verified with security logs' : 'Not enough evidence, please raise again with manager approval',
        `${addDays(today, -randInt(0, 5))} 09:${pad(randInt(0, 59))}:00`,
      ]
    );
  }

  // Announcements
  const anns = [
    {
      title: 'Diwali celebrations at the Bengaluru office',
      body: "Join us on 6 November at 4:00 PM in the Atrium for our annual Diwali get-together — rangoli, sweets, and a short address from Aditya. Please RSVP on the People portal so we can plan catering. Family members are welcome after 5:30 PM.",
      category: 'celebration', priority: 'normal', pinned: 1, days: 3,
    },
    {
      title: 'Updated hybrid working policy effective 1 December',
      body: "Following the leadership offsite, we're updating our hybrid policy. From 1 December, office-based employees are expected in office three days a week (Tuesday–Thursday anchor days). Teams can coordinate their remaining days with their manager. The full policy is in the People handbook under Policies → Hybrid Working.",
      category: 'policy', priority: 'high', pinned: 1, days: 6,
    },
    {
      title: 'December payroll: cut-off and reimbursement deadline',
      body: 'To process December payroll before the holiday break, please submit all expense claims and reimbursement requests by 18 December. Claims submitted later will be processed in the January cycle. Contact finance@vertexa.in for exceptions.',
      category: 'payroll', priority: 'high', pinned: 0, days: 2,
    },
    {
      title: 'Quarterly town hall — Thursday, 10 December',
      body: 'Aditya will host the Q3 town hall at 3:00 PM in the Atrium and on Zoom. Agenda: business review, product roadmap preview, customer wins, and an open Q&A. Submit questions anonymously through the town hall form by Wednesday noon.',
      category: 'event', priority: 'normal', pinned: 0, days: 5,
    },
    {
      title: 'New joiners this month',
      body: 'Please welcome our newest colleagues: 9 engineers, 2 designers and 3 customer success associates joined across Bengaluru, Hyderabad and Pune this month. Their profiles are live in the employee directory — say hello and help them settle in.',
      category: 'general', priority: 'normal', pinned: 0, days: 9,
    },
    {
      title: 'Scheduled network maintenance on Saturday',
      body: 'IT will perform network upgrades on Saturday between 10:00 PM and 2:00 AM. VPN access may be intermittent during this window. Please save your work and avoid deployments during the maintenance window.',
      category: 'general', priority: 'normal', pinned: 0, days: 12,
    },
  ];
  const annIds = [];
  for (const a of anns) {
    const pub = `${addDays(today, -a.days)} 09:30:00`;
    const info = await db.run(
      'INSERT INTO announcements (title, body, category, audience, priority, is_pinned, author_id, published_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        a.title,
        a.body,
        a.category,
        'all',
        a.priority,
        a.pinned,
        userIdByEmp.get(empIdByName.get(chance(0.5) ? 'Rohit Menon' : 'Ananya Rao')),
        pub,
        pub,
      ]
    );
    annIds.push(Number(info.lastInsertRowid));
  }
  for (const annId of annIds) {
    for (const e of employees) {
      if (chance(0.55)) {
        await db.run('INSERT IGNORE INTO announcement_reads (announcement_id, user_id, read_at) VALUES (?, ?, ?)', [
          annId,
          userIdByEmp.get(e.id),
          `${addDays(today, -randInt(0, 3))} 12:00:00`,
        ]);
      }
    }
  }

  // Notifications
  const notifTemplates = [
    ['Welcome to Vertexa', 'Your employee profile is ready. Complete your onboarding checklist from your profile page.', 'system', '/profile'],
    ['Payslip available', 'Your latest payslip has been published to the payroll portal.', 'system', '/profile'],
    ['Attendance regularised', 'Your attendance correction request was approved by HR.', 'attendance', '/attendance'],
    ['Policy acknowledgement pending', 'Please review and acknowledge the updated hybrid working policy.', 'announcement', '/announcements'],
    ['Performance review window open', 'Self-assessment for the current review cycle is now open until the end of the month.', 'system', '/profile'],
    ['New announcement', 'A new company announcement has been published.', 'announcement', '/announcements'],
  ];
  for (const e of employees) {
    const uid = userIdByEmp.get(e.id);
    const count = randInt(1, 4);
    for (let i = 0; i < count; i++) {
      const [title, body, kind, link] = pick(notifTemplates);
      const read = chance(0.45) ? `${addDays(today, -randInt(0, 4))} 10:00:00` : null;
      await db.run(
        'INSERT INTO notifications (user_id, title, body, kind, link, read_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [uid, title, body, kind, link, read, `${addDays(today, -randInt(1, 10))} ${pad(randInt(8, 18))}:${pad(randInt(0, 59))}:00`]
      );
    }
  }
  for (const name of ['Ananya Rao', 'Rohit Menon', 'Priya Nair', 'Arjun Sharma']) {
    const uid = userIdByEmp.get(empIdByName.get(name));
    if (!uid) continue;
    await db.run(
      'INSERT INTO notifications (user_id, title, body, kind, link, read_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [uid, 'Leave request awaiting your approval', 'A team member has submitted a leave request for your review.', 'leave', '/approvals/leave', null, `${today} 09:15:00`]
    );
    await db.run(
      'INSERT INTO notifications (user_id, title, body, kind, link, read_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [uid, 'New announcement', 'Updated hybrid working policy effective 1 December.', 'announcement', '/announcements', null, `${addDays(today, -1)} 09:30:00`]
    );
  }

  // Audit logs
  const actions = [
    ['login', 'user', 'Signed in', 'Ananya Rao'],
    ['employee_updated', 'employee', 'Updated bank details', 'Rohit Menon'],
    ['leave_approved', 'leave_request', 'Approved 2 day(s) of Earned Leave', 'Priya Nair'],
    ['attendance_marked', 'attendance', 'Marked present for a team member', 'Rohit Menon'],
    ['announcement_published', 'announcement', 'Published "Quarterly town hall"', 'Ananya Rao'],
    ['shift_assigned', 'shift', 'Assigned 4 employees to Morning Shift', 'Rohit Menon'],
    ['department_created', 'department', 'Created department Customer Success', 'Ananya Rao'],
    ['password_reset', 'user', 'Reset password for an employee', 'Rohit Menon'],
    ['employee_created', 'employee', 'Onboarded a new joiner', 'Rohit Menon'],
    ['holiday_created', 'holiday', 'Added holiday Diwali', 'Ananya Rao'],
  ];
  for (let i = 0; i < 70; i++) {
    const [action, entity, summary, actorName] = pick(actions);
    const uid = userIdByEmp.get(empIdByName.get(actorName));
    await db.run(
      'INSERT INTO audit_logs (actor_id, actor_name, action, entity, entity_id, summary, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [uid, actorName, action, entity, randInt(1, 80), summary, `10.0.${randInt(0, 8)}.${randInt(2, 240)}`, `${addDays(today, -randInt(1, 25))} ${pad(randInt(8, 19))}:${pad(randInt(0, 59))}:00`]
    );
  }

  // Onboarding tasks for recent joiners
  const onboardingTitles = [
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
  for (const e of employees) {
    if (e.joinDate < addDays(today, -150) || e.status === 'terminated') continue;
    for (let i = 0; i < onboardingTitles.length; i++) {
      const [title, cat] = onboardingTitles[i];
      const done = chance(0.55);
      await db.run(
        'INSERT INTO onboarding_tasks (employee_id, title, category, due_date, status, completed_at, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [e.id, title, cat, addDays(e.joinDate, 3 + i * 2), done ? 'completed' : 'pending', done ? `${addDays(e.joinDate, i + 2)} 15:00:00` : null, i]
      );
    }
  }

  // Recalculate balances for every employee
  for (const e of employees) await recalcBalances(e.id, new Date().getFullYear());

  const counts = {
    employees: (await db.get('SELECT COUNT(*) AS c FROM employees')).c,
    users: (await db.get('SELECT COUNT(*) AS c FROM users')).c,
    attendance: (await db.get('SELECT COUNT(*) AS c FROM attendance')).c,
    leaveRequests: (await db.get('SELECT COUNT(*) AS c FROM leave_requests')).c,
    pendingLeaves: (await db.get("SELECT COUNT(*) AS c FROM leave_requests WHERE status = 'pending'")).c,
    announcements: (await db.get('SELECT COUNT(*) AS c FROM announcements')).c,
  };
  console.log('Seed complete:', counts);
  console.log(`Demo login: ananya.rao@vertexa.in / ${DEMO_PASSWORD}`);
  await db.close();
}

await run();
