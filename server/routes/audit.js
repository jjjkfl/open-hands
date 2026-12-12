import express from 'express';
import { db, camelize } from '../db.js';
import { asyncHandler, paginate, requireRole, ROLES } from '../lib/util.js';

const router = express.Router();

router.get(
  '/',
  requireRole(ROLES.SUPER_ADMIN),
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = paginate(req, 25, 100);
    const where = ['1=1'];
    const params = [];
    if (req.query.action && req.query.action !== 'all') {
      where.push('action = ?');
      params.push(req.query.action);
    }
    if (req.query.entity && req.query.entity !== 'all') {
      where.push('entity = ?');
      params.push(req.query.entity);
    }
    if (req.query.actorId) {
      where.push('actor_id = ?');
      params.push(Number(req.query.actorId));
    }
    if (req.query.from) {
      where.push('created_at >= ?');
      params.push(`${req.query.from} 00:00:00`);
    }
    if (req.query.to) {
      where.push('created_at <= ?');
      params.push(`${req.query.to} 23:59:59`);
    }
    if (req.query.search) {
      where.push('(summary LIKE ? OR actor_name LIKE ?)');
      params.push(`%${req.query.search}%`, `%${req.query.search}%`);
    }
    const whereSql = where.join(' AND ');
    const total = (await db.get(`SELECT COUNT(*) AS c FROM audit_logs WHERE ${whereSql}`, params)).c;
    const rows = await db.all(
      `SELECT * FROM audit_logs WHERE ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    const actions = (await db.all('SELECT DISTINCT action FROM audit_logs ORDER BY action')).map((r) => r.action);
    const entities = (await db.all('SELECT DISTINCT entity FROM audit_logs ORDER BY entity')).map((r) => r.entity);
    res.json({
      data: rows.map((r) => ({ ...camelize(r), meta: r.meta ? JSON.parse(r.meta) : null })),
      actions,
      entities,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  })
);

export default router;
