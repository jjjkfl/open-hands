process.env.TZ = process.env.TZ || 'Asia/Kolkata';

import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, getAllSettings } from './db.js';
import { ApiError, asyncHandler } from './lib/util.js';
import { authMiddleware, csrfGuard, requireAuth } from './lib/auth.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import employeeRoutes from './routes/employees.js';
import departmentRoutes from './routes/departments.js';
import attendanceRoutes from './routes/attendance.js';
import leaveRoutes from './routes/leave.js';
import shiftRoutes from './routes/shifts.js';
import holidayRoutes from './routes/holidays.js';
import announcementRoutes from './routes/announcements.js';
import notificationRoutes from './routes/notifications.js';
import reportRoutes from './routes/reports.js';
import auditRoutes from './routes/audit.js';
import settingsRoutes from './routes/settings.js';
import userRoutes from './routes/users.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'karya-hrms', time: new Date().toISOString() });
});

app.get(
  '/api/public/config',
  asyncHandler(async (req, res) => {
    const settings = await getAllSettings();
    res.json({
      companyName: settings.company?.name ?? 'Karya',
      tagline: settings.company?.tagline ?? null,
      logoMark: settings.company?.logoMark ?? 'KX',
      timezone: settings.company?.timezone ?? 'Asia/Kolkata',
    });
  })
);

app.use('/api', authMiddleware, csrfGuard);
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', requireAuth, dashboardRoutes);
app.use('/api/employees', requireAuth, employeeRoutes);
app.use('/api/departments', requireAuth, departmentRoutes);
app.use('/api/attendance', requireAuth, attendanceRoutes);
app.use('/api/leave', requireAuth, leaveRoutes);
app.use('/api/shifts', requireAuth, shiftRoutes);
app.use('/api/holidays', requireAuth, holidayRoutes);
app.use('/api/announcements', requireAuth, announcementRoutes);
app.use('/api/notifications', requireAuth, notificationRoutes);
app.use('/api/reports', requireAuth, reportRoutes);
app.use('/api/audit', requireAuth, auditRoutes);
app.use('/api/settings', requireAuth, settingsRoutes);
app.use('/api/users', requireAuth, userRoutes);

app.use('/api', (req, res, next) => next(new ApiError(404, 'API endpoint not found.')));

const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { maxAge: '1h', index: false }));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use((err, req, res, next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ message: err.message, details: err.details ?? undefined });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ message: 'The request payload is too large.' });
  }
  if (err?.code === 'ER_DUP_ENTRY' || err?.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(409).json({ message: 'This record conflicts with existing data.' });
  }
  if (err?.name === 'MulterError') {
    return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 422).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'Files must be 8 MB or smaller.' : err.message });
  }
  console.error('[api-error]', err);
  res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
});

const PORT = Number(process.env.PORT) || 12000;
app.listen(PORT, '0.0.0.0', async () => {
  const row = await db.get('SELECT COUNT(*) AS c FROM employees');
  console.log(`Karya HRMS API listening on http://0.0.0.0:${PORT} (${row.c} employees, MySQL)`);
});
