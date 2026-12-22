import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'

export interface AuthenticatedRequest extends Request {
  userId?: string
}

export const requireAuth = (
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction,
) => {
  const bearer = request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1]
  const token = bearer ?? request.cookies?.accessToken

  if (!token) {
    response.status(401).json({ error: 'Authentication required' })
    return
  }

  const secret = process.env.JWT_ACCESS_SECRET
  if (!secret) {
    response.status(500).json({ error: 'Authentication is not configured' })
    return
  }

  try {
    const payload = jwt.verify(token, secret)
    if (typeof payload === 'string' || !payload.sub) {
      throw new Error('Invalid token')
    }
    request.userId = payload.sub
    next()
  } catch {
    response.status(401).json({ error: 'Invalid or expired session' })
  }
}
