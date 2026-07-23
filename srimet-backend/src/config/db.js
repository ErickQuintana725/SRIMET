const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME     || 'srimet',
  user:     process.env.DB_USER     || 'postgres',
  password: String(process.env.DB_PASSWORD),
});

pool.connect()
  .then(() => console.log('✅ Conectado a PostgreSQL - SRIMET'))
  .catch(err => console.error('❌ Error conectando a PostgreSQL:', err.message));

module.exports = pool;