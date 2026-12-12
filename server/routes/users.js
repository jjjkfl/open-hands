import express from 'express';
import { z } from 'zod';
import { db, camelize, writeAudit } from '../db.js';
import { ApiError, asyncHandler, validate, requireRole, ROLES, ipOf } from '../lib/util.js';

const router = express.Router();

router.get(
  '/',
  requireRole(ROLES.SUPER_ADMIN),
  asyncHandler(async (req, res) => {
    const rows = await db.all(
      `SELECT u.id, u.email, u.role, u.is_active, u.last_login_at, u.must_change_password, u.created_at,
              e.id AS employee_id, e.first_name, e.last_name, e.emp_code, e.avatar_color, d.name AS department_name
       FROM users u LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       ORDER BY CASE u.role WHEN 'super_admin' THEN 0 WHEN 'hr_manager' THEN 1 WHEN 'department_manager' THEN 2 ELSE 3 END, e.first_name`
    );
    res.json(
      rows.map((r) => ({
        ...camelize(r),
        name: r.first_name ? `${r.first_name} ${r.last_name}` : r.email,
      }))
    );
  })
);

router.patch(
  '/:id',
  requireRole(ROLES.SUPER_ADMIN),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      role: z.enum(['super_admin', 'hr_manager', 'department_manager', 'employee']).optional(),
      isActive: z.boolean().optional(),
    });
    const data = validate(schema, req.body);
    const user = await db.get('SELECT * FROM users WHERE id = ?', [id]);
    if (!user) throw new ApiError(404, 'User account not found.');
    if (id === req.user.id && data.isActive === false) throw new ApiError(422, 'You cannot deactivate your own account.');
    if (id === req.user.id && data.role && data.role !== ROLES.SUPER_ADMIN) {
      throw new ApiError(422, 'You cannot remove your own Super Administrator role.');
    }
    if (data.role && data.role !== ROLES.SUPER_ADMIN && user.role === ROLES.SUPER_ADMIN) {
      const remaining = (await db.get("SELECT COUNT(*) AS c FROM users WHERE role = 'super_admin' AND is_active = 1 AND id != ?", [id])).c;
      if (!remaining) throw new ApiError(422, 'At least one active Super Administrator is required.');
    }
    if (data.isActive === false && user.role === ROLES.SUPER_ADMIN) {
      const remaining = (await db.get("SELECT COUNT(*) AS c FROM users WHERE role = 'super_admin' AND is_active = 1 AND id != ?", [id])).c;
      if (!remaining) throw new ApiError(422, 'At least one active Super Administrator is required.');
    }
    await db.run('UPDATE users SET role = ?, is_active = ?, token_version = token_version + ? WHERE id = ?', [
      data.role ?? user.role,
      data.isActive === undefined ? user.is_active : data.isActive ? 1 : 0,
      data.isActive === false ? 1 : 0,
      id,
    ]);
    await writeAudit({
      actor: req.user,
      action: 'user_updated',
      entity: 'user',
      entityId: id,
      summary: `Updated account ${user.email}${data.role ? ` → ${data.role}` : ''}${data.isActive === false ? ' (deactivated)' : ''}`,
      ip: ipOf(req),
    });
    res.json({ ok: true });
  })
);

export default router;
