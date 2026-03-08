require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool, query } = require('./index');

async function seed() {
  try {
    console.log('Seeding database...');

    const rounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    const adminHash = await bcrypt.hash('Admin@123456', rounds);
    const operatorHash = await bcrypt.hash('Operator@123456', rounds);

    // Seed operators
    await query(`
      INSERT INTO operators (email, password_hash, full_name, role)
      VALUES
        ('admin@example.com', $1, 'System Admin', 'admin'),
        ('operator@example.com', $2, 'KYB Operator', 'operator')
      ON CONFLICT (email) DO NOTHING
    `, [adminHash, operatorHash]);

    // Seed sample merchants
    await query(`
      INSERT INTO merchants (name, category, city, contact_email, contact_phone, address, registration_number, status)
      VALUES
        ('Casablanca Café', 'Food & Beverage', 'Casablanca', 'cafe@example.com', '+212600000001', '10 Bd Mohamed V, Casablanca', 'RC-2024-001', 'pending_kyb'),
        ('Rabat Pharmacy', 'Healthcare', 'Rabat', 'pharmacy@example.com', '+212600000002', '5 Av Hassan II, Rabat', 'RC-2024-002', 'active'),
        ('Marrakech Boutique', 'Retail', 'Marrakech', 'boutique@example.com', '+212600000003', '3 Derb Dabachi, Marrakech', 'RC-2024-003', 'suspended')
      ON CONFLICT DO NOTHING
    `);

    console.log('✅ Seed complete.');
    console.log('\nTest credentials:');
    console.log('  Admin:    admin@example.com    / Admin@123456');
    console.log('  Operator: operator@example.com / Operator@123456');
  } catch (err) {
    console.error('Seed failed:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

seed();
