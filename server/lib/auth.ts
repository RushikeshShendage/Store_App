import 'dotenv/config'
import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'

export type Role = 'SYSTEM_ADMIN' | 'NORMAL_USER' | 'STORE_OWNER'
export type AuthUser = { id: string; email: string; role: Role }

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser
    }
  }
}

const secret = process.env.JWT_SECRET ?? ''
if (!secret) throw new Error('JWT_SECRET is required')

export function signToken(user: AuthUser) {
  return jwt.sign(user, secret, { expiresIn: '12h' })
}

export function requireAuth(request: Request, response: Response, next: NextFunction) {
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return response.status(401).json({ error: 'Authentication required' })
  try {
    request.user = jwt.verify(token, secret) as unknown as AuthUser
    return next()
  } catch {
    return response.status(401).json({ error: 'Session expired or invalid' })
  }
}

export function requireRole(...roles: Role[]) {
  return (request: Request, response: Response, next: NextFunction) => {
    if (!request.user || !roles.includes(request.user.role)) {
      return response.status(403).json({ error: 'You do not have permission to do that' })
    }
    return next()
  }
}