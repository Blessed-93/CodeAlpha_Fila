import { io, type Socket } from 'socket.io-client'

export type BoardOperation = {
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

export function createWhiteboardSocket(): Socket {
  return io('http://localhost:4000', {
    withCredentials: true,
    transports: ['websocket', 'polling'],
  })
}
