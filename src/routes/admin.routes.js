import express from 'express';
import { pool } from '../infrastructure/database/connection.js';
import { requireAdmin, requireAuth } from '../middleware/auth.middleware.js';

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.get('/admin/stats', async (_req, res, next) => {
  try {
    const [[{ totalUsers }]] = await pool.query('SELECT COUNT(*) AS totalUsers FROM users');
    const [[{ activeListings }]] = await pool.query(
      "SELECT COUNT(*) AS activeListings FROM listings WHERE status = 'Active'"
    );
    const [[{ totalOrders }]] = await pool.query('SELECT COUNT(*) AS totalOrders FROM orders');
    return res.json({ totalUsers, activeListings, totalOrders });
  } catch (err) {
    return next(err);
  }
});

router.get('/admin/verifications', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, name, phone_or_email, nid_number, verification_status FROM users WHERE verification_status = 'pending'"
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.patch('/admin/verifications/:id', async (req, res, next) => {
  try {
    const { status } = req.body; // 'approved' | 'rejected'
    const isVerified = status === 'approved' ? 1 : 0;
    await pool.query(
      'UPDATE users SET verification_status = ?, is_verified = ? WHERE id = ?',
      [status, isVerified, req.params.id]
    );
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/admin/reports', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT r.*, l.title AS listing_title
       FROM reports r
       JOIN listings l ON l.id = r.listing_id
       ORDER BY r.created_at DESC`
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.patch('/admin/listings/:id/moderate', async (req, res, next) => {
  try {
    const { status = 'Hidden' } = req.body;
    await pool.query('UPDATE listings SET status = ? WHERE id = ?', [status, req.params.id]);
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
