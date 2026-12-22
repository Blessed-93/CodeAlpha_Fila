import bcrypt from 'bcrypt'
import crypto from 'node:crypto'
import jwt, { type SignOptions } from 'jsonwebtoken'

export const hashPassword = (password: string) => bcrypt.hash(password, 12)
export const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash)

export const hashToken = (token: string) =>
  crypto.createHash('sha256').update(token).digest('hex')

export const createAccessToken = (userId: string) => {
  const secret = process.env.JWT_ACCESS_SECRET
  if (!secret) throw new Error('JWT_ACCESS_SECRET is not configured')

  return jwt.sign({ sub: userId }, secret, {
    expiresIn: (process.env.JWT_ACCESS_EXPIRES_IN ?? '15m') as SignOptions['expiresIn'],
  })
}

export const createRefreshToken = (userId: string) => {
  const secret = process.env.JWT_REFRESH_SECRET
  if (!secret) throw new Error('JWT_REFRESH_SECRET is not configured')

  return jwt.sign({ sub: userId, type: 'refresh' }, secret, {
    expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN ?? '7d') as SignOptions['expiresIn'],
  })
}

export const verifyRefreshToken = (token: string) => {
  const secret = process.env.JWT_REFRESH_SECRET
  if (!secret) throw new Error('JWT_REFRESH_SECRET is not configured')

  const payload = jwt.verify(token, secret)
  if (typeof payload === 'string' || payload.type !== 'refresh' || !payload.sub) {
    throw new Error('Invalid refresh token')
  }

  return payload.sub
}
