import bcrypt from 'bcryptjs';
import { pool } from './connection.js';

async function seedDb() {
  console.log('Seeding BakiMalBikri TiDB/MySQL database...');

  const categories = [
    ['Bricks', 'ইট', 'brickWall'],
    ['Steel rods', 'রড', 'menu'],
    ['Cement', 'সিমেন্ট', 'package'],
    ['Sand', 'বালি', 'shovel'],
    ['Tiles', 'টাইলস', 'grid2x2'],
    ['Paint', 'রং', 'paintRoller'],
    ['Doors', 'দরজা', 'doorOpen'],
  ];

  for (const [name, nameBn, iconKey] of categories) {
    await pool.query(
      'INSERT IGNORE INTO categories (name, name_bn, icon_key) VALUES (?, ?, ?)',
      [name, nameBn, iconKey]
    );
  }

  const passwordHash = await bcrypt.hash('12345678', 10);
  const users = [
    ['usr-admin', 'Admin User', 'admin@bakimalbikri.com', passwordHash, 'admin', 1, 'approved', 5.0, 0],
    ['usr-1', 'Ariful Islam', '+8801712345678', passwordHash, 'user', 1, 'approved', 4.8, 19],
    ['usr-2', 'Kamrul Hasan', '+8801819223344', passwordHash, 'user', 1, 'approved', 4.9, 31],
    ['usr-3', 'Md. Mizan Hossen', '+8801711000111', passwordHash, 'user', 0, 'none', 4.9, 12],
  ];

  for (const u of users) {
    await pool.query(
      `INSERT IGNORE INTO users (id, name, phone_or_email, password_hash, role, is_verified, verification_status, rating, reviews_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      u
    );
  }

  const listings = [
    [
      'lst-1',
      'usr-1',
      'First class bricks',
      'Bricks',
      'Unused',
      9500,
      'per 1,000 pcs',
      '3,500 pieces left',
      'Mirpur 10',
      23.8069,
      90.3687,
      1,
      'Leftover 1st class kiln bricks from our Mirpur 10 residential site.',
      'assets/images/bricks.png',
    ],
    [
      'lst-2',
      'usr-2',
      'BSRM steel rods 12mm',
      'Steel rods',
      'Unused',
      82,
      'per kg',
      '640 kg left',
      'Pallabi',
      23.8261,
      90.3665,
      1,
      'Original BSRM Xtreme 500W 12mm deformed bars, stored under shed.',
      'assets/images/steel_rods.png',
    ],
  ];

  for (const l of listings) {
    await pool.query(
      `INSERT IGNORE INTO listings
       (id, seller_id, title, category, condition_type, price, unit_label, quantity_left, area, lat, lng, delivery_available, description, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      l
    );
  }

  console.log('Seed completed successfully.');
  await pool.end();
}

seedDb().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
