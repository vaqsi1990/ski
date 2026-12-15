import { NextResponse } from 'next/server'
import { getSnapshot, getStatus, subscribe } from '@/lib/camera-stream'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const BOUNDARY = 'frame'
const encoder = new TextEncoder()

function buildMultipartChunk(frame: Buffer): Uint8Array {
  const header = encoder.encode(
    `--${BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.length}\r\n\r\n`,
  )
  const footer = encoder.encode('\r\n')
  const out = new Uint8Array(header.length + frame.length + footer.length)
  out.set(header, 0)
  out.set(frame, header.length)
  out.set(footer, header.length + frame.length)
  return out
}

export async function GET(request: Request) {
  const initialFrame = await getSnapshot(8_000)

  if (!initialFrame) {
    const status = getStatus()
    return NextResponse.json(
      {
        online: false,
        error: status.error || 'Camera stream is currently unavailable',
      },
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      },
    )
  }

  let cleanup: (() => void) | null = null

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false

      const closeStream = () => {
        if (closed) return
        closed = true
        if (unsubscribe) {
          unsubscribe()
          unsubscribe = null
        }
        request.signal.removeEventListener('abort', onAbort)
        try {
          controller.close()
        } catch {
          // Stream already closed
        }
      }

      const onAbort = () => {
        closeStream()
      }

      const sendFrame = (frame: Buffer) => {
        if (closed) return
        if (controller.desiredSize !== null && controller.desiredSize <= 0) {
          return
        }
        try {
          controller.enqueue(buildMultipartChunk(frame))
        } catch {
          closeStream()
        }
      }

      let unsubscribe: (() => void) | null = subscribe(sendFrame)
      cleanup = closeStream
      request.signal.addEventListener('abort', onAbort, { once: true })

      if (request.signal.aborted) {
        closeStream()
        return
      }

      try {
        controller.enqueue(buildMultipartChunk(initialFrame))
      } catch {
        closeStream()
      }
    },
    cancel() {
      cleanup?.()
    },
  })

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': `multipart/x-mixed-replace; boundary=${BOUNDARY}`,
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
      'X-Accel-Buffering': 'no',
    },
  })
}
