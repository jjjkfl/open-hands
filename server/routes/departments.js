import express from 'express';
import { z } from 'zod';
import { db, camelize, writeAudit, nowIso } from '../db.js';
import { ApiError, asyncHandler, validate, requireRole, ROLES, ipOf } from '../lib/util.js';

const router = express.Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const rows = await db.all(
      `SELECT d.*, h.first_name AS head_first, h.last_name AS head_last, h.emp_code AS head_code,
              (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id AND e.status != 'terminated') AS headcount,
              (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id AND e.status != 'terminated' AND e.work_mode = 'remote') AS remote_count
       FROM departments d LEFT JOIN employees h ON h.id = d.head_employee_id
       ORDER BY d.name`
    );
    res.json(
      rows.map((r) => ({
        ...camelize(r),
        headName: r.head_first ? `${r.head_first} ${r.head_last}` : null,
      }))
    );
  })
);

const deptSchema = z.object({
  name: z.string().trim().min(2, 'Department name is required').max(80),
  code: z.string().trim().min(2, 'Code is required').max(12).transform((v) => v.toUpperCase()),
  description: z.string().trim().max(500).optional().nullable(),
  headEmployeeId: z.coerce.number().int().positive().optional().nullable(),
  parentId: z.coerce.number().int().positive().optional().nullable(),
  isActive: z.boolean().optional(),
});

router.post(
  '/',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const data = validate(deptSchema, req.body);
    if (await db.get('SELECT id FROM departments WHERE LOWER(name) = LOWER(?)', [data.name])) {
      throw new ApiError(409, 'A department with this name already exists.', [{ field: 'name', message: 'Duplicate name' }]);
    }
    if (await db.get('SELECT id FROM departments WHERE code = ?', [data.code])) {
      throw new ApiError(409, 'A department with this code already exists.', [{ field: 'code', message: 'Duplicate code' }]);
    }
    const info = await db.run(
      'INSERT INTO departments (name, code, description, head_employee_id, parent_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [data.name, data.code, data.description ?? null, data.headEmployeeId ?? null, data.parentId ?? null, nowIso()]
    );
    await writeAudit({ actor: req.user, action: 'department_created', entity: 'department', entityId: Number(info.lastInsertRowid), summary: `Created department ${data.name}`, ip: ipOf(req) });
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  })
);

router.patch(
  '/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = validate(deptSchema.partial(), req.body);
    const existing = await db.get('SELECT * FROM departments WHERE id = ?', [id]);
    if (!existing) throw new ApiError(404, 'Department not found.');
    if (data.name && (await db.get('SELECT id FROM departments WHERE LOWER(name) = LOWER(?) AND id != ?', [data.name, id]))) {
      throw new ApiError(409, 'A department with this name already exists.', [{ field: 'name', message: 'Duplicate name' }]);
    }
    if (data.parentId === id) throw new ApiError(422, 'A department cannot be its own parent.');
    const map = {
      name: data.name,
      code: data.code,
      description: data.description,
      head_employee_id: data.headEmployeeId,
      parent_id: data.parentId,
      is_active: data.isActive === undefined ? undefined : data.isActive ? 1 : 0,
    };
    const keys = Object.keys(map).filter((k) => map[k] !== undefined);
    if (keys.length) {
      await db.run(
        `UPDATE departments SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
        [...keys.map((k) => map[k]), id]
      );
    }
    await writeAudit({ actor: req.user, action: 'department_updated', entity: 'department', entityId: id, summary: `Updated department ${existing.name}`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const dept = await db.get('SELECT * FROM departments WHERE id = ?', [id]);
    if (!dept) throw new ApiError(404, 'Department not found.');
    const count = (await db.get("SELECT COUNT(*) AS c FROM employees WHERE department_id = ? AND status != 'terminated'", [id])).c;
    if (count > 0) throw new ApiError(409, `Move the ${count} employee${count > 1 ? 's' : ''} in this department before deleting it.`);
    await db.run('DELETE FROM departments WHERE id = ?', [id]);
    await writeAudit({ actor: req.user, action: 'department_deleted', entity: 'department', entityId: id, summary: `Deleted department ${dept.name}`, ip: ipOf(req) });
    res.json({ ok: true });
  })
);

router.get(
  '/designations',
  asyncHandler(async (req, res) => {
    const rows = await db.all(
      `SELECT des.*, d.name AS department_name, (SELECT COUNT(*) FROM employees e WHERE e.designation_id = des.id AND e.status != 'terminated') AS headcount
       FROM designations des LEFT JOIN departments d ON d.id = des.department_id ORDER BY des.title`
    );
    res.json(rows.map(camelize));
  })
);

const desSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(80),
  level: z.string().trim().max(40).optional().nullable(),
  departmentId: z.coerce.number().int().positive().optional().nullable(),
});

router.post(
  '/designations',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const data = validate(desSchema, req.body);
    const info = await db.run(
      'INSERT INTO designations (title, level, department_id) VALUES (?, ?, ?)',
      [data.title, data.level ?? null, data.departmentId ?? null]
    );
    await writeAudit({ actor: req.user, action: 'designation_created', entity: 'designation', entityId: Number(info.lastInsertRowid), summary: `Created designation ${data.title}`, ip: ipOf(req) });
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  })
);

router.patch(
  '/designations/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const data = validate(desSchema.partial(), req.body);
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM designations WHERE id = ?', [id]);
    if (!existing) throw new ApiError(404, 'Designation not found.');
    await db.run('UPDATE designations SET title = ?, level = ?, department_id = ? WHERE id = ?', [
      data.title ?? existing.title,
      data.level === undefined ? existing.level : data.level,
      data.departmentId === undefined ? existing.department_id : data.departmentId,
      id,
    ]);
    res.json({ ok: true });
  })
);

router.delete(
  '/designations/:id',
  requireRole(ROLES.SUPER_ADMIN, ROLES.HR_MANAGER),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const count = (await db.get("SELECT COUNT(*) AS c FROM employees WHERE designation_id = ? AND status != 'terminated'", [id])).c;
    if (count > 0) throw new ApiError(409, 'This designation is assigned to employees. Reassign them first.');
    await db.run('DELETE FROM designations WHERE id = ?', [id]);
    res.json({ ok: true });
  })
);

export default router;
