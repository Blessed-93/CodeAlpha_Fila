import type { Server, Socket } from 'socket.io'
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { prisma } from '../config/database'
import { Prisma } from '../generated/prisma/client'

interface BoardOperation {
  id: string
  type: 'draw' | 'text' | 'clear'
  points?: Array<{ x: number; y: number }>
  text?: string
  x?: number
  y?: number
  color?: string
  size?: number
  eraser?: boolean
}

const operations = new Map<string, BoardOperation[]>()

const operationSchema = z.object({
  id: z.string().min(1).max(128),
  type: z.enum(['draw', 'text', 'clear']),
  points: z.array(z.object({
    x: z.number().finite().min(-100000).max(100000),
    y: z.number().finite().min(-100000).max(100000),
  })).max(500).optional(),
  text: z.string().max(1000).optional(),
  x: z.number().finite().min(-100000).max(100000).optional(),
  y: z.number().finite().min(-100000).max(100000).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  size: z.number().finite().min(1).max(100).optional(),
  eraser: z.boolean().optional(),
})

const getUserId = (socket: Socket) => {
  const cookie = socket.handshake.headers.cookie
  const token = cookie
    ?.split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith('accessToken='))
    ?.slice('accessToken='.length)
  if (!token) return null

  const secret = process.env.JWT_ACCESS_SECRET
  if (!secret) return null
  try {
    const payload = jwt.verify(decodeURIComponent(token), secret)
    return typeof payload === 'string' ? null : payload.sub ?? null
  } catch {
    return null
  }
}

export function registerWhiteboard(io: Server) {
  io.on('connection', (socket) => {
    socket.on('whiteboard:join', async (meetingId: string) => {
      const userId = getUserId(socket)
      if (!userId || typeof meetingId !== 'string') {
        socket.emit('whiteboard:error', 'Authentication required')
        return
      }

      const participant = await prisma.meetingParticipant.findUnique({
        where: { meetingId_userId: { meetingId, userId } },
      })
      if (!participant) {
        socket.emit('whiteboard:error', 'Meeting authorization required')
        return
      }

      socket.join(`whiteboard:${meetingId}`)
      socket.data.meetingId = meetingId
      socket.data.userId = userId
      socket.emit('whiteboard:state', operations.get(meetingId) ?? [])
    })

    socket.on('whiteboard:operation', (operation: BoardOperation) => {
      const meetingId = socket.data.meetingId as string | undefined
      const parsed = operationSchema.safeParse(operation)
      if (!meetingId || !parsed.success) return
      operation = parsed.data

      const current = operations.get(meetingId) ?? []
      const updated =
        operation.type === 'clear'
          ? [operation]
          : [...current.filter((item) => item.type !== 'clear').slice(-199), operation]
      operations.set(meetingId, updated)
      socket.to(`whiteboard:${meetingId}`).emit('whiteboard:operation', operation)

      void prisma.whiteboardSession.upsert({
        where: { id: meetingId },
        create: {
          id: meetingId,
          meetingId,
          state: { operations: updated as unknown as Prisma.JsonArray },
        },
        update: { state: { operations: updated as unknown as Prisma.JsonArray } },
      }).catch(() => undefined)
    })

    socket.on('whiteboard:clear', () => {
      const meetingId = socket.data.meetingId as string | undefined
      if (!meetingId) return
      const operation: BoardOperation = {
        id: crypto.randomUUID(),
        type: 'clear',
      }
      operations.set(meetingId, [operation])
      io.to(`whiteboard:${meetingId}`).emit('whiteboard:operation', operation)
    })

    socket.on('whiteboard:sync', (operationsPayload: BoardOperation[]) => {
      const meetingId = socket.data.meetingId as string | undefined
      if (!meetingId || !Array.isArray(operationsPayload)) return
      const safeOperations = operationsPayload.filter((operation) =>
        operation && typeof operation.id === 'string' && ['draw', 'text', 'clear'].includes(operation.type),
      ).slice(-200)
      operations.set(meetingId, safeOperations)
      socket.to(`whiteboard:${meetingId}`).emit('whiteboard:state', safeOperations)
    })

    socket.on('disconnect', () => {
      socket.leave(socket.data.meetingId ? `whiteboard:${socket.data.meetingId}` : '')
    })
  })
}
