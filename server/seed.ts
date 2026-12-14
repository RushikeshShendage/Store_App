import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { pool } from './db/pool.js'

const email = (process.env.SEED_ADMIN_EMAIL ?? 'admin@storewise.local').toLowerCase()
const password = process.env.SEED_ADMIN_PASSWORD ?? 'AdminPass!23'
const name = process.env.SEED_ADMIN_NAME ?? 'Store Platform Administrator'

try {
  const hash = await bcrypt.hash(password, 12)
  await pool.query(
    `INSERT INTO users (id, name, email, address, password_hash, role)
     VALUES (?, ?, ?, 'Platform administration', ?, 'SYSTEM_ADMIN')
     ON DUPLICATE KEY UPDATE email = VALUES(email)`,
    [randomUUID(), name, email, hash],
  )
  console.log(`Administrator ready: ${email}`)
} finally {
  await pool.end()
}