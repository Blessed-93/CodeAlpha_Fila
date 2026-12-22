import bcrypt from 'bcrypt'
import crypto from 'node:crypto'
import type { Response } from 'express'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../config/database'
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth'
import {
  createAccessToken,
  createRefreshToken,
  hashPassword,
  hashToken,
  verifyPassword,
  verifyRefreshToken,
} from '../utils/auth'

const router = Router()

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.email().transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128),
})

const loginSchema = z.object({
  email: z.email().transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
})

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  profileImage: z.url().max(2048).nullable().optional(),
})

const secureCookie = (response: Response, name: string, value: string, maxAge: number) => {
  response.cookie(name, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge,
    path: '/',
  })
}

const refreshCookieName = 'refreshToken'

router.post('/register', async (request, response) => {
  const parsed = registerSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Invalid registration details', issues: parsed.error.flatten() })
    return
  }

  try {
    const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } })
    if (existing) {
      response.status(409).json({ error: 'An account with this email already exists' })
      return
    }

    const user = await prisma.user.create({
      data: {
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        passwordHash: await hashPassword(parsed.data.password),
      },
    })

    const accessToken = createAccessToken(user.id)
    const refreshToken = createRefreshToken(user.id)
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    })

    secureCookie(response, 'accessToken', accessToken, 15 * 60 * 1000)
    secureCookie(response, refreshCookieName, refreshToken, 7 * 24 * 60 * 60 * 1000)
    response.status(201).json({
      accessToken,
      user: { id: user.id, fullName: user.fullName, email: user.email, profileImage: user.profileImage },
    })
  } catch {
    response.status(503).json({ error: 'Unable to create account' })
  }
})

router.post('/login', async (request, response) => {
  const parsed = loginSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Invalid login details' })
    return
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } })
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    response.status(401).json({ error: 'Invalid email or password' })
    return
  }

  const accessToken = createAccessToken(user.id)
  const refreshToken = createRefreshToken(user.id)
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  })

  secureCookie(response, 'accessToken', accessToken, 15 * 60 * 1000)
  secureCookie(response, refreshCookieName, refreshToken, 7 * 24 * 60 * 60 * 1000)
  response.json({
    accessToken,
    user: { id: user.id, fullName: user.fullName, email: user.email, profileImage: user.profileImage },
  })
})

router.post('/refresh', async (request, response) => {
  const token = request.cookies?.[refreshCookieName]
  if (!token) {
    response.status(401).json({ error: 'Refresh session required' })
    return
  }

  try {
    const userId = verifyRefreshToken(token)
    const tokenRecord = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } })
    if (!tokenRecord || tokenRecord.revokedAt || tokenRecord.expiresAt <= new Date()) {
      response.status(401).json({ error: 'Refresh session expired' })
      return
    }

    await prisma.refreshToken.update({
      where: { id: tokenRecord.id },
      data: { revokedAt: new Date() },
    })

    const accessToken = createAccessToken(userId)
    const refreshToken = createRefreshToken(userId)
    await prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    })

    secureCookie(response, 'accessToken', accessToken, 15 * 60 * 1000)
    secureCookie(response, refreshCookieName, refreshToken, 7 * 24 * 60 * 60 * 1000)
    response.json({ accessToken })
  } catch {
    response.status(401).json({ error: 'Invalid refresh session' })
  }
})

router.post('/logout', requireAuth, async (request: AuthenticatedRequest, response) => {
  const refreshToken = request.cookies?.[refreshCookieName]
  if (refreshToken) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken) },
      data: { revokedAt: new Date() },
    })
  }
  response.clearCookie('accessToken', { path: '/' })
  response.clearCookie(refreshCookieName, { path: '/' })
  response.json({ success: true })
})

router.get('/me', requireAuth, async (request: AuthenticatedRequest, response) => {
  const user = await prisma.user.findUnique({ where: { id: request.userId } })
  if (!user) {
    response.status(404).json({ error: 'User not found' })
    return
  }
  response.json({
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    profileImage: user.profileImage,
    createdAt: user.createdAt,
  })
})

router.patch('/me', requireAuth, async (request: AuthenticatedRequest, response) => {
  const parsed = profileSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Invalid profile details', issues: parsed.error.flatten() })
    return
  }

  const user = await prisma.user.update({
    where: { id: request.userId },
    data: parsed.data,
  })
  response.json({
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    profileImage: user.profileImage,
  })
})

router.post('/forgot-password', async (request, response) => {
  const parsed = z.object({ email: z.email() }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'A valid email is required' })
    return
  }

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email.toLowerCase() },
  })
  if (user) {
    const token = crypto.randomBytes(32).toString('hex')
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    })
  }

  response.json({ success: true, message: 'If the account exists, password reset instructions were sent' })
})

router.post('/reset-password', async (request, response) => {
  const parsed = z.object({
    token: z.string().min(32).max(256),
    password: z.string().min(8).max(128),
  }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Invalid reset details' })
    return
  }

  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(parsed.data.token) },
  })
  if (!record || record.usedAt || record.expiresAt <= new Date()) {
    response.status(400).json({ error: 'Reset link is invalid or expired' })
    return
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: await bcrypt.hash(parsed.data.password, 12) },
    }),
    prisma.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ])
  response.json({ success: true })
})

export default router
