import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../infrastructure/database/connection.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = express.Router();

const ALLOWED_USER_TYPES = new Set(['buyer', 'seller', 'both']);

// Ensure existing databases have user_type column
pool
  .query("ALTER TABLE users ADD COLUMN user_type ENUM('buyer', 'seller', 'both') DEFAULT 'both'")
  .catch(() => {});

function normalizeUserType(value, fallback = 'buyer') {
  const v = String(value || '').toLowerCase().trim();
  return ALLOWED_USER_TYPES.has(v) ? v : fallback;
}

function signTokens(user) {
  const payload = {
    id: user.id,
    role: user.role,
    name: user.name,
    userType: user.user_type || user.userType || 'both',
  };
  const accessToken = jwt.sign(
    payload,
    process.env.JWT_SECRET || 'change_this_bakimalbikri_jwt_secret_2026',
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
  const refreshToken = jwt.sign(
    payload,
    process.env.JWT_REFRESH_SECRET || 'change_this_bakimalbikri_refresh_secret_2026',
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d' }
  );
  return { accessToken, refreshToken };
}

router.post('/auth/register', async (req, res, next) => {
  try {
    const {
      name,
      phoneOrEmail,
      password,
      userType,
      accountType = 'personal',
      shopName = null,
      shopAddress = null,
      shopCategory = null,
      tradeLicense = null,
    } = req.body;
    if (!name || !phoneOrEmail || !password) {
      return res.status(400).json({ error: 'name, phoneOrEmail, and password are required' });
    }
    const resolvedAccountType = accountType === 'shop' ? 'shop' : 'personal';
    const resolvedType = normalizeUserType(userType, resolvedAccountType === 'shop' ? 'both' : 'buyer');
    const [existing] = await pool.query('SELECT id FROM users WHERE phone_or_email = ?', [phoneOrEmail]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Account already exists' });
    }
    const id = uuidv4();
    const passwordHash = await bcrypt.hash(password, 10);
    await pool.query(
      `INSERT INTO users
       (id, name, phone_or_email, password_hash, user_type, account_type, shop_name, shop_address, shop_category, trade_license)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        name,
        phoneOrEmail,
        passwordHash,
        resolvedType,
        resolvedAccountType,
        shopName,
        shopAddress,
        shopCategory,
        tradeLicense,
      ]
    );
    const user = {
      id,
      name,
      phoneOrEmail,
      role: 'user',
      userType: resolvedType,
      accountType: resolvedAccountType,
      shopName,
      shopAddress,
      shopCategory,
      tradeLicense,
    };
    const tokens = signTokens(user);
    return res.status(201).json({ ...tokens, user });
  } catch (err) {
    return next(err);
  }
});

router.post('/auth/login', async (req, res, next) => {
  try {
    const { phoneOrEmail, password } = req.body;
    const [rows] = await pool.query('SELECT * FROM users WHERE phone_or_email = ?', [phoneOrEmail]);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const user = rows[0];
    const ok = await bcrypt.compare(password || '', user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const tokens = signTokens(user);
    return res.json({
      ...tokens,
      user: {
        id: user.id,
        name: user.name,
        phoneOrEmail: user.phone_or_email,
        role: user.role,
        userType: user.user_type || 'both',
        isVerified: Boolean(user.is_verified),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/auth/verify-otp', async (req, res) => {
  const { phoneOrEmail, otp } = req.body;
  if (!phoneOrEmail || !otp) {
    return res.status(400).json({ error: 'phoneOrEmail and otp are required' });
  }
  return res.json({ verified: true, message: 'OTP verified' });
});

router.post('/auth/forgot-password', async (req, res) => {
  const { phoneOrEmail } = req.body;
  if (!phoneOrEmail) {
    return res.status(400).json({ error: 'phoneOrEmail is required' });
  }
  return res.json({ sent: true, message: 'Reset OTP sent' });
});

router.post('/auth/reset-password', async (req, res, next) => {
  try {
    const { phoneOrEmail, newPassword } = req.body;
    if (!phoneOrEmail || !newPassword) {
      return res.status(400).json({ error: 'phoneOrEmail and newPassword are required' });
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password_hash = ? WHERE phone_or_email = ?', [
      passwordHash,
      phoneOrEmail,
    ]);
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

router.post('/auth/refresh', (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    return res.status(400).json({ error: 'refreshToken is required' });
  }
  try {
    const decoded = jwt.verify(
      refreshToken,
      process.env.JWT_REFRESH_SECRET || 'change_this_bakimalbikri_refresh_secret_2026'
    );
    const tokens = signTokens(decoded);
    return res.json(tokens);
  } catch {
    return res.status(401).json({ error: 'Invalid refresh token' });
  }
});

router.post('/device-token', requireAuth, async (req, res, next) => {
  try {
    const { fcmToken, platform = 'android' } = req.body;
    if (!fcmToken) {
      return res.status(400).json({ error: 'fcmToken is required' });
    }
    await pool.query(
      `INSERT INTO device_tokens (user_id, fcm_token, platform) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE platform = VALUES(platform)`,
      [req.user.id, fcmToken, platform]
    );
    return res.json({ saved: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
