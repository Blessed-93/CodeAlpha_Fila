# FILA

Fila is a real-time video conferencing and collaboration platform built with React, Express, PostgreSQL, Prisma, WebRTC, Socket.IO, and LiveKit.

## Project structure

- `client/` - React, TypeScript, Vite, Tailwind CSS, and React Router frontend
- `server/` - Express, TypeScript, Prisma, Socket.IO, and LiveKit backend

## Prerequisites

- Node.js 20 or newer
- npm
- PostgreSQL
- LiveKit server and credentials for media features

## Installation

```bash
npm install --prefix client
npm install --prefix server
```

Set secrets and database credentials in process environment variables or your deployment secret manager.
Do not place real credentials in source files or commit them to Git.

For local development, copy the example with
`Copy-Item server\.env.example server\.env`, set `DATABASE_URL`, and replace
both JWT secret placeholders with separate random values. Generate each value
with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The server loads `server/.env` when it starts, including when launched from the
repository root with `npm run --prefix server dev`. Restart it after changing
the file. Never use the example placeholders or commit `server/.env`.

## Database setup

Create a PostgreSQL database and set `DATABASE_URL` in the process environment.
Apply the SQL migration in `server/prisma/migrations/202612220001_initial_schema/migration.sql`
to the target database using your PostgreSQL deployment process.

## Development

Run both applications in separate terminals:

```bash
npm run --prefix server dev
npm run --prefix client dev
```

- Frontend: `http://localhost:5173`
- Backend health: `http://localhost:4000/api/health`

## Authentication API

The authentication milestone provides:

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `PATCH /api/auth/me`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`

Access and refresh tokens are stored in secure, HTTP-only cookies. Authentication endpoints are rate limited.

## Meeting API

- `GET /api/meetings/dashboard`
- `GET /api/meetings/search?q=<term>` searches the signed-in user's meetings by title or code
- `POST /api/meetings`
- `GET /api/meetings/code/:code`
- `POST /api/meetings/code/:code/join`
- `POST /api/meetings/:meetingId/leave`
- `POST /api/meetings/:meetingId/end`

## LiveKit media setup

Configure `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in
`server/.env` for local development or your deployment secret manager.
Run an accessible LiveKit server and use `LIVEKIT_STUN_URL` only as a default
network hint.
Production deployments should configure TURN/STUN infrastructure as required by network conditions.

For local development, the included Windows LiveKit server can be started in a
separate terminal from the repository root. The keys must match the values in
`server/.env`:

```powershell
$livekit = Get-Content server\.env | ConvertFrom-StringData
.\tools\livekit\livekit-server.exe --dev --bind 0.0.0.0 --keys "$($livekit.LIVEKIT_API_KEY): $($livekit.LIVEKIT_API_SECRET)"
```

Restart the Fila API after changing `server/.env`. Its LiveKit URL and both
credentials must match the local LiveKit server.

The in-room controls include microphone and camera toggles, screen sharing,
real-time chat, and a live participant count. LiveKit's built-in chat is not
persisted after participants leave the room.

## Screen sharing

Screen sharing is published through LiveKit as a `ScreenShare` track. Fila limits active sharing to one participant per meeting through the media coordination endpoints:

- `GET /api/media/screen-share/:meetingId`
- `POST /api/media/screen-share/start`
- `POST /api/media/screen-share/stop`

## Meeting file sharing

- `POST /api/files/:meetingId` uploads one private file
- `GET /api/files/:meetingId` lists meeting files
- `GET /api/files/:meetingId/:fileId/download` downloads a private file

Uploads are limited to 25 MB. Fila validates the declared MIME type and file signature, stores generated server-side filenames outside public routes, and requires meeting participation for access.

## Collaborative whiteboard

The room whiteboard uses the HTML Canvas API and authorized Socket.IO events:

- `whiteboard:join`
- `whiteboard:state`
- `whiteboard:operation`
- `whiteboard:sync`
- `whiteboard:clear`

Drawing operations are synchronized instead of sending full canvas images. The server retains the latest in-memory operation set and persists board state when PostgreSQL is available.

## Security and testing

Fila applies HTTP security headers, parameter pollution protection, CORS restrictions, rate limiting, HTTP-only cookies, JWT expiration, bcrypt password hashing, secure file handling, and authenticated meeting routes.

Run security and route checks with:

```bash
npm run --prefix server test
npm run --prefix server build
npm run --prefix client build
npm run --prefix client lint
```

## Security notes

WebRTC media transport is encrypted, but this project will not claim end-to-end encryption unless additional E2EE is implemented. LiveKit credentials and JWT secrets must remain server-only.
