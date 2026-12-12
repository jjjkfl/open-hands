# Karya HRMS

Karya is a complete HR and attendance management system built for **Vertexa Technologies**, an Indian company with roughly 120 employees. It covers the employee lifecycle, daily attendance, leave workflows, shift rosters, approvals, announcements, reporting and audit history.

The app is a working full-stack product: React + TypeScript on the front end, Express + SQLite on the back end, with cookie-based authentication, role-based authorisation and a seeded demo database.

## Demo accounts

All demo accounts use the password **`Karya@2026`**. The sign-in page also has one-click buttons for the first four.

| Role | Name | Email |
| --- | --- | --- |
| Super Administrator | Ananya Rao | `ananya.rao@vertexa.in` |
| HR Manager | Rohit Menon | `rohit.menon@vertexa.in` |
| Department Manager (Engineering) | Priya Nair | `priya.nair@vertexa.in` |
| Employee (Engineering) | Arjun Sharma | `arjun.sharma@vertexa.in` |
| Employee (Executive Office) | Aditya Verma | `aditya.verma@vertexa.in` |

## Run locally

Requirements: Node.js 20+.

```bash
npm install
npm --prefix client install
npm run seed          # creates server/data/karya.db with 120+ employees and a year of history
npm run build         # builds the client into client/dist
npm start             # serves API + built client on http://localhost:12000
```

For development with hot reloading:

```bash
npm run dev           # API on :12000 and Vite dev server on :5173 (proxying /api)
```

To start over with fresh demo data: `npm run seed -- --force`.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `12000` | HTTP port |
| `DB_PATH` | `server/data/karya.db` | SQLite database file |
| `DATA_DIR` | `server/data` | Uploads and generated JWT secret |
| `JWT_SECRET` | generated into `server/data/jwt.secret` | Session signing key |
| `TZ` | `Asia/Kolkata` | All business dates are IST |

## What is included

### Employee lifecycle
- Onboarding form with department, designation, reporting manager, shift, employment type and salary details.
- Employee directory with search, department/status filters and paginated results.
- Rich employee profiles: contact details, emergency contact, bank details, documents, onboarding checklist, attendance, leave and salary.
- Department management with managers, headcount and cost-centre codes.
- Employee status changes (probation, confirmed, notice, terminated) with guarded exits.

### Attendance
- Web clock-in / clock-out with shift-aware late and early calculations.
- Personal attendance page with monthly calendar, daily log, summary and trend chart.
- Team attendance register with per-day status editing, bulk marking and CSV export.
- Attendance corrections: employees request corrected punches, managers/HR review, on approval the attendance record is rewritten and audited.
- Weekly offs and holidays are honoured in working-day calculations.

### Leave
- Configurable leave policies (earned, sick, casual, compensatory, work from home, maternity, etc.) with quotas, notice periods, half-days and gender restrictions.
- Leave applications with balance checks, overlap detection, optional attachment metadata and cancellation.
- Multi-step approval chain: reporting manager first, then HR for longer or policy-specific requests.
- Live balances recalculated from approved and pending requests.
- Team leave calendar.

### Shifts and roster
- Shift definitions with start/end, break, grace period, half-day threshold and week-off pattern.
- Shift assignment with effective dates, reassignment and a weekly roster grid.
- Employees see their shift plan on the dashboard.

### Communication
- Announcements with audience targeting (all / department), priority, pinning and expiry.
- In-app notifications with unread counts, mark-as-read and deep links.
- Employee profile and password self-service.

### Insight and governance
- Role-specific dashboards and analytics: attendance rate, late arrivals, absenteeism, headcount by department, leave usage and trends.
- CSV exports for attendance and employee data.
- Audit log for every sensitive action with actor, entity, IP and timestamp.
- Company settings for branding, work week, working hours, leave year and policy toggles.
- User and access management: role changes, activation/deactivation, password resets.

## Roles

| Capability | Super Admin | HR | Department Manager | Employee |
| --- | --- | --- | --- | --- |
| Company settings, users, audit | yes | settings + audit | no | no |
| All employees and departments | yes | yes | own department | directory only |
| Onboarding, profile edits | yes | yes | own department | own profile |
| Attendance register and manual marking | yes | yes | own department | no |
| Attendance corrections review | yes | yes | own department | request own |
| Leave approvals | yes | all | own department first step | apply/cancel own |
| Shifts and roster | yes | yes | own department | view own |
| Reports and exports | yes | yes | own department | no |

The server enforces these rules on every API route, not just in the UI.

## Architecture

```
client/                 React 19 + TypeScript + Vite + Tailwind + TanStack Query
  src/pages             route-level screens
  src/components        design system and layout
  src/lib               API client, formatting, auth context
server/
  index.js              Express app, security headers, static client
  db.js                 schema, migrations, seed helpers, audit/notification helpers
  seed.js               realistic demo data
  routes/               auth, employees, attendance, leave, shifts, holidays, ...
  lib/                  auth/roles, domain calculations, validation, CSV
  data/karya.db         SQLite database (generated)
```

- **Authentication**: httpOnly signed JWT cookie, bcrypt password hashes, login throttling with account lockout, CSRF guard for cookie-authenticated writes.
- **Data**: SQLite in WAL mode with foreign keys, indexes and transactional writes. All timestamps are stored explicitly and rendered in IST.
- **Validation**: Zod schemas on every write endpoint with field-level errors surfaced in the UI.
- **Access control**: central role matrix plus row-level checks (own profile, own department, own request).

## Manual QA checklist

The following flows were exercised in the delivered build:

1. Sign in as each role and confirm navigation and permissions differ.
2. Onboard an employee, view the profile, edit details, upload a document.
3. Clock in and out, confirm worked minutes, late/early flags and status.
4. Request an attendance correction; approve it as HR; confirm the attendance record is rewritten.
5. Apply for leave, cancel it, approve a two-step request (manager then HR), confirm balances and attendance sync.
6. Create/edit a leave policy, holiday, announcement, department and shift.
7. Mark attendance in the team register and export CSV.
8. Inspect reports, audit entries and settings changes.
9. Attempt restricted URLs and API calls as an employee and confirm 403 / access-denied handling.

## Known limitations

- SQLite is used for a zero-ops single-node deployment. For horizontal scale, swap `server/db.js` for PostgreSQL; the query surface is intentionally small.
- Email, SMS and push delivery are out of scope. Notifications and announcements are in-app only; password resets are performed by HR from Users & access.
- Attendance capture is web punch plus manual/manager correction. There is no biometric device or mobile geofencing integration.
- Documents are stored on the local filesystem with MIME and size checks; there is no virus scanning or S3-style object storage.
- Reports export as CSV; there is no scheduled report delivery or PDF generation.
- Payroll processing is not included — salary fields are reference data only.
- Background jobs (for example nightly attendance closing) are not scheduled; statuses are derived on read.
