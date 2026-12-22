import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Router } from 'express'
import multer from 'multer'
import { prisma } from '../config/database'
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth'

const router = Router()
router.use(requireAuth)

const MAX_FILE_SIZE = 25 * 1024 * 1024
const uploadDirectory = path.resolve(process.cwd(), 'uploads')

const allowedTypes = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
])

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!allowedTypes.has(file.mimetype)) {
      callback(new Error('Unsupported file type'))
      return
    }
    callback(null, true)
  },
})

const hasAllowedSignature = (mimeType: string, buffer: Buffer) => {
  if (mimeType === 'application/pdf') return buffer.subarray(0, 5).toString() === '%PDF-'
  if (mimeType === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8
  if (mimeType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  if (mimeType === 'image/webp') return buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP'
  if (mimeType === 'text/plain') return !buffer.subarray(0, 4096).includes(0)
  return buffer.subarray(0, 2).toString('hex') === '504b'
}

const routeParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value

const participantCanAccess = async (meetingId: string, userId: string) =>
  prisma.meetingParticipant.findUnique({
    where: { meetingId_userId: { meetingId, userId } },
  })

router.post('/:meetingId', upload.single('file'), async (request: AuthenticatedRequest, response) => {
  const meetingId = routeParam(request.params.meetingId) ?? ''
  const file = request.file
  if (!file) {
    response.status(400).json({ error: 'A file is required' })
    return
  }

  const participant = await participantCanAccess(meetingId, request.userId!)
  if (!participant) {
    response.status(403).json({ error: 'You are not authorized to share files in this meeting' })
    return
  }
  if (!hasAllowedSignature(file.mimetype, file.buffer)) {
    response.status(400).json({ error: 'File content does not match the declared type' })
    return
  }

  await fs.mkdir(uploadDirectory, { recursive: true })
  const storedName = `${crypto.randomUUID()}-${path.extname(file.originalname).toLowerCase().slice(0, 10)}`
  const storageKey = path.join(uploadDirectory, storedName)
  await fs.writeFile(storageKey, file.buffer, { flag: 'wx', mode: 0o600 })

  try {
    const sharedFile = await prisma.sharedFile.create({
      data: {
        originalName: path.basename(file.originalname).slice(0, 255),
        storedName,
        mimeType: file.mimetype,
        size: file.size,
        storageKey,
        meetingId,
        uploaderId: request.userId!,
      },
      include: {
        uploader: { select: { id: true, fullName: true } },
      },
    })
    response.status(201).json(sharedFile)
  } catch {
    await fs.unlink(storageKey).catch(() => undefined)
    response.status(503).json({ error: 'Unable to save file metadata' })
  }
})

router.get('/:meetingId', async (request: AuthenticatedRequest, response) => {
  const meetingId = routeParam(request.params.meetingId) ?? ''
  const participant = await participantCanAccess(meetingId, request.userId!)
  if (!participant) {
    response.status(403).json({ error: 'You are not authorized to view these files' })
    return
  }

  const files = await prisma.sharedFile.findMany({
    where: { meetingId },
    include: { uploader: { select: { id: true, fullName: true } } },
    orderBy: { createdAt: 'desc' },
  })
  response.json(files)
})

router.get('/:meetingId/:fileId/download', async (request: AuthenticatedRequest, response) => {
  const meetingId = routeParam(request.params.meetingId) ?? ''
  const fileId = routeParam(request.params.fileId) ?? ''
  const participant = await participantCanAccess(meetingId, request.userId!)
  if (!participant) {
    response.status(403).json({ error: 'You are not authorized to download this file' })
    return
  }

  const file = await prisma.sharedFile.findFirst({
    where: { id: fileId, meetingId },
  })
  if (!file) {
    response.status(404).json({ error: 'File not found' })
    return
  }

  try {
    await fs.access(file.storageKey)
  } catch {
    response.status(404).json({ error: 'Stored file is unavailable' })
    return
  }

  response.setHeader('Content-Type', file.mimeType)
  response.setHeader('Content-Disposition', `attachment; filename="${file.originalName.replace(/[^\w.-]/g, '_')}"`)
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.sendFile(file.storageKey)
})

router.use((error: unknown, _request: AuthenticatedRequest, response: import('express').Response, next: import('express').NextFunction) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    response.status(413).json({ error: 'File exceeds the 25 MB limit' })
    return
  }
  if (error instanceof Error) {
    response.status(400).json({ error: error.message })
    return
  }
  next(error)
})

export default router
