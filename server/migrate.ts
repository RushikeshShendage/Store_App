import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { pool } from './db/pool.js'

const schemaPath = fileURLToPath(new URL('./db/schema.sql', import.meta.url))

try {
  const schema = await readFile(schemaPath, 'utf8')
  for (const statement of schema.split(';').map((part) => part.trim()).filter(Boolean)) {
    await pool.query(statement)
  }
  console.log('MySQL schema is up to date.')
} finally {
  await pool.end()
}