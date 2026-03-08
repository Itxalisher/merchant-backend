require('dotenv').config();
const authService = require('../src/services/authService');
const pool = require('../src/db/pool');

(async () => {
  try {
    const admin = await authService.createOperator(
      'admin@example.com',
      'Admin123!',
      'System Administrator',
      'admin'
    );
    console.log('Admin created:', admin.email);
  } catch (err) {
    if (err.code === '23505') {
      console.log('Admin already exists.');
    } else {
      console.error('Error:', err.message);
    }
  } finally {
    await pool.end();
  }
})();
