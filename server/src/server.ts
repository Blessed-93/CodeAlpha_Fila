import dotenv from 'dotenv'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { createServer } from 'node:http'
import path from 'node:path'
import { prisma } from './config/database'
import authRoutes from './routes/auth.routes'
import meetingRoutes from './routes/meeting.routes'
import mediaRoutes from './routes/media.routes'
import fileRoutes from './routes/file.routes'
import { Server as SocketServer } from 'socket.io'
import { registerWhiteboard } from './sockets/whiteboard'
import helmet from 'helmet'
import hpp from 'hpp'

dotenv.config({ path: path.resolve(__dirname, '../.env') })

const app = express()
const httpServer = createServer(app)
const port = Number(process.env.PORT ?? 4000)
const clientUrl = process.env.CLIENT_URL ?? 'http://localhost:5173'
const io = new SocketServer(httpServer, {
  cors: { origin: clientUrl, credentials: true },
})
registerWhiteboard(io)

app.disable('x-powered-by')
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}))
app.use(hpp())
app.use(cors({ origin: clientUrl, credentials: true }))
app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: true, limit: '1mb' }))
app.use(cookieParser())
app.use(
  '/api/',
  rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  }),
)

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
})
app.use('/api/auth/login', authLimiter)
app.use('/api/auth/register', authLimiter)
app.use('/api/auth/forgot-password', authLimiter)
app.use('/api/auth', authRoutes)
app.use('/api/meetings', meetingRoutes)
app.use('/api/media', mediaRoutes)
app.use('/api/files', fileRoutes)

app.get('/api/health', async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    response.json({
      status: 'ok',
      service: 'Fila API',
      database: 'connected',
    })
  } catch (error) {
    response.status(503).json({
      status: 'error',
      service: 'Fila API',
      database: 'unavailable',
    })
  }
})

app.use((_request, response) => {
  response.status(404).json({ error: 'Not found' })
})

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  console.error(error)
  response.status(500).json({
    error: process.env.NODE_ENV === 'production'
      ? 'An unexpected server error occurred'
      : error instanceof Error ? error.message : 'An unexpected server error occurred',
  })
})

export { app, httpServer }

if (process.env.NODE_ENV !== 'test') {
  httpServer.listen(port, () => {
    console.log(`Fila API listening on http://localhost:${port}`)
  })
}
