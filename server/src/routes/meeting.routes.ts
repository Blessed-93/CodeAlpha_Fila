import crypto from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../config/database'
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth'
import { activeScreenSharers } from './media.routes'

const router = Router()
router.use(requireAuth)

const createMeetingSchema = z.object({
  title: z.string().trim().min(2).max(120),
  scheduledAt: z.string().datetime().optional(),
})

const generateMeetingCode = () =>
  crypto.randomBytes(5).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()

const routeParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value

router.get('/dashboard', async (request: AuthenticatedRequest, response) => {
  const userId = request.userId!

  const [recentMeetings, upcomingMeetings, recentFiles] = await Promise.all([
    prisma.meeting.findMany({
      where: {
        participants: { some: { userId, status: { in: ['JOINED', 'LEFT'] } } },
        status: { in: ['LIVE', 'ENDED'] },
      },
      include: {
        host: { select: { id: true, fullName: true } },
        participants: { include: { user: { select: { id: true, fullName: true, profileImage: true } } } },
      },
      orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }],
      take: 6,
    }),
    prisma.meeting.findMany({
      where: {
        participants: { some: { userId } },
        status: 'SCHEDULED',
        OR: [{ scheduledAt: null }, { scheduledAt: { gte: new Date() } }],
      },
      include: { host: { select: { id: true, fullName: true } } },
      orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'asc' }],
      take: 6,
    }),
    prisma.sharedFile.findMany({
      where: { meeting: { participants: { some: { userId } } } },
      include: {
        uploader: { select: { id: true, fullName: true } },
        meeting: { select: { id: true, title: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
  ])

  response.json({ recentMeetings, upcomingMeetings, recentFiles })
})

router.get('/search', async (request: AuthenticatedRequest, response) => {
  const parsed = z.object({ q: z.string().trim().min(1).max(120) }).safeParse(request.query)
  if (!parsed.success) {
    response.status(400).json({ error: 'A meeting search query is required' })
    return
  }

  const meetings = await prisma.meeting.findMany({
    where: {
      participants: { some: { userId: request.userId! } },
      OR: [
        { title: { contains: parsed.data.q, mode: 'insensitive' } },
        { code: { contains: parsed.data.q, mode: 'insensitive' } },
      ],
    },
    include: { host: { select: { id: true, fullName: true } } },
    orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'desc' }],
    take: 25,
  })

  response.json(meetings)
})

router.post('/', async (request: AuthenticatedRequest, response) => {
  const parsed = createMeetingSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Invalid meeting details', issues: parsed.error.flatten() })
    return
  }

  let code = generateMeetingCode()
  while (await prisma.meeting.findUnique({ where: { code } })) {
    code = generateMeetingCode()
  }

  const scheduledAt = parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null
  const meeting = await prisma.meeting.create({
    data: {
      title: parsed.data.title,
      code,
      hostId: request.userId!,
      scheduledAt,
      status: scheduledAt ? 'SCHEDULED' : 'LIVE',
      startedAt: scheduledAt ? null : new Date(),
      participants: {
        create: {
          userId: request.userId!,
          role: 'HOST',
          status: 'JOINED',
          joinedAt: new Date(),
        },
      },
    },
    include: {
      host: { select: { id: true, fullName: true } },
      participants: { include: { user: { select: { id: true, fullName: true, profileImage: true } } } },
    },
  })

  response.status(201).json(meeting)
})

router.get('/code/:code', async (request: AuthenticatedRequest, response) => {
  const code = (routeParam(request.params.code) ?? '').toUpperCase()
  const meeting = await prisma.meeting.findUnique({
    where: { code },
    include: {
      host: { select: { id: true, fullName: true } },
      participants: {
        include: { user: { select: { id: true, fullName: true, profileImage: true } } },
        orderBy: { joinedAt: 'asc' },
      },
    },
  })
  if (!meeting) {
    response.status(404).json({ error: 'Meeting not found' })
    return
  }
  if (meeting.status === 'ENDED') {
    response.status(410).json({ error: 'Meeting has ended' })
    return
  }
  response.json(meeting)
})

router.post('/code/:code/join', async (request: AuthenticatedRequest, response) => {
  const code = (routeParam(request.params.code) ?? '').toUpperCase()
  const meeting = await prisma.meeting.findUnique({ where: { code } })
  if (!meeting) {
    response.status(404).json({ error: 'Meeting not found' })
    return
  }
  if (meeting.status === 'ENDED') {
    response.status(410).json({ error: 'Meeting has ended' })
    return
  }

  await prisma.$transaction([
    prisma.meetingParticipant.upsert({
      where: { meetingId_userId: { meetingId: meeting.id, userId: request.userId! } },
      create: {
        meetingId: meeting.id,
        userId: request.userId!,
        status: 'JOINED',
        joinedAt: new Date(),
      },
      update: { status: 'JOINED', joinedAt: new Date(), leftAt: null },
    }),
    prisma.meeting.update({
      where: { id: meeting.id },
      data: meeting.status === 'SCHEDULED'
        ? { status: 'LIVE', startedAt: meeting.startedAt ?? new Date() }
        : {},
    }),
  ])

  const joinedMeeting = await prisma.meeting.findUnique({
    where: { id: meeting.id },
    include: {
      host: { select: { id: true, fullName: true } },
      participants: { include: { user: { select: { id: true, fullName: true, profileImage: true } } } },
    },
  })
  response.json(joinedMeeting)
})

router.post('/:meetingId/leave', async (request: AuthenticatedRequest, response) => {
  const meetingId = routeParam(request.params.meetingId) ?? ''
  const participant = await prisma.meetingParticipant.findUnique({
    where: {
      meetingId_userId: { meetingId, userId: request.userId! },
    },
  })
  if (!participant) {
    response.status(404).json({ error: 'You are not a participant in this meeting' })
    return
  }

  await prisma.meetingParticipant.update({
    where: { id: participant.id },
    data: { status: 'LEFT', leftAt: new Date() },
  })
  if (activeScreenSharers.get(meetingId) === request.userId) {
    activeScreenSharers.delete(meetingId)
  }
  response.json({ success: true })
})

router.post('/:meetingId/end', async (request: AuthenticatedRequest, response) => {
  const meetingId = routeParam(request.params.meetingId) ?? ''
  const meeting = await prisma.meeting.findUnique({ where: { id: meetingId } })
  if (!meeting) {
    response.status(404).json({ error: 'Meeting not found' })
    return
  }
  if (meeting.hostId !== request.userId) {
    response.status(403).json({ error: 'Only the host can end this meeting' })
    return
  }

  await prisma.meeting.update({
    where: { id: meeting.id },
    data: { status: 'ENDED', endedAt: new Date() },
  })
  activeScreenSharers.delete(meeting.id)
  response.json({ success: true })
})

export default router
