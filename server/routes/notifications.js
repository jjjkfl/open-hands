import express from 'express';
import { db, camelize, nowIso } from '../db.js';
import { asyncHandler, ApiError } from '../lib/util.js';

const router = express.Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = Math.min(100, Number(req.query.limit) || 40);
    const unreadOnly = req.query.unread === '1';
    const rows = await db.all(
      `SELECT * FROM notifications WHERE user_id = ? ${unreadOnly ? 'AND read_at IS NULL' : ''}
       ORDER BY created_at DESC, id DESC LIMIT ?`,
      [req.user.id, limit]
    );
    const unread = (await db.get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id])).c;
    res.json({ data: rows.map(camelize), unread });
  })
);

router.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await db.get('SELECT id FROM notifications WHERE id = ? AND user_id = ?', [id, req.user.id]);
    if (!row) throw new ApiError(404, 'Notification not found.');
    await db.run('UPDATE notifications SET read_at = ? WHERE id = ?', [nowIso(), id]);
    res.json({ ok: true });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [nowIso(), req.user.id]);
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await db.run('DELETE FROM notifications WHERE id = ? AND user_id = ?', [Number(req.params.id), req.user.id]);
    res.json({ ok: true });
  })
);

export default router;
