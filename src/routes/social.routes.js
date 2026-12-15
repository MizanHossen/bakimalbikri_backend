import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../infrastructure/database/connection.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = express.Router();

router.get('/chats', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT c.*, l.title AS listing_title
       FROM chat_threads c
       LEFT JOIN listings l ON l.id = c.listing_id
       WHERE c.buyer_id = ? OR c.seller_id = ?
       ORDER BY c.updated_at DESC`,
      [req.user.id, req.user.id]
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/chats/:threadId/messages', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM chat_messages WHERE thread_id = ? ORDER BY created_at ASC',
      [req.params.threadId]
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/chats/:threadId/messages', requireAuth, async (req, res, next) => {
  try {
    const { text } = req.body;
    const id = uuidv4();
    await pool.query(
      'INSERT INTO chat_messages (id, thread_id, sender_id, text) VALUES (?, ?, ?, ?)',
      [id, req.params.threadId, req.user.id, text]
    );
    await pool.query('UPDATE chat_threads SET last_message = ? WHERE id = ?', [
      text,
      req.params.threadId,
    ]);
    return res.status(201).json({ id, text });
  } catch (err) {
    return next(err);
  }
});

router.get('/notifications', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.patch('/notifications/read-all', requireAuth, async (req, res, next) => {
  try {
    await pool.query('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

router.post('/reports', requireAuth, async (req, res, next) => {
  try {
    const { listingId, reason, details = '' } = req.body;
    const id = uuidv4();
    await pool.query(
      'INSERT INTO reports (id, listing_id, reporter_id, reason, details) VALUES (?, ?, ?, ?, ?)',
      [id, listingId, req.user.id, reason, details]
    );
    return res.status(201).json({ id, submitted: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/users/me', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, phone_or_email, user_type, bio, language, is_verified, verification_status, rating, reviews_count FROM users WHERE id = ?',
      [req.user.id]
    );
    return res.json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.patch('/users/me', requireAuth, async (req, res, next) => {
  try {
    const { name, bio, language, userType } = req.body;
    const allowed = ['buyer', 'seller', 'both'];
    const validUserType = allowed.includes(String(userType || '').toLowerCase())
      ? String(userType).toLowerCase()
      : null;
    await pool.query(
      'UPDATE users SET name = COALESCE(?, name), bio = COALESCE(?, bio), language = COALESCE(?, language), user_type = COALESCE(?, user_type) WHERE id = ?',
      [name ?? null, bio ?? null, language ?? null, validUserType, req.user.id]
    );
    return res.json({ updated: true, ...(validUserType ? { userType: validUserType } : {}) });
  } catch (err) {
    return next(err);
  }
});

router.post('/users/verification', requireAuth, async (req, res, next) => {
  try {
    const { documentNumber } = req.body;
    await pool.query(
      "UPDATE users SET nid_number = ?, verification_status = 'pending' WHERE id = ?",
      [documentNumber, req.user.id]
    );
    return res.json({ submitted: true, status: 'pending' });
  } catch (err) {
    return next(err);
  }
});

export default router;
