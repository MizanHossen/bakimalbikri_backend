import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../infrastructure/database/connection.js';
import {
  sendChatPushNotification,
  syncChatMessageToFirestore,
  syncChatThreadToFirestore,
} from '../infrastructure/firebase/firebaseAdmin.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = express.Router();

router.get('/chats', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT c.*,
              l.title AS listing_title,
              CASE WHEN c.buyer_id = ? THEN s.name ELSE b.name END AS peer_name
       FROM chat_threads c
       LEFT JOIN listings l ON l.id = c.listing_id
       JOIN users b ON b.id = c.buyer_id
       JOIN users s ON s.id = c.seller_id
       WHERE c.buyer_id = ? OR c.seller_id = ?
       ORDER BY c.updated_at DESC`,
      [req.user.id, req.user.id, req.user.id]
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/chats', requireAuth, async (req, res, next) => {
  try {
    const { listingId = null, sellerId } = req.body;
    if (!sellerId) {
      return res.status(400).json({ error: 'sellerId is required' });
    }
    const [existing] = await pool.query(
      `SELECT c.*, l.title AS listing_title,
              b.name AS buyer_name,
              s.name AS seller_name,
              s.name AS peer_name
       FROM chat_threads c
       LEFT JOIN listings l ON l.id = c.listing_id
       JOIN users b ON b.id = c.buyer_id
       JOIN users s ON s.id = c.seller_id
       WHERE c.buyer_id = ? AND c.seller_id = ? AND (c.listing_id = ? OR (? IS NULL AND c.listing_id IS NULL))
       LIMIT 1`,
      [req.user.id, sellerId, listingId, listingId]
    );
    if (existing.length > 0) {
      await syncChatThreadToFirestore(existing[0]);
      return res.json({ data: existing[0] });
    }

    const id = `cht-${uuidv4().slice(0, 8)}`;
    await pool.query(
      'INSERT INTO chat_threads (id, listing_id, buyer_id, seller_id, last_message) VALUES (?, ?, ?, ?, ?)',
      [id, listingId, req.user.id, sellerId, '']
    );
    const [created] = await pool.query(
      `SELECT c.*, l.title AS listing_title,
              b.name AS buyer_name,
              s.name AS seller_name,
              s.name AS peer_name
       FROM chat_threads c
       LEFT JOIN listings l ON l.id = c.listing_id
       JOIN users b ON b.id = c.buyer_id
       JOIN users s ON s.id = c.seller_id
       WHERE c.id = ?`,
      [id]
    );
    await syncChatThreadToFirestore(created[0]);
    return res.status(201).json({ data: created[0] });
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
    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: 'text is required' });
    }
    const [threads] = await pool.query(
      `SELECT c.id, c.listing_id, c.buyer_id, c.seller_id,
              l.title AS listing_title,
              sender.name AS sender_name
       FROM chat_threads c
       LEFT JOIN listings l ON l.id = c.listing_id
       LEFT JOIN users sender ON sender.id = ?
       WHERE c.id = ?`,
      [req.user.id, req.params.threadId]
    );
    if (threads.length === 0) {
      return res.status(404).json({ error: 'Chat thread not found' });
    }
    const thread = threads[0];
    const id = uuidv4();
    await pool.query(
      'INSERT INTO chat_messages (id, thread_id, sender_id, text) VALUES (?, ?, ?, ?)',
      [id, req.params.threadId, req.user.id, text]
    );
    await pool.query('UPDATE chat_threads SET last_message = ? WHERE id = ?', [
      text,
      req.params.threadId,
    ]);

    const recipientId =
      String(thread.buyer_id) === String(req.user.id)
        ? thread.seller_id
        : thread.buyer_id;

    await Promise.all([
      syncChatMessageToFirestore({
        thread,
        messageId: id,
        senderId: req.user.id,
        text,
      }),
      sendChatPushNotification({
        recipientId,
        senderName: thread.sender_name || 'New message',
        text,
        threadId: req.params.threadId,
      }),
    ]);

    return res.status(201).json({ id, text });
  } catch (err) {
    return next(err);
  }
});

router.post('/chats/notify', requireAuth, async (req, res, next) => {
  try {
    const { recipientId, senderName, text, threadId } = req.body;
    if (!recipientId || !text) {
      return res.status(400).json({ error: 'recipientId and text are required' });
    }
    const title = `New message from ${senderName || req.user.name || 'User'}`;
    const notifId = uuidv4();
    await pool.query(
      'INSERT INTO notifications (id, user_id, title, body) VALUES (?, ?, ?, ?)',
      [notifId, recipientId, title, text]
    );
    await sendChatPushNotification({
      recipientId,
      senderName: senderName || req.user.name || 'User',
      text,
      threadId: threadId || '',
    });
    return res.json({ notified: true });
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

router.post('/users/upgrade-shop', requireAuth, async (req, res, next) => {
  try {
    const { shopName, shopAddress, shopCategory = 'General Hardware', tradeLicense = '' } = req.body;
    if (!shopName || !shopAddress) {
      return res.status(400).json({ error: 'shopName and shopAddress are required' });
    }
    await pool.query(
      `UPDATE users
       SET account_type = 'shop', shop_name = ?, shop_address = ?, shop_category = ?, trade_license = ?
       WHERE id = ?`,
      [shopName, shopAddress, shopCategory, tradeLicense, req.user.id]
    );
    return res.json({ updated: true, accountType: 'shop', shopName });
  } catch (err) {
    return next(err);
  }
});

export default router;
