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

router.get('/admin/settings', async (_req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM platform_settings WHERE id = 1');
    const s = rows[0] || {};
    return res.json({
      serviceFeeEnabled: Boolean(s.service_fee_enabled),
      serviceFeePercent: Number(s.service_fee_percent ?? 2),
      feeBearer: s.fee_bearer || 'buyer',
      sslcommerzEnabled: s.sslcommerz_enabled !== 0,
      cashEnabled: s.cash_enabled !== 0,
      personalCommissionPercent: Number(s.personal_commission_percent ?? 2),
      shopCommissionPercent: Number(s.shop_commission_percent ?? 5),
      leadUnlockFeeBdt: Number(s.lead_unlock_fee_bdt ?? 20),
      featuredListingFeeBdt: Number(s.featured_listing_fee_bdt ?? 100),
      shopMonthlyFeeBdt: Number(s.shop_monthly_fee_bdt ?? 500),
    });
  } catch (err) {
    return next(err);
  }
});

router.put('/admin/settings', async (req, res, next) => {
  try {
    const {
      serviceFeeEnabled = false,
      serviceFeePercent = 2,
      feeBearer = 'buyer',
      sslcommerzEnabled = true,
      cashEnabled = true,
      personalCommissionPercent = 2,
      shopCommissionPercent = 5,
      leadUnlockFeeBdt = 20,
      featuredListingFeeBdt = 100,
      shopMonthlyFeeBdt = 500,
    } = req.body;
    const validBearer = feeBearer === 'seller' ? 'seller' : 'buyer';
    const pct = Math.max(0, Math.min(50, Number(serviceFeePercent) || 0));
    const personalPct = Math.max(0, Math.min(50, Number(personalCommissionPercent) || 0));
    const shopPct = Math.max(0, Math.min(50, Number(shopCommissionPercent) || 0));
    const leadFee = Math.max(0, Number(leadUnlockFeeBdt) || 0);
    const boostFee = Math.max(0, Number(featuredListingFeeBdt) || 0);
    const monthlyFee = Math.max(0, Number(shopMonthlyFeeBdt) || 0);

    await pool.query(
      `UPDATE platform_settings
       SET service_fee_enabled = ?, service_fee_percent = ?, fee_bearer = ?,
           sslcommerz_enabled = ?, cash_enabled = ?,
           personal_commission_percent = ?, shop_commission_percent = ?,
           lead_unlock_fee_bdt = ?, featured_listing_fee_bdt = ?, shop_monthly_fee_bdt = ?
       WHERE id = 1`,
      [
        serviceFeeEnabled ? 1 : 0,
        pct,
        validBearer,
        sslcommerzEnabled ? 1 : 0,
        cashEnabled ? 1 : 0,
        personalPct,
        shopPct,
        leadFee,
        boostFee,
        monthlyFee,
      ]
    );
    return res.json({
      updated: true,
      serviceFeeEnabled: Boolean(serviceFeeEnabled),
      serviceFeePercent: pct,
      feeBearer: validBearer,
      sslcommerzEnabled: Boolean(sslcommerzEnabled),
      cashEnabled: Boolean(cashEnabled),
      personalCommissionPercent: personalPct,
      shopCommissionPercent: shopPct,
      leadUnlockFeeBdt: leadFee,
      featuredListingFeeBdt: boostFee,
      shopMonthlyFeeBdt: monthlyFee,
    });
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

router.get('/admin/settings', async (_req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM platform_settings WHERE id = 1');
    const s = rows[0] || {};
    return res.json({
      serviceFeeEnabled: Boolean(s.service_fee_enabled),
      serviceFeePercent: Number(s.service_fee_percent ?? 2),
      feeBearer: s.fee_bearer || 'buyer',
      sslcommerzEnabled: s.sslcommerz_enabled !== 0,
      cashEnabled: s.cash_enabled !== 0,
      personalCommissionPercent: Number(s.personal_commission_percent ?? 2),
      shopCommissionPercent: Number(s.shop_commission_percent ?? 5),
      leadUnlockFeeBdt: Number(s.lead_unlock_fee_bdt ?? 20),
      featuredListingFeeBdt: Number(s.featured_listing_fee_bdt ?? 100),
      shopMonthlyFeeBdt: Number(s.shop_monthly_fee_bdt ?? 500),
    });
  } catch (err) {
    return next(err);
  }
});

router.put('/admin/settings', async (req, res, next) => {
  try {
    const {
      serviceFeeEnabled = false,
      serviceFeePercent = 2,
      feeBearer = 'buyer',
      sslcommerzEnabled = true,
      cashEnabled = true,
      personalCommissionPercent = 2,
      shopCommissionPercent = 5,
      leadUnlockFeeBdt = 20,
      featuredListingFeeBdt = 100,
      shopMonthlyFeeBdt = 500,
    } = req.body;
    const validBearer = feeBearer === 'seller' ? 'seller' : 'buyer';
    const pct = Math.max(0, Math.min(50, Number(serviceFeePercent) || 0));
    const personalPct = Math.max(0, Math.min(50, Number(personalCommissionPercent) || 0));
    const shopPct = Math.max(0, Math.min(50, Number(shopCommissionPercent) || 0));
    const leadFee = Math.max(0, Number(leadUnlockFeeBdt) || 0);
    const boostFee = Math.max(0, Number(featuredListingFeeBdt) || 0);
    const monthlyFee = Math.max(0, Number(shopMonthlyFeeBdt) || 0);

    await pool.query(
      `UPDATE platform_settings
       SET service_fee_enabled = ?, service_fee_percent = ?, fee_bearer = ?,
           sslcommerz_enabled = ?, cash_enabled = ?,
           personal_commission_percent = ?, shop_commission_percent = ?,
           lead_unlock_fee_bdt = ?, featured_listing_fee_bdt = ?, shop_monthly_fee_bdt = ?
       WHERE id = 1`,
      [
        serviceFeeEnabled ? 1 : 0,
        pct,
        validBearer,
        sslcommerzEnabled ? 1 : 0,
        cashEnabled ? 1 : 0,
        personalPct,
        shopPct,
        leadFee,
        boostFee,
        monthlyFee,
      ]
    );
    return res.json({
      updated: true,
      serviceFeeEnabled: Boolean(serviceFeeEnabled),
      serviceFeePercent: pct,
      feeBearer: validBearer,
      sslcommerzEnabled: Boolean(sslcommerzEnabled),
      cashEnabled: Boolean(cashEnabled),
      personalCommissionPercent: personalPct,
      shopCommissionPercent: shopPct,
      leadUnlockFeeBdt: leadFee,
      featuredListingFeeBdt: boostFee,
      shopMonthlyFeeBdt: monthlyFee,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/admin/listings', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT l.*, u.name AS seller_name
       FROM listings l
       JOIN users u ON u.id = l.seller_id
       ORDER BY l.created_at DESC`
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/admin/orders', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT o.*, l.title AS listing_title, b.name AS buyer_name, s.name AS seller_name
       FROM orders o
       JOIN listings l ON l.id = o.listing_id
       JOIN users b ON b.id = o.buyer_id
       JOIN users s ON s.id = o.seller_id
       ORDER BY o.created_at DESC`
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/admin/reviews', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT r.*, u.name AS reviewer_name, s.name AS seller_name
       FROM reviews r
       JOIN users u ON u.id = r.reviewer_id
       JOIN users s ON s.id = r.seller_id
       ORDER BY r.created_at DESC`
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/admin/categories', async (req, res, next) => {
  try {
    const { name, nameBn = '', iconKey = 'package' } = req.body;
    if (!name) return res.status(400).json({ error: 'name is required' });
    await pool.query('INSERT INTO categories (name, name_bn, icon_key) VALUES (?, ?, ?)', [
      name,
      nameBn || name,
      iconKey,
    ]);
    return res.status(201).json({ created: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
