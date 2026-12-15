import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../infrastructure/database/connection.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = express.Router();

// Ensure platform_settings, wallet columns, and wallet_transactions exist
(async () => {
  const stmts = [
    `CREATE TABLE IF NOT EXISTS platform_settings (
      id TINYINT PRIMARY KEY DEFAULT 1,
      service_fee_enabled TINYINT(1) DEFAULT 0,
      service_fee_percent DECIMAL(5,2) DEFAULT 2.00,
      fee_bearer ENUM('buyer', 'seller') DEFAULT 'buyer',
      sslcommerz_enabled TINYINT(1) DEFAULT 1,
      cash_enabled TINYINT(1) DEFAULT 1,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`,
    'INSERT IGNORE INTO platform_settings (id) VALUES (1)',
    'ALTER TABLE users ADD COLUMN wallet_balance DECIMAL(12,2) DEFAULT 0.00',
    'ALTER TABLE users ADD COLUMN wallet_due DECIMAL(12,2) DEFAULT 0.00',
    "ALTER TABLE orders ADD COLUMN payment_method ENUM('cash', 'sslcommerz') DEFAULT 'cash'",
    "ALTER TABLE orders ADD COLUMN payment_status ENUM('unpaid', 'paid', 'due') DEFAULT 'unpaid'",
    'ALTER TABLE orders ADD COLUMN service_fee DECIMAL(10,2) DEFAULT 0.00',
    'ALTER TABLE orders ADD COLUMN total_amount DECIMAL(10,2) DEFAULT 0.00',
    `CREATE TABLE IF NOT EXISTS wallet_transactions (
      id VARCHAR(36) PRIMARY KEY,
      user_id VARCHAR(36) NOT NULL,
      order_id VARCHAR(36) NULL,
      type ENUM('credit', 'debit', 'due', 'due_paid') NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      payment_method VARCHAR(30) DEFAULT 'sslcommerz',
      description VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
  ];
  for (const sql of stmts) {
    await pool.query(sql).catch(() => {});
  }
})();

async function getPlatformSettings() {
  const [rows] = await pool.query('SELECT * FROM platform_settings WHERE id = 1');
  const s = rows[0] || {};
  return {
    serviceFeeEnabled: Boolean(s.service_fee_enabled),
    serviceFeePercent: Number(s.service_fee_percent ?? 2),
    feeBearer: s.fee_bearer || 'buyer',
    sslcommerzEnabled: s.sslcommerz_enabled !== 0,
    cashEnabled: s.cash_enabled !== 0,
  };
}

router.get('/settings/public', async (_req, res, next) => {
  try {
    const settings = await getPlatformSettings();
    return res.json(settings);
  } catch (err) {
    return next(err);
  }
});

router.post('/orders', requireAuth, async (req, res, next) => {
  try {
    const [userRows] = await pool.query('SELECT user_type FROM users WHERE id = ?', [req.user.id]);
    const userType = userRows[0]?.user_type || req.user.userType || 'both';
    if (userType === 'seller') {
      return res.status(403).json({
        error: 'Only buyer accounts can send buy requests. Switch your account type to Buyer or Both.',
      });
    }

    const {
      listingId,
      quantity = 1,
      offerPrice,
      fulfillmentType = 'Pickup',
      deliveryAddress = '',
      note = '',
      paymentMethod = 'cash',
    } = req.body;
    const [rows] = await pool.query('SELECT seller_id, price FROM listings WHERE id = ?', [listingId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Listing not found' });

    const settings = await getPlatformSettings();
    const subtotal = Number(offerPrice || rows[0].price);
    const serviceFee = settings.serviceFeeEnabled
      ? Math.round((subtotal * settings.serviceFeePercent) / 100 * 100) / 100
      : 0;
    const totalAmount = settings.feeBearer === 'buyer' ? subtotal + serviceFee : subtotal;
    const method = paymentMethod === 'sslcommerz' ? 'sslcommerz' : 'cash';
    const paymentStatus = method === 'sslcommerz' ? 'paid' : serviceFee > 0 ? 'due' : 'unpaid';

    const id = `ORD-${uuidv4().slice(0, 6).toUpperCase()}`;
    await pool.query(
      `INSERT INTO orders (id, listing_id, buyer_id, seller_id, quantity, offer_price, fulfillment_type, delivery_address, note, payment_method, payment_status, service_fee, total_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        listingId,
        req.user.id,
        rows[0].seller_id,
        Number(quantity),
        subtotal,
        fulfillmentType,
        deliveryAddress,
        note,
        method,
        paymentStatus,
        serviceFee,
        totalAmount,
      ]
    );
    return res.status(201).json({
      id,
      status: 'Pending',
      subtotal,
      serviceFee,
      totalAmount,
      paymentMethod: method,
      paymentStatus,
    });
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
    const [existingRows] = await pool.query(
      'SELECT * FROM orders WHERE id = ? AND (buyer_id = ? OR seller_id = ?)',
      [req.params.id, req.user.id, req.user.id]
    );
    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Order not found' });
    }

    await pool.query(
      'UPDATE orders SET status = ?, counter_price = ? WHERE id = ? AND (buyer_id = ? OR seller_id = ?)',
      [status, counterPrice, req.params.id, req.user.id, req.user.id]
    );

    // Settle wallet when transitioning to Completed for the first time
    if (status === 'Completed' && existing.status !== 'Completed') {
      const fee = Number(existing.service_fee || 0);
      const subtotal = Number(existing.offer_price || 0);
      if (existing.payment_method === 'sslcommerz') {
        const settings = await getPlatformSettings();
        const sellerCredit =
          settings.feeBearer === 'seller' ? Math.max(0, subtotal - fee) : subtotal;
        await pool.query(
          'UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?',
          [sellerCredit, existing.seller_id]
        );
        await pool.query(
          `INSERT INTO wallet_transactions (id, user_id, order_id, type, amount, payment_method, description)
           VALUES (?, ?, ?, 'credit', ?, 'sslcommerz', ?)`,
          [
            uuidv4(),
            existing.seller_id,
            existing.id,
            sellerCredit,
            `Order ${existing.id} settled via SSLCommerz`,
          ]
        );
      } else if (existing.payment_method === 'cash' && fee > 0) {
        const settings = await getPlatformSettings();
        const dueUserId =
          settings.feeBearer === 'seller' ? existing.seller_id : existing.buyer_id;
        await pool.query(
          'UPDATE users SET wallet_due = wallet_due + ? WHERE id = ?',
          [fee, dueUserId]
        );
        await pool.query(
          `INSERT INTO wallet_transactions (id, user_id, order_id, type, amount, payment_method, description)
           VALUES (?, ?, ?, 'due', ?, 'cash', ?)`,
          [
            uuidv4(),
            dueUserId,
            existing.id,
            fee,
            `Service fee due for cash order ${existing.id}`,
          ]
        );
      }
    }

    return res.json({ updated: true, status });
  } catch (err) {
    return next(err);
  }
});

router.get('/wallet/me', requireAuth, async (req, res, next) => {
  try {
    const [userRows] = await pool.query(
      'SELECT wallet_balance, wallet_due FROM users WHERE id = ?',
      [req.user.id]
    );
    const [txRows] = await pool.query(
      'SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
      [req.user.id]
    );
    const u = userRows[0] || {};
    return res.json({
      walletBalance: Number(u.wallet_balance || 0),
      walletDue: Number(u.wallet_due || 0),
      transactions: txRows,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/wallet/pay-due', requireAuth, async (req, res, next) => {
  try {
    const [userRows] = await pool.query(
      'SELECT wallet_due FROM users WHERE id = ?',
      [req.user.id]
    );
    const due = Number(userRows[0]?.wallet_due || 0);
    if (due <= 0) {
      return res.json({ paid: false, message: 'No due amount' });
    }
    await pool.query('UPDATE users SET wallet_due = 0 WHERE id = ?', [req.user.id]);
    await pool.query(
      `INSERT INTO wallet_transactions (id, user_id, order_id, type, amount, payment_method, description)
       VALUES (?, ?, NULL, 'due_paid', ?, 'sslcommerz', ?)`,
      [uuidv4(), req.user.id, due, 'Due settled via SSLCommerz']
    );
    return res.json({ paid: true, amount: due });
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
