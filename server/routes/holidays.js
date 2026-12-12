import express from 'express';
import { z } from 'zod';
import { db, camelize, writeAudit, notifyRole, nowIso } from '../db.js';
import { ApiError, asyncHandler, validate, requireRole, ROLES, ipOf } from '../lib/util.js';

const router = express.Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const year = Number(req.query.year) || new Date().getFullYear();
    const rows = await db.all('SELECT * FROM holidays WHERE SUBSTRING(date, 1, 4) = ? ORDER BY date', [String(year)]);
    res.json(rows.map(camelize));
  })
);

const holidaySchema = z.object({
  name: z.string().trim().min(2, 'Holiday name is required').max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a date'),
  type: z.enum(['public', 'optional', 'restricted']).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  location: z.string().trim().max(80).optional().nullable(),
});

router.post(
  '/',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const data = validate(holidaySchema, req.body);
    if (await db.get('SELECT id FROM holidays WHERE date = ? AND LOWER(name) = LOWER(?)', [data.date, data.name])) {
      throw new ApiError(409, 'This holiday already exists on that date.', [{ field: 'name', message: 'Duplicate holiday' }]);
    }
    const info = await db.run(
      'INSERT INTO holidays (name, date, type, description, location, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [data.name, data.date, data.type ?? 'public', data.description ?? null, data.location ?? 'All locations', nowIso()]
    );
    await notifyRole('employee', { title: 'Holiday announced', body: `${data.name} — ${data.date}.`, kind: 'announcement', link: '/holidays' });
    await writeAudit({ actor: req.user, action: 'holiday_created', entity: 'holiday', entityId: Number(info.lastInsertRowid), summary: `Added holiday ${data.name} on ${data.date}`, ip: ipOf(req) });
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  })
);

router.patch(
  '/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = validate(holidaySchema.partial(), req.body);
    const existing = await db.get('SELECT * FROM holidays WHERE id = ?', [id]);
    if (!existing) throw new ApiError(404, 'Holiday not found.');
    await db.run('UPDATE holidays SET name = ?, date = ?, type = ?, description = ?, location = ? WHERE id = ?', [
      data.name ?? existing.name,
      data.date ?? existing.date,
      data.type ?? existing.type,
      data.description === undefined ? existing.description : data.description,
      data.location === undefined ? existing.location : data.location,
      id,
    ]);
    await writeAudit({ actor: req.user, action: 'holiday_updated', entity: 'holiday', entityId: id, summary: `Updated holiday ${existing.name}`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM holidays WHERE id = ?', [id]);
    if (!existing) throw new ApiError(404, 'Holiday not found.');
    await db.run('DELETE FROM holidays WHERE id = ?', [id]);
    await writeAudit({ actor: req.user, action: 'holiday_deleted', entity: 'holiday', entityId: id, summary: `Deleted holiday ${existing.name}`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

export default router;
