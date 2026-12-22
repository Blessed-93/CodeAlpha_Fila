import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Eraser, Redo2, Trash2, Type, Undo2, Pencil, X } from 'lucide-react'
import { createWhiteboardSocket, type BoardOperation } from '../services/whiteboard'

interface WhiteboardProps {
  meetingId: string
  onClose: () => void
}

export function Whiteboard({ meetingId, onClose }: WhiteboardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawingRef = useRef(false)
  const currentPoints = useRef<Array<{ x: number; y: number }>>([])
  const operationsRef = useRef<BoardOperation[]>([])
  const redoRef = useRef<BoardOperation[]>([])
  const [tool, setTool] = useState<'pen' | 'eraser' | 'text'>('pen')
  const [color, setColor] = useState('#171717')
  const [size, setSize] = useState(4)

  const replay = (operations: BoardOperation[]) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.lineCap = 'round'
    context.lineJoin = 'round'

    for (const operation of operations) {
      if (operation.type === 'clear') {
        context.clearRect(0, 0, canvas.width, canvas.height)
      } else if (operation.type === 'draw' && operation.points?.length) {
        context.beginPath()
        context.strokeStyle = operation.eraser ? '#FFFFFF' : operation.color ?? '#171717'
        context.lineWidth = operation.size ?? 4
        context.moveTo(operation.points[0].x, operation.points[0].y)
        for (const point of operation.points.slice(1)) context.lineTo(point.x, point.y)
        context.stroke()
      } else if (operation.type === 'text') {
        context.fillStyle = operation.color ?? '#171717'
        context.font = `${Math.max(12, (operation.size ?? 4) * 4)}px Inter, sans-serif`
        context.fillText(operation.text ?? '', operation.x ?? 0, operation.y ?? 0)
      }
    }
  }

  const canvasPoint = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  const socketRef = useRef<ReturnType<typeof createWhiteboardSocket> | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const resize = () => {
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const snapshot = document.createElement('canvas')
      snapshot.width = canvas.width
      snapshot.height = canvas.height
      snapshot.getContext('2d')?.drawImage(canvas, 0, 0)
      canvas.width = rect.width
      canvas.height = rect.height
      canvas.getContext('2d')?.drawImage(snapshot, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    socketRef.current = createWhiteboardSocket()
    socketRef.current.on('connect', () => socketRef.current?.emit('whiteboard:join', meetingId))
    socketRef.current.on('whiteboard:state', (operations: BoardOperation[]) => {
      operationsRef.current = operations
      replay(operations)
    })
    socketRef.current.on('whiteboard:operation', (operation: BoardOperation) => {
      operationsRef.current = [...operationsRef.current, operation]
      replay(operationsRef.current)
    })
    return () => {
      window.removeEventListener('resize', resize)
      socketRef.current?.disconnect()
    }
  }, [meetingId])

  const broadcast = (operation: BoardOperation) => {
    operationsRef.current = [...operationsRef.current, operation]
    redoRef.current = []
    replay(operationsRef.current)
    socketRef.current?.emit('whiteboard:operation', operation)
  }

  const pointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'text') {
      const text = window.prompt('Enter text')
      if (!text) return
      const point = canvasPoint(event)
      broadcast({
        id: crypto.randomUUID(),
        type: 'text',
        text,
        x: point.x,
        y: point.y,
        color,
        size,
      })
      return
    }
    drawingRef.current = true
    currentPoints.current = [canvasPoint(event)]
  }

  const pointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    currentPoints.current.push(canvasPoint(event))
  }

  const pointerUp = () => {
    if (!drawingRef.current) return
    drawingRef.current = false
    if (currentPoints.current.length < 2) return
    broadcast({
      id: crypto.randomUUID(),
      type: 'draw',
      points: currentPoints.current,
      color,
      size,
      eraser: tool === 'eraser',
    })
  }

  const clear = () => {
    broadcast({ id: crypto.randomUUID(), type: 'clear' })
  }

  const undo = () => {
    const next = operationsRef.current.at(-1)
    if (!next) return
    const updated = operationsRef.current.slice(0, -1)
    operationsRef.current = updated
    redoRef.current = [next, ...redoRef.current]
    replay(updated)
    socketRef.current?.emit('whiteboard:sync', updated)
  }

  const redo = () => {
    const next = redoRef.current[0]
    if (!next) return
    redoRef.current = redoRef.current.slice(1)
    const updated = [...operationsRef.current, next]
    operationsRef.current = updated
    replay(updated)
    socketRef.current?.emit('whiteboard:sync', updated)
  }

  return (
    <aside className="fixed bottom-4 left-4 top-20 z-40 w-[min(620px,calc(100vw-2rem))] rounded-xl border border-white/10 bg-[#262626] p-3 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">Collaborative whiteboard</h2>
        <button type="button" onClick={onClose} aria-label="Close whiteboard"><X size={18} /></button>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={tool === 'pen' ? 'rounded bg-[#70452F] p-2' : 'rounded border border-white/15 p-2'} onClick={() => setTool('pen')} aria-label="Pen"><Pencil size={17} /></button>
        <button type="button" className={tool === 'eraser' ? 'rounded bg-[#70452F] p-2' : 'rounded border border-white/15 p-2'} onClick={() => setTool('eraser')} aria-label="Eraser"><Eraser size={17} /></button>
        <button type="button" className={tool === 'text' ? 'rounded bg-[#70452F] p-2' : 'rounded border border-white/15 p-2'} onClick={() => setTool('text')} aria-label="Text"><Type size={17} /></button>
        <input type="color" value={color} onChange={(event) => setColor(event.target.value)} aria-label="Pen color" className="h-9 w-10" />
        <input type="range" min="2" max="20" value={size} onChange={(event) => setSize(Number(event.target.value))} aria-label="Brush size" />
        <button type="button" onClick={undo} className="rounded border border-white/15 p-2" aria-label="Undo"><Undo2 size={17} /></button>
        <button type="button" onClick={redo} className="rounded border border-white/15 p-2" aria-label="Redo"><Redo2 size={17} /></button>
        <button type="button" onClick={clear} className="rounded border border-red-400/30 p-2 text-red-300" aria-label="Clear"><Trash2 size={17} /></button>
      </div>
      <canvas
        ref={canvasRef}
        className="h-[calc(100%-4.5rem)] w-full cursor-crosshair rounded-lg bg-white"
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerLeave={pointerUp}
      />
    </aside>
  )
}
