import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import express from 'express'
import cors from 'cors'
import bcrypt from 'bcryptjs'
import type { ResultSetHeader, RowDataPacket } from 'mysql2'
import { z } from 'zod'
import { pool } from './db/pool.js'
import { requireAuth, requireRole, signToken, type Role } from './lib/auth.js'
import { emailSchema, passwordSchema, registrationSchema, storeCreateSchema, userCreateSchema } from './lib/validation.js'

const app = express()
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(',') ?? true }))
app.use(express.json({ limit: '1mb' }))

async function select<T extends RowDataPacket>(sql: string, values: unknown[] = []): Promise<T[]> {
  const [rows] = await pool.execute<T[]>(sql, values as (string | number | null)[])
  return rows
}

async function execute(sql: string, values: unknown[] = []): Promise<ResultSetHeader> {
  const [result] = await pool.execute<ResultSetHeader>(sql, values as (string | number | null)[])
  return result
}

function parseOrRespond<T>(schema: z.ZodType<T>, body: unknown, response: express.Response): T | null {
  const result = schema.safeParse(body)
  if (!result.success) {
    response.status(400).json({ error: 'Please check the submitted fields', details: result.error.flatten().fieldErrors })
    return null
  }
  return result.data
}

function asyncRoute(handler: express.RequestHandler): express.RequestHandler {
  return (request, response, next) => Promise.resolve(handler(request, response, next)).catch(next)
}

function isDuplicate(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY'
}

app.get('/api/health', (_request, response) => response.json({ status: 'ok' }))

app.post('/api/auth/register', asyncRoute(async (request, response) => {
  const input = parseOrRespond(registrationSchema, request.body, response)
  if (!input) return
  const id = randomUUID()
  const hash = await bcrypt.hash(input.password, 12)
  try {
    await execute(
      `INSERT INTO users (id, name, email, address, password_hash, role)
       VALUES (?, ?, ?, ?, ?, 'NORMAL_USER')`,
      [id, input.name, input.email, input.address, hash],
    )
    const user = { id, name: input.name, email: input.email, address: input.address, role: 'NORMAL_USER' as const }
    response.status(201).json({ user, token: signToken({ id, email: input.email, role: user.role }) })
  } catch (error) {
    if (isDuplicate(error)) return response.status(409).json({ error: 'An account with this email already exists' })
    throw error
  }
}))

app.post('/api/auth/login', asyncRoute(async (request, response) => {
  const schema = z.object({ email: emailSchema, password: z.string().min(1) })
  const input = parseOrRespond(schema, request.body, response)
  if (!input) return
  const [account] = await select<RowDataPacket & { id: string; name: string; email: string; address: string; role: Role; password_hash: string }>(
    'SELECT id, name, email, address, role, password_hash FROM users WHERE email = ?',
    [input.email],
  )
  if (!account || !(await bcrypt.compare(input.password, account.password_hash))) {
    return response.status(401).json({ error: 'Email or password is incorrect' })
  }
  const user = { id: account.id, email: account.email, role: account.role }
  response.json({ user: { id: account.id, name: account.name, email: account.email, address: account.address, role: account.role }, token: signToken(user) })
}))

app.get('/api/auth/me', requireAuth, asyncRoute(async (request, response) => {
  const [user] = await select<RowDataPacket & { id: string; name: string; email: string; address: string; role: Role }>(
    'SELECT id, name, email, address, role FROM users WHERE id = ?',
    [request.user!.id],
  )
  if (!user) return response.status(404).json({ error: 'Account no longer exists' })
  response.json({ user })
}))

app.patch('/api/auth/password', requireAuth, asyncRoute(async (request, response) => {
  const input = parseOrRespond(z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }), request.body, response)
  if (!input) return
  const [account] = await select<RowDataPacket & { password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [request.user!.id])
  if (!account || !(await bcrypt.compare(input.currentPassword, account.password_hash))) {
    return response.status(400).json({ error: 'Current password is incorrect' })
  }
  await execute('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [await bcrypt.hash(input.newPassword, 12), request.user!.id])
  response.json({ message: 'Password updated' })
}))

app.get('/api/stores', requireAuth, asyncRoute(async (request, response) => {
  const search = typeof request.query.search === 'string' ? `%${request.query.search}%` : '%'
  const sortBy = typeof request.query.sortBy === 'string' ? request.query.sortBy : 'name'
  const sortOrder = request.query.sortOrder === 'desc' ? 'DESC' : 'ASC'
  const sortColumns: Record<string, string> = { name: 's.name', rating: 'average_rating' }
  const orderColumn = sortColumns[sortBy] ?? 's.name'
  const stores = await select(
    `SELECT s.id, s.name, s.email, s.address,
       CAST(COALESCE(AVG(r.score), 0) AS DOUBLE) AS average_rating,
       CAST(COUNT(r.id) AS UNSIGNED) AS rating_count,
       mine.score AS my_rating
     FROM stores s
     LEFT JOIN ratings r ON r.store_id = s.id
     LEFT JOIN ratings mine ON mine.store_id = s.id AND mine.user_id = ?
    WHERE s.name LIKE ? OR s.address LIKE ?
     GROUP BY s.id, mine.score
    ORDER BY ${orderColumn} ${sortOrder}`,
    [request.user!.id, search, search],
  )
  response.json({ stores })
}))

app.put('/api/stores/:storeId/rating', requireAuth, requireRole('NORMAL_USER'), asyncRoute(async (request, response) => {
  const input = parseOrRespond(z.object({ score: z.coerce.number().int().min(1).max(5) }), request.body, response)
  if (!input) return
  const [store] = await select('SELECT id FROM stores WHERE id = ?', [request.params.storeId])
  if (!store) return response.status(404).json({ error: 'Store not found' })
  const id = randomUUID()
  await execute(
    `INSERT INTO ratings (id, user_id, store_id, score)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE score = VALUES(score), updated_at = CURRENT_TIMESTAMP`,
    [id, request.user!.id, request.params.storeId, input.score],
  )
  const [rating] = await select('SELECT id, score, created_at, updated_at FROM ratings WHERE user_id = ? AND store_id = ?', [request.user!.id, request.params.storeId])
  response.json({ rating })
}))

app.get('/api/admin/summary', requireAuth, requireRole('SYSTEM_ADMIN'), asyncRoute(async (_request, response) => {
  const [summary] = await select(
    `SELECT (SELECT CAST(count(*) AS UNSIGNED) FROM users) AS users,
      (SELECT CAST(count(*) AS UNSIGNED) FROM stores) AS stores,
      (SELECT CAST(count(*) AS UNSIGNED) FROM ratings) AS ratings`,
  )
  response.json({ summary })
}))

app.get('/api/admin/users', requireAuth, requireRole('SYSTEM_ADMIN'), asyncRoute(async (request, response) => {
  const role = typeof request.query.role === 'string' ? request.query.role : ''
  const search = typeof request.query.search === 'string' ? `%${request.query.search}%` : '%'
  const sortBy = typeof request.query.sortBy === 'string' ? request.query.sortBy : 'name'
  const sortOrder = request.query.sortOrder === 'desc' ? 'DESC' : 'ASC'
  const sortColumns: Record<string, string> = { name: 'u.name', email: 'u.email', address: 'u.address', role: 'u.role' }
  const orderColumn = sortColumns[sortBy] ?? 'u.name'
  const roleFilter = role ? 'AND u.role = ?' : ''
  const values: unknown[] = [search, search, search]
  if (role) values.push(role)
  const users = await select(
    `SELECT u.id, u.name, u.email, u.address, u.role,
      CASE WHEN u.role = 'STORE_OWNER' THEN CAST(COALESCE(AVG(owner_rating.score), 0) AS DOUBLE) END AS store_rating
     FROM users u
     LEFT JOIN stores owned ON owned.owner_id = u.id
     LEFT JOIN ratings owner_rating ON owner_rating.store_id = owned.id
     WHERE (u.name LIKE ? OR u.email LIKE ? OR u.address LIKE ?) ${roleFilter}
     GROUP BY u.id
     ORDER BY ${orderColumn} ${sortOrder}`,
    values,
  )
  response.json({ users })
}))

app.post('/api/admin/users', requireAuth, requireRole('SYSTEM_ADMIN'), asyncRoute(async (request, response) => {
  const input = parseOrRespond(userCreateSchema, request.body, response)
  if (!input) return
  const id = randomUUID()
  const hash = await bcrypt.hash(input.password, 12)
  try {
    await execute(
      `INSERT INTO users (id, name, email, address, password_hash, role)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, input.name, input.email, input.address, hash, input.role],
    )
    response.status(201).json({ user: { id, name: input.name, email: input.email, address: input.address, role: input.role } })
  } catch (error) {
    if (isDuplicate(error)) return response.status(409).json({ error: 'An account with this email already exists' })
    throw error
  }
}))

app.get('/api/admin/stores', requireAuth, requireRole('SYSTEM_ADMIN'), asyncRoute(async (request, response) => {
  const search = typeof request.query.search === 'string' ? `%${request.query.search}%` : '%'
  const sortBy = typeof request.query.sortBy === 'string' ? request.query.sortBy : 'name'
  const sortOrder = request.query.sortOrder === 'desc' ? 'DESC' : 'ASC'
  const sortColumns: Record<string, string> = { name: 's.name', email: 's.email', address: 's.address', rating: 'average_rating' }
  const orderColumn = sortColumns[sortBy] ?? 's.name'
  const stores = await select(
    `SELECT s.id, s.name, s.email, s.address,
      CAST(COALESCE(AVG(r.score), 0) AS DOUBLE) AS average_rating,
      CAST(COUNT(r.id) AS UNSIGNED) AS rating_count, s.owner_id
     FROM stores s LEFT JOIN ratings r ON r.store_id = s.id
     WHERE s.name LIKE ? OR s.email LIKE ? OR s.address LIKE ?
     GROUP BY s.id ORDER BY ${orderColumn} ${sortOrder}`,
    [search, search, search],
  )
  response.json({ stores })
}))

app.post('/api/admin/stores', requireAuth, requireRole('SYSTEM_ADMIN'), asyncRoute(async (request, response) => {
  const input = parseOrRespond(storeCreateSchema, request.body, response)
  if (!input) return
  if (input.ownerId) {
    const [owner] = await select('SELECT id FROM users WHERE id = ? AND role = \'STORE_OWNER\'', [input.ownerId])
    if (!owner) return response.status(400).json({ error: 'Owner must be an existing store-owner account' })
  }
  const id = randomUUID()
  try {
    await execute('INSERT INTO stores (id, name, email, address, owner_id) VALUES (?, ?, ?, ?, ?)', [id, input.name, input.email, input.address, input.ownerId ?? null])
    response.status(201).json({ store: { id, name: input.name, email: input.email, address: input.address, owner_id: input.ownerId ?? null } })
  } catch (error) {
    if (isDuplicate(error)) return response.status(409).json({ error: 'This store email or owner is already assigned' })
    throw error
  }
}))

app.get('/api/admin/users/:userId', requireAuth, requireRole('SYSTEM_ADMIN'), asyncRoute(async (request, response) => {
  const [user] = await select(
    `SELECT u.id, u.name, u.email, u.address, u.role,
      CASE WHEN u.role = 'STORE_OWNER' THEN CAST(COALESCE(AVG(r.score), 0) AS DOUBLE) END AS store_rating
     FROM users u LEFT JOIN stores s ON s.owner_id = u.id LEFT JOIN ratings r ON r.store_id = s.id
     WHERE u.id = ? GROUP BY u.id`,
    [request.params.userId],
  )
  if (!user) return response.status(404).json({ error: 'User not found' })
  response.json({ user })
}))

app.get('/api/owner/dashboard', requireAuth, requireRole('STORE_OWNER'), asyncRoute(async (request, response) => {
  const [store] = await select(
    `SELECT s.id AS store_id, s.name AS store_name,
      CAST(COALESCE(AVG(r.score), 0) AS DOUBLE) AS average_rating,
      CAST(COUNT(r.id) AS UNSIGNED) AS rating_count
     FROM stores s LEFT JOIN ratings r ON r.store_id = s.id
     WHERE s.owner_id = ? GROUP BY s.id`,
    [request.user!.id],
  )
  if (!store) return response.status(404).json({ error: 'No store is assigned to this account' })
  const ratings = await select(
    `SELECT r.id, u.name, u.email, r.score, r.updated_at
     FROM ratings r JOIN users u ON u.id = r.user_id
     WHERE r.store_id = ? ORDER BY r.updated_at DESC`,
    [store.store_id],
  )
  response.json({ store, ratings })
}))

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  console.error(error)
  response.status(500).json({ error: 'An unexpected server error occurred' })
})

const port = Number(process.env.PORT ?? 4000)
app.listen(port, () => console.log(`Store rating API listening on http://localhost:${port}`))
