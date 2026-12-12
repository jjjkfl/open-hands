import express from 'express';
import { z } from 'zod';
import { db, camelize, writeAudit, notifyRole, notify, nowIso, localDate } from '../db.js';
import { ApiError, asyncHandler, validate, requireRole, ROLES, isHR, ipOf } from '../lib/util.js';

const router = express.Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const params = [req.user.id];
    let audience = " (a.audience = 'all'";
    if (req.user.role === ROLES.DEPARTMENT_MANAGER || isHR(req.user)) audience += " OR a.audience = 'managers'";
    if (req.user.departmentId) {
      audience += " OR (a.audience = 'department' AND a.department_id = ?)";
      params.push(req.user.departmentId);
    }
    audience += ')';
    params.push(localDate());
    const rows = await db.all(
      `SELECT a.*, d.name AS department_name,
              aue.first_name AS author_first, aue.last_name AS author_last,
              (SELECT COUNT(*) FROM announcement_reads r WHERE r.announcement_id = a.id) AS read_count,
              (SELECT COUNT(*) FROM users u WHERE u.is_active = 1) AS audience_size,
              EXISTS(SELECT 1 FROM announcement_reads r WHERE r.announcement_id = a.id AND r.user_id = ?) AS is_read
       FROM announcements a
       LEFT JOIN departments d ON d.id = a.department_id
       LEFT JOIN users au ON au.id = a.author_id
       LEFT JOIN employees aue ON aue.id = au.employee_id
       WHERE ${audience} AND (a.expires_at IS NULL OR a.expires_at >= ?)
       ORDER BY a.is_pinned DESC, a.published_at DESC LIMIT 60`,
      params
    );
    res.json(
      rows.map((r) => ({
        ...camelize(r),
        authorName: r.author_first ? `${r.author_first} ${r.author_last}` : 'People Team',
        isRead: !!r.is_read,
      }))
    );
  })
);

const annSchema = z.object({
  title: z.string().trim().min(3, 'Title is required').max(120),
  body: z.string().trim().min(10, 'Write at least a short message').max(4000),
  category: z.enum(['general', 'policy', 'event', 'celebration', 'urgent', 'payroll']).optional(),
  audience: z.enum(['all', 'department', 'managers']).optional(),
  departmentId: z.coerce.number().int().positive().optional().nullable(),
  priority: z.enum(['normal', 'high']).optional(),
  isPinned: z.boolean().optional(),
  expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

router.post(
  '/',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const data = validate(annSchema, req.body);
    if (data.audience === 'department' && !data.departmentId) {
      throw new ApiError(422, 'Select the department this announcement is for.', [{ field: 'departmentId', message: 'Department required' }]);
    }
    const ts = nowIso();
    const info = await db.run(
      `INSERT INTO announcements (title, body, category, audience, department_id, priority, is_pinned, author_id, expires_at, published_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.title,
        data.body,
        data.category ?? 'general',
        data.audience ?? 'all',
        data.audience === 'department' ? data.departmentId : null,
        data.priority ?? 'normal',
        data.isPinned ? 1 : 0,
        req.user.id,
        data.expiresAt ?? null,
        ts,
        ts,
      ]
    );
    const id = Number(info.lastInsertRowid);
    if (data.audience === 'all') {
      for (const u of await db.all('SELECT id FROM users WHERE is_active = 1 AND id != ?', [req.user.id])) {
        await notify(u.id, { title: 'New announcement', body: data.title, kind: 'announcement', link: '/announcements' });
      }
    } else if (data.audience === 'department') {
      for (const u of await db.all(
        'SELECT u.id FROM users u JOIN employees e ON e.id = u.employee_id WHERE e.department_id = ? AND u.is_active = 1 AND u.id != ?',
        [data.departmentId, req.user.id]
      )) {
        await notify(u.id, { title: 'New department announcement', body: data.title, kind: 'announcement', link: '/announcements' });
      }
    } else {
      await notifyRole('department_manager', { title: 'New manager announcement', body: data.title, kind: 'announcement', link: '/announcements' });
    }
    await writeAudit({ actor: req.user, action: 'announcement_published', entity: 'announcement', entityId: id, summary: `Published "${data.title}"`, ip: ipOf(req) });
    res.status(201).json({ id });
  })
);

router.patch(
  '/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = validate(annSchema.partial(), req.body);
    const existing = await db.get('SELECT * FROM announcements WHERE id = ?', [id]);
    if (!existing) throw new ApiError(404, 'Announcement not found.');
    await db.run(
      `UPDATE announcements SET title = ?, body = ?, category = ?, audience = ?, department_id = ?, priority = ?, is_pinned = ?, expires_at = ? WHERE id = ?`,
      [
        data.title ?? existing.title,
        data.body ?? existing.body,
        data.category ?? existing.category,
        data.audience ?? existing.audience,
        data.departmentId === undefined ? existing.department_id : data.departmentId,
        data.priority ?? existing.priority,
        data.isPinned === undefined ? existing.is_pinned : data.isPinned ? 1 : 0,
        data.expiresAt === undefined ? existing.expires_at : data.expiresAt,
        id,
      ]
    );
    await writeAudit({ actor: req.user, action: 'announcement_updated', entity: 'announcement', entityId: id, summary: `Updated "${existing.title}"`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM announcements WHERE id = ?', [id]);
    if (!existing) throw new ApiError(404, 'Announcement not found.');
    await db.run('DELETE FROM announcements WHERE id = ?', [id]);
    await writeAudit({ actor: req.user, action: 'announcement_deleted', entity: 'announcement', entityId: id, summary: `Deleted "${existing.title}"`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await db.run('INSERT IGNORE INTO announcement_reads (announcement_id, user_id, read_at) VALUES (?, ?, ?)', [id, req.user.id, nowIso()]);
    res.json({ ok: true });
  })
);

export default router;
