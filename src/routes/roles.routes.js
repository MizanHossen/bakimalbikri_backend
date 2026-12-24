import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../infrastructure/database/connection.js';
import { ALL_PERMISSION_KEYS } from '../infrastructure/database/migrate-roles.js';
import { requireAdmin, requireAuth } from '../middleware/auth.middleware.js';

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.get('/admin/permissions', (_req, res) => {
  return res.json({ data: ALL_PERMISSION_KEYS });
});

router.get('/admin/roles', async (_req, res, next) => {
  try {
    const [roles] = await pool.query('SELECT * FROM roles ORDER BY is_system DESC, name ASC');
    const [perms] = await pool.query('SELECT * FROM role_permissions');
    const permMap = new Map();
    for (const p of perms) {
      if (!permMap.has(p.role_id)) permMap.set(p.role_id, []);
      permMap.get(p.role_id).push(p.permission_key);
    }
    const data = roles.map((r) => ({
      ...r,
      permissions: permMap.get(r.id) || [],
    }));
    return res.json({ data });
  } catch (err) {
    return next(err);
  }
});

router.post('/admin/roles', async (req, res, next) => {
  try {
    const { name, slug, description = '', is_staff = true, permissions = [] } = req.body;
    if (!name || !slug) {
      return res.status(400).json({ error: 'name and slug are required' });
    }
    const id = `role_${uuidv4().slice(0, 8)}`;
    await pool.query(
      'INSERT INTO roles (id, slug, name, description, is_staff, is_system) VALUES (?, ?, ?, ?, ?, 0)',
      [id, slug, name, description, is_staff ? 1 : 0]
    );
    for (const key of permissions) {
      if (ALL_PERMISSION_KEYS.includes(key)) {
        await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_key) VALUES (?, ?)', [
          id,
          key,
        ]);
      }
    }
    return res.status(201).json({ id, name, slug, permissions });
  } catch (err) {
    return next(err);
  }
});

router.put('/admin/roles/:id', async (req, res, next) => {
  try {
    const { name, description, is_staff, permissions } = req.body;
    await pool.query(
      'UPDATE roles SET name = COALESCE(?, name), description = COALESCE(?, description), is_staff = COALESCE(?, is_staff) WHERE id = ?',
      [name ?? null, description ?? null, is_staff !== undefined ? (is_staff ? 1 : 0) : null, req.params.id]
    );
    if (Array.isArray(permissions)) {
      await pool.query('DELETE FROM role_permissions WHERE role_id = ?', [req.params.id]);
      for (const key of permissions) {
        if (ALL_PERMISSION_KEYS.includes(key)) {
          await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_key) VALUES (?, ?)', [
            req.params.id,
            key,
          ]);
        }
      }
    }
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

router.delete('/admin/roles/:id', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT is_system FROM roles WHERE id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Role not found' });
    if (rows[0].is_system) return res.status(400).json({ error: 'System roles cannot be deleted' });
    await pool.query('DELETE FROM roles WHERE id = ?', [req.params.id]);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/admin/users', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.name, u.phone_or_email, u.role, u.role_id, u.account_type,
              u.shop_name, u.shop_address, u.shop_category, u.trade_license,
              u.is_verified, u.is_blocked, u.verification_status, u.rating, u.reviews_count, u.created_at,
              r.name AS role_name, r.slug AS role_slug
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       ORDER BY u.created_at DESC`
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.patch('/admin/users/:id/role', async (req, res, next) => {
  try {
    const { roleId } = req.body;
    const [roles] = await pool.query('SELECT id, slug, is_staff FROM roles WHERE id = ?', [roleId]);
    if (roles.length === 0) return res.status(404).json({ error: 'Role not found' });
    const legacyRole = roles[0].is_staff ? 'admin' : 'user';
    await pool.query('UPDATE users SET role_id = ?, role = ? WHERE id = ?', [
      roleId,
      legacyRole,
      req.params.id,
    ]);
    return res.json({ updated: true, roleId, role: legacyRole });
  } catch (err) {
    return next(err);
  }
});

router.patch('/admin/users/:id/block', async (req, res, next) => {
  try {
    const { blocked = true } = req.body;
    await pool.query('UPDATE users SET is_blocked = ? WHERE id = ?', [blocked ? 1 : 0, req.params.id]);
    return res.json({ updated: true, isBlocked: Boolean(blocked) });
  } catch (err) {
    return next(err);
  }
});

export default router;
