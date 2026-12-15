import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../infrastructure/database/connection.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = express.Router();

router.get('/categories', async (_req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM categories ORDER BY id ASC');
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/listings', async (req, res, next) => {
  try {
    const { q = '', category = '', condition = '', deliveryOnly, sort = 'nearest' } = req.query;
    const where = ["l.status = 'Active'"];
    const params = [];

    if (q) {
      where.push('(l.title LIKE ? OR l.category LIKE ? OR l.area LIKE ?)');
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (category && category !== 'All') {
      where.push('l.category = ?');
      params.push(category);
    }
    if (condition && condition !== 'All') {
      where.push('l.condition_type = ?');
      params.push(condition);
    }
    if (deliveryOnly === 'true') {
      where.push('l.delivery_available = 1');
    }

    let orderBy = 'l.created_at DESC';
    if (sort === 'price_asc') orderBy = 'l.price ASC';
    if (sort === 'price_desc') orderBy = 'l.price DESC';

    const [rows] = await pool.query(
      `SELECT l.*, u.name AS seller_name, u.is_verified AS seller_verified,
              u.rating AS seller_rating, u.reviews_count AS seller_reviews_count
       FROM listings l
       JOIN users u ON u.id = l.seller_id
       WHERE ${where.join(' AND ')}
       ORDER BY ${orderBy}`,
      params
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/listings/saved', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT l.* FROM saved_listings s
       JOIN listings l ON l.id = s.listing_id
       WHERE s.user_id = ?`,
      [req.user.id]
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/listings/me', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM listings WHERE seller_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/listings/:id', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT l.*, u.name AS seller_name, u.phone_or_email AS seller_phone,
              u.is_verified AS seller_verified, u.rating AS seller_rating, u.reviews_count AS seller_reviews_count
       FROM listings l
       JOIN users u ON u.id = l.seller_id
       WHERE l.id = ?`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Listing not found' });
    return res.json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.get('/listings/:id/compare', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT id, title, price, unit_label FROM listings WHERE id = ?', [
      req.params.id,
    ]);
    if (rows.length === 0) return res.status(404).json({ error: 'Listing not found' });
    const listing = rows[0];
    const marketPrice = Math.round(listing.price * 1.25);
    return res.json({
      listingPrice: listing.price,
      marketPrice,
      savings: marketPrice - listing.price,
      unitLabel: listing.unit_label,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/listings', requireAuth, async (req, res, next) => {
  try {
    const [userRows] = await pool.query('SELECT user_type FROM users WHERE id = ?', [req.user.id]);
    const userType = userRows[0]?.user_type || req.user.userType || 'both';
    if (userType === 'buyer') {
      return res.status(403).json({
        error: 'Only seller accounts can post listings. Switch your account type to Seller or Both.',
      });
    }

    const {
      title,
      category,
      condition = 'Unused',
      price,
      unitLabel = 'per unit',
      quantityLeft,
      area,
      lat = null,
      lng = null,
      deliveryAvailable = true,
      description = '',
      imageUrl = '',
    } = req.body;

    if (!title || !category || !price || !quantityLeft || !area) {
      return res.status(400).json({ error: 'Missing required listing fields' });
    }

    const id = `lst-${uuidv4().slice(0, 8)}`;
    await pool.query(
      `INSERT INTO listings
       (id, seller_id, title, category, condition_type, price, unit_label, quantity_left, area, lat, lng, delivery_available, description, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user.id,
        title,
        category,
        condition,
        Number(price),
        unitLabel,
        quantityLeft,
        area,
        lat,
        lng,
        deliveryAvailable ? 1 : 0,
        description,
        imageUrl,
      ]
    );
    return res.status(201).json({ id, message: 'Listing created' });
  } catch (err) {
    return next(err);
  }
});

router.patch('/listings/:id/sold', requireAuth, async (req, res, next) => {
  try {
    await pool.query("UPDATE listings SET status = 'Sold' WHERE id = ? AND seller_id = ?", [
      req.params.id,
      req.user.id,
    ]);
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

router.delete('/listings/:id', requireAuth, async (req, res, next) => {
  try {
    await pool.query('DELETE FROM listings WHERE id = ? AND seller_id = ?', [
      req.params.id,
      req.user.id,
    ]);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

router.post('/listings/:id/save', requireAuth, async (req, res, next) => {
  try {
    const [exists] = await pool.query(
      'SELECT 1 FROM saved_listings WHERE user_id = ? AND listing_id = ?',
      [req.user.id, req.params.id]
    );
    if (exists.length > 0) {
      await pool.query('DELETE FROM saved_listings WHERE user_id = ? AND listing_id = ?', [
        req.user.id,
        req.params.id,
      ]);
      return res.json({ saved: false });
    }
    await pool.query('INSERT INTO saved_listings (user_id, listing_id) VALUES (?, ?)', [
      req.user.id,
      req.params.id,
    ]);
    return res.json({ saved: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
