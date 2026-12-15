import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../infrastructure/database/connection.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = express.Router();

router.post('/orders', requireAuth, async (req, res, next) => {
  try {
    const [userRows] = await pool.query('SELECT user_type FROM users WHERE id = ?', [req.user.id]);
    const userType = userRows[0]?.user_type || req.user.userType || 'both';
    if (userType === 'seller') {
      return res.status(403).json({
        error: 'Only buyer accounts can send buy requests. Switch your account type to Buyer or Both.',
      });
    }

    const { listingId, quantity = 1, offerPrice, fulfillmentType = 'Pickup', deliveryAddress = '', note = '' } =
      req.body;
    const [rows] = await pool.query('SELECT seller_id, price FROM listings WHERE id = ?', [listingId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Listing not found' });

    const id = `ORD-${uuidv4().slice(0, 6).toUpperCase()}`;
    await pool.query(
      `INSERT INTO orders (id, listing_id, buyer_id, seller_id, quantity, offer_price, fulfillment_type, delivery_address, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        listingId,
        req.user.id,
        rows[0].seller_id,
        Number(quantity),
        Number(offerPrice || rows[0].price),
        fulfillmentType,
        deliveryAddress,
        note,
      ]
    );
    return res.status(201).json({ id, status: 'Pending' });
  } catch (err) {
    return next(err);
  }
});

router.get('/orders', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT o.*, l.title AS listing_title, l.image_url, u.name AS seller_name
       FROM orders o
       JOIN listings l ON l.id = o.listing_id
       JOIN users u ON u.id = o.seller_id
       WHERE o.buyer_id = ?
       ORDER BY o.created_at DESC`,
      [req.user.id]
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/orders/incoming', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT o.*, l.title AS listing_title, l.image_url, u.name AS buyer_name
       FROM orders o
       JOIN listings l ON l.id = o.listing_id
       JOIN users u ON u.id = o.buyer_id
       WHERE o.seller_id = ?
       ORDER BY o.created_at DESC`,
      [req.user.id]
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.patch('/orders/:id/status', requireAuth, async (req, res, next) => {
  try {
    const { status, counterPrice = null } = req.body;
    await pool.query(
      'UPDATE orders SET status = ?, counter_price = ? WHERE id = ? AND (buyer_id = ? OR seller_id = ?)',
      [status, counterPrice, req.params.id, req.user.id, req.user.id]
    );
    return res.json({ updated: true, status });
  } catch (err) {
    return next(err);
  }
});

router.post('/reviews', requireAuth, async (req, res, next) => {
  try {
    const { orderId, sellerId, rating, comment = '' } = req.body;
    const id = uuidv4();
    await pool.query(
      'INSERT INTO reviews (id, order_id, reviewer_id, seller_id, rating, comment) VALUES (?, ?, ?, ?, ?, ?)',
      [id, orderId, req.user.id, sellerId, Number(rating), comment]
    );
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

export default router;
