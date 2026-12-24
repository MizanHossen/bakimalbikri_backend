import { pool } from './connection.js';

export async function migrateAccountTypesAndSettings() {
  console.log('Migrating account types and platform_settings...');

  const userCols = [
    ['account_type', "ENUM('personal', 'shop') DEFAULT 'personal' AFTER role_id"],
    ['shop_name', 'VARCHAR(160) NULL AFTER account_type'],
    ['shop_address', 'TEXT NULL AFTER shop_name'],
    ['shop_category', 'VARCHAR(120) NULL AFTER shop_address'],
    ['trade_license', 'VARCHAR(80) NULL AFTER shop_category'],
  ];

  for (const [colName, colDef] of userCols) {
    const [existing] = await pool.query(`SHOW COLUMNS FROM users LIKE '${colName}'`);
    if (existing.length === 0) {
      await pool.query(`ALTER TABLE users ADD COLUMN ${colName} ${colDef}`);
    }
  }

  const settingCols = [
    ['personal_commission_percent', 'DECIMAL(5,2) DEFAULT 2.00'],
    ['shop_commission_percent', 'DECIMAL(5,2) DEFAULT 5.00'],
    ['lead_unlock_fee_bdt', 'INT DEFAULT 20'],
    ['featured_listing_fee_bdt', 'INT DEFAULT 100'],
    ['shop_monthly_fee_bdt', 'INT DEFAULT 500'],
  ];

  for (const [colName, colDef] of settingCols) {
    const [existing] = await pool.query(`SHOW COLUMNS FROM platform_settings LIKE '${colName}'`);
    if (existing.length === 0) {
      await pool.query(`ALTER TABLE platform_settings ADD COLUMN ${colName} ${colDef}`);
    }
  }

  await pool.query('INSERT IGNORE INTO platform_settings (id) VALUES (1)');

  console.log('Account types & platform_settings migration completed.');
}

if (process.argv[1] && process.argv[1].endsWith('migrate-account-types.js')) {
  migrateAccountTypesAndSettings()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
