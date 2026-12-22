import { AccessToken } from 'livekit-server-sdk'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../config/database'
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth'

const router = Router()
router.use(requireAuth)

export const activeScreenSharers = new Map<string, string>()

router.post('/token', async (request: AuthenticatedRequest, response) => {
  const parsed = z.object({ meetingId: z.string().min(1) }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Meeting ID is required' })
    return
  }

  const meeting = await prisma.meeting.findUnique({
    where: { id: parsed.data.meetingId },
  })
  if (!meeting || meeting.status === 'ENDED') {
    response.status(404).json({ error: 'Meeting unavailable' })
    return
  }

  const participant = await prisma.meetingParticipant.findUnique({
    where: {
      meetingId_userId: {
        meetingId: meeting.id,
        userId: request.userId!,
      },
    },
  })
  if (!participant) {
    response.status(403).json({ error: 'You are not authorized to join this room' })
    return
  }

  const apiKey = process.env.LIVEKIT_API_KEY
  const apiSecret = process.env.LIVEKIT_API_SECRET
  if (!apiKey || !apiSecret) {
    response.status(503).json({ error: 'LiveKit media server is not configured' })
    return
  }

  const user = await prisma.user.findUnique({ where: { id: request.userId } })
  const token = new AccessToken(apiKey, apiSecret, {
    identity: request.userId!,
    name: user?.fullName ?? 'Fila participant',
  })
  token.addGrant({
    roomJoin: true,
    room: meeting.code,
    canPublish: true,
    canSubscribe: true,
  })

  response.json({
    token: await token.toJwt(),
    url: process.env.LIVEKIT_URL,
  })
})

router.get('/screen-share/:meetingId', async (request: AuthenticatedRequest, response) => {
  const meetingId = Array.isArray(request.params.meetingId)
    ? request.params.meetingId[0]
    : request.params.meetingId
  response.json({ sharerUserId: activeScreenSharers.get(meetingId) ?? null })
})

router.post('/screen-share/start', async (request: AuthenticatedRequest, response) => {
  const parsed = z.object({ meetingId: z.string().min(1) }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Meeting ID is required' })
    return
  }

  const existing = activeScreenSharers.get(parsed.data.meetingId)
  if (existing && existing !== request.userId) {
    response.status(409).json({ error: 'Another participant is already sharing the screen' })
    return
  }

  activeScreenSharers.set(parsed.data.meetingId, request.userId!)
  response.json({ success: true })
})

router.post('/screen-share/stop', async (request: AuthenticatedRequest, response) => {
  const parsed = z.object({ meetingId: z.string().min(1) }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Meeting ID is required' })
    return
  }

  if (activeScreenSharers.get(parsed.data.meetingId) === request.userId) {
    activeScreenSharers.delete(parsed.data.meetingId)
  }
  response.json({ success: true })
})

export default router
