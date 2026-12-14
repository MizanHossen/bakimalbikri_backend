import { pool } from './connection.js';

export const ALL_PERMISSION_KEYS = [
  'panel.access',
  'dashboard.view',
  'users.view',
  'users.edit',
  'users.block',
  'users.change_role',
  'verifications.view',
  'verifications.review',
  'listings.view',
  'listings.moderate',
  'reports.view',
  'reports.resolve',
  'orders.view',
  'orders.manage',
  'reviews.view',
  'reviews.delete',
  'categories.view',
  'categories.manage',
  'statistics.view',
  'roles.view',
  'roles.manage',
  'settings.view',
  'settings.edit',
];

const DEFAULT_ROLES = [
  {
    id: 'role_super_admin',
    slug: 'super_admin',
    name: 'Super Admin',
    description: 'Full unrestricted access to every module and role configuration.',
    is_staff: 1,
    is_system: 1,
    permissions: ALL_PERMISSION_KEYS,
  },
  {
    id: 'role_admin',
    slug: 'admin',
    name: 'Admin',
    description: 'Operations admin with access to users, listings, verifications, and orders.',
    is_staff: 1,
    is_system: 1,
    permissions: [
      'panel.access',
      'dashboard.view',
      'users.view',
      'users.edit',
      'users.block',
      'verifications.view',
      'verifications.review',
      'listings.view',
      'listings.moderate',
      'reports.view',
      'reports.resolve',
      'orders.view',
      'orders.manage',
      'reviews.view',
      'categories.view',
      'categories.manage',
      'statistics.view',
      'settings.view',
    ],
  },
  {
    id: 'role_moderator',
    slug: 'moderator',
    name: 'Moderator',
    description: 'Can review verification requests, moderate listings, and resolve reports.',
    is_staff: 1,
    is_system: 1,
    permissions: [
      'panel.access',
      'dashboard.view',
      'users.view',
      'verifications.view',
      'verifications.review',
      'listings.view',
      'listings.moderate',
      'reports.view',
      'reports.resolve',
      'reviews.view',
    ],
  },
  {
    id: 'role_user',
    slug: 'user',
    name: 'User',
    description: 'Standard mobile app buyer and seller.',
    is_staff: 0,
    is_system: 1,
    permissions: [],
  },
];

export async function migrateRoles() {
  console.log('Migrating roles and permissions tables...');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS roles (
      id VARCHAR(36) PRIMARY KEY,
      slug VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(100) NOT NULL,
      description TEXT NULL,
      is_staff TINYINT(1) DEFAULT 0,
      is_system TINYINT(1) DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id VARCHAR(36) NOT NULL,
      permission_key VARCHAR(80) NOT NULL,
      PRIMARY KEY (role_id, permission_key),
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
    )
  `);

  const [cols] = await pool.query("SHOW COLUMNS FROM users LIKE 'role_id'");
  if (cols.length === 0) {
    await pool.query("ALTER TABLE users ADD COLUMN role_id VARCHAR(36) NULL AFTER role");
  }

  const [blockedCols] = await pool.query("SHOW COLUMNS FROM users LIKE 'is_blocked'");
  if (blockedCols.length === 0) {
    await pool.query("ALTER TABLE users ADD COLUMN is_blocked TINYINT(1) DEFAULT 0 AFTER is_verified");
  }

  for (const r of DEFAULT_ROLES) {
    await pool.query(
      `INSERT INTO roles (id, slug, name, description, is_staff, is_system)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description)`,
      [r.id, r.slug, r.name, r.description, r.is_staff, r.is_system]
    );

    for (const perm of r.permissions) {
      await pool.query(
        'INSERT IGNORE INTO role_permissions (role_id, permission_key) VALUES (?, ?)',
        [r.id, perm]
      );
    }
  }

  await pool.query("UPDATE users SET role_id = 'role_super_admin' WHERE role = 'admin' AND role_id IS NULL");
  await pool.query("UPDATE users SET role_id = 'role_user' WHERE role = 'user' AND role_id IS NULL");

  console.log('Roles migration completed successfully.');
}

if (process.argv[1] && process.argv[1].endsWith('migrate-roles.js')) {
  migrateRoles()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Role migration failed:', err);
      process.exit(1);
    });
}
