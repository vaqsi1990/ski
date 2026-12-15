import { spawn, type ChildProcess } from 'node:child_process'

export type CameraStatus = {
  configured: boolean
  online: boolean
  running: boolean
  viewers: number
  lastFrameAt: number | null
  fps: number
  error: string | null
}

type FrameSubscriber = (frame: Buffer) => void
type SnapshotWaiter = {
  resolve: (frame: Buffer | null) => void
  timer: ReturnType<typeof setTimeout>
}

const SOI = Buffer.from([0xff, 0xd8])
const EOI = Buffer.from([0xff, 0xd9])

const MAX_BUFFER_BYTES = 4 * 1024 * 1024
const IDLE_SHUTDOWN_MS = 30_000
const STALL_WATCHDOG_MS = 15_000
const FRAME_FRESH_MS = 5_000
const BACKOFF_STEPS_MS = [2_000, 4_000, 8_000, 15_000]

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

function getCameraConfig(): {
  rtspUrl: string | null
  ffmpegPath: string
  fps: number
  width: number
} {
  const ffmpegPath = process.env.CAMERA_FFMPEG_PATH?.trim() || 'ffmpeg'
  const fps = clampInt(process.env.CAMERA_FPS, 8, 1, 25)
  const width = clampInt(process.env.CAMERA_WIDTH, 1280, 320, 1920)

  const explicitUrl = process.env.CAMERA_RTSP_URL?.trim()
  if (explicitUrl) {
    return { rtspUrl: explicitUrl, ffmpegPath, fps, width }
  }

  const ip = process.env.CAMERA_IP?.trim()
  if (!ip) {
    return { rtspUrl: null, ffmpegPath, fps, width }
  }

  const user = process.env.CAMERA_USER?.trim() ?? ''
  const password = process.env.CAMERA_PASSWORD ?? ''
  const port = clampInt(process.env.CAMERA_RTSP_PORT, 554, 1, 65535)
  const channel =
    process.env.RTSP_CHANNEL_CH7?.trim() ||
    process.env.CAMERA_CHANNEL?.trim() ||
    '701'

  const authPart = user
    ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}@`
    : ''

  const rtspUrl = `rtsp://${authPart}${ip}:${port}/Streaming/Channels/${encodeURIComponent(channel)}`
  return { rtspUrl, ffmpegPath, fps, width }
}

function mapFfmpegError(stderrText: string): string {
  const lower = stderrText.toLowerCase()
  if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('auth')) {
    return 'Camera authentication failed (401)'
  }
  if (lower.includes('404') || lower.includes('not found') || lower.includes('stream not found')) {
    return 'Camera stream channel not found (404)'
  }
  if (
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('connection refused') ||
    lower.includes('unreachable') ||
    lower.includes('no route') ||
    lower.includes('reset by peer') ||
    lower.includes('i/o error') ||
    lower.includes('failed to resolve')
  ) {
    return 'Camera is unreachable (connection timed out or refused)'
  }
  if (lower.includes('enoent') || lower.includes('not recognized')) {
    return 'FFmpeg not found on server'
  }
  return 'Camera stream disconnected'
}

class CameraStreamManager {
  private proc: ChildProcess | null = null
  private subscribers = new Set<FrameSubscriber>()
  private snapshotWaiters = new Set<SnapshotWaiter>()
  private buffer: Buffer = Buffer.alloc(0)
  private latestFrame: Buffer | null = null
  private latestFrameAt: number | null = null
  private frameTimestamps: number[] = []
  private lastError: string | null = null
  private stderrChunks: string[] = []
  private reconnectAttempt = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private watchdogTimer: ReturnType<typeof setInterval> | null = null
  private lastActivityAt: number = 0
  private stopping = false

  constructor() {
    this.registerExitHooks()
  }

  private registerExitHooks(): void {
    const g = globalThis as typeof globalThis & { __skiCameraExitHooksRegistered?: boolean }
    if (g.__skiCameraExitHooksRegistered) return
    g.__skiCameraExitHooksRegistered = true

    const cleanup = () => {
      this.stopProcess(true)
    }

    process.once('exit', cleanup)
    process.once('SIGINT', cleanup)
    process.once('SIGTERM', cleanup)
  }

  public isConfigured(): boolean {
    return Boolean(getCameraConfig().rtspUrl)
  }

  public getStatus(): CameraStatus {
    const configured = this.isConfigured()
    const now = Date.now()
    const online =
      configured &&
      Boolean(this.latestFrame) &&
      this.latestFrameAt !== null &&
      now - this.latestFrameAt < STALL_WATCHDOG_MS

    this.pruneFrameTimestamps(now)
    const fps = Math.round((this.frameTimestamps.length / 5) * 10) / 10

    return {
      configured,
      online,
      running: Boolean(this.proc),
      viewers: this.subscribers.size,
      lastFrameAt: this.latestFrameAt,
      fps: online ? fps : 0,
      error: configured ? (online ? null : this.lastError) : 'Camera is not configured',
    }
  }

  public subscribe(callback: FrameSubscriber): () => void {
    this.subscribers.add(callback)
    this.clearIdleTimer()

    if (this.isConfigured() && !this.proc && !this.reconnectTimer) {
      this.startProcess()
    }

    return () => {
      this.subscribers.delete(callback)
      if (this.subscribers.size === 0) {
        this.clearReconnectTimer()
        this.scheduleIdleShutdown()
      }
    }
  }

  public getSnapshot(timeoutMs = 8_000): Promise<Buffer | null> {
    if (!this.isConfigured()) {
      return Promise.resolve(null)
    }

    const now = Date.now()
    if (
      this.latestFrame &&
      this.latestFrameAt !== null &&
      now - this.latestFrameAt < FRAME_FRESH_MS
    ) {
      if (this.subscribers.size === 0) {
        this.scheduleIdleShutdown()
      }
      return Promise.resolve(this.latestFrame)
    }

    return new Promise<Buffer | null>((resolve) => {
      const waiter: SnapshotWaiter = {
        resolve: (frame) => {
          clearTimeout(waiter.timer)
          this.snapshotWaiters.delete(waiter)
          if (this.subscribers.size === 0 && this.snapshotWaiters.size === 0) {
            this.scheduleIdleShutdown()
          }
          resolve(frame)
        },
        timer: setTimeout(() => {
          this.snapshotWaiters.delete(waiter)
          if (this.subscribers.size === 0 && this.snapshotWaiters.size === 0) {
            this.scheduleIdleShutdown()
          }
          resolve(null)
        }, timeoutMs),
      }

      this.snapshotWaiters.add(waiter)
      this.clearIdleTimer()

      if (!this.proc && !this.reconnectTimer) {
        this.startProcess()
      }
    })
  }

  private resolveSnapshotWaiters(frame: Buffer | null): void {
    if (this.snapshotWaiters.size === 0) return
    const waiters = Array.from(this.snapshotWaiters)
    for (const waiter of waiters) {
      waiter.resolve(frame)
    }
  }

  private pruneFrameTimestamps(now: number): void {
    const cutoff = now - 5_000
    while (this.frameTimestamps.length > 0 && this.frameTimestamps[0] < cutoff) {
      this.frameTimestamps.shift()
    }
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private clearWatchdogTimer(): void {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer)
      this.watchdogTimer = null
    }
  }

  private scheduleIdleShutdown(): void {
    this.clearIdleTimer()
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null
      if (this.subscribers.size === 0 && this.snapshotWaiters.size === 0) {
        this.stopProcess(false)
      }
    }, IDLE_SHUTDOWN_MS)
  }

  private startWatchdog(): void {
    this.clearWatchdogTimer()
    this.watchdogTimer = setInterval(() => {
      if (!this.proc) return
      const now = Date.now()
      if (now - this.lastActivityAt > STALL_WATCHDOG_MS) {
        this.lastError = 'Camera stream stalled'
        this.restartProcess()
      }
    }, 5_000)
  }

  private startProcess(): void {
    if (this.proc) return

    const { rtspUrl, ffmpegPath, fps, width } = getCameraConfig()
    if (!rtspUrl) {
      this.lastError = 'Camera is not configured'
      this.resolveSnapshotWaiters(null)
      return
    }

    this.stopping = false
    this.buffer = Buffer.alloc(0)
    this.stderrChunks = []
    this.lastActivityAt = Date.now()

    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-rtsp_transport',
      'tcp',
      '-timeout',
      '8000000',
      '-i',
      rtspUrl,
      '-an',
      '-vf',
      `scale=${width}:-2`,
      '-r',
      String(fps),
      '-q:v',
      '6',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      'pipe:1',
    ]

    let child: ChildProcess
    try {
      child = spawn(ffmpegPath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch {
      this.lastError = 'FFmpeg not found on server'
      this.resolveSnapshotWaiters(null)
      this.scheduleReconnect()
      return
    }

    this.proc = child
    this.startWatchdog()

    child.stdout?.on('data', (chunk: Buffer) => {
      if (this.proc !== child) return
      this.handleStdoutChunk(chunk)
    })

    child.stderr?.on('data', (chunk: Buffer) => {
      if (this.proc !== child) return
      if (this.stderrChunks.length < 20) {
        this.stderrChunks.push(chunk.toString('utf8'))
      }
    })

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (this.proc !== child) return
      this.lastError =
        err.code === 'ENOENT' ? 'FFmpeg not found on server' : 'Camera stream disconnected'
      this.proc = null
      this.clearWatchdogTimer()
      this.resolveSnapshotWaiters(null)
      if (!this.stopping && this.subscribers.size > 0) {
        this.scheduleReconnect()
      }
    })

    child.on('close', (code) => {
      if (this.proc !== child) return
      this.proc = null
      this.clearWatchdogTimer()

      if (!this.stopping) {
        const stderrCombined = this.stderrChunks.join(' ')
        if (stderrCombined.trim()) {
          this.lastError = mapFfmpegError(stderrCombined)
        } else if (code !== 0) {
          this.lastError = 'Camera stream disconnected'
        }
        this.resolveSnapshotWaiters(null)

        if (this.subscribers.size > 0) {
          this.scheduleReconnect()
        }
      } else {
        this.resolveSnapshotWaiters(null)
      }
    })
  }

  private handleStdoutChunk(chunk: Buffer): void {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk])

    if (this.buffer.length > MAX_BUFFER_BYTES) {
      const lastSoi = this.buffer.lastIndexOf(SOI)
      this.buffer = lastSoi >= 0 ? Buffer.from(this.buffer.subarray(lastSoi)) : Buffer.alloc(0)
    }

    while (this.buffer.length > 4) {
      const soiIdx = this.buffer.indexOf(SOI)
      if (soiIdx === -1) {
        this.buffer = Buffer.alloc(0)
        break
      }
      if (soiIdx > 0) {
        this.buffer = this.buffer.subarray(soiIdx)
      }

      const eoiIdx = this.buffer.indexOf(EOI, 2)
      if (eoiIdx === -1) {
        break
      }

      const frame = Buffer.from(this.buffer.subarray(0, eoiIdx + 2))
      this.buffer = Buffer.from(this.buffer.subarray(eoiIdx + 2))
      this.emitFrame(frame)
    }
  }

  private emitFrame(frame: Buffer): void {
    const now = Date.now()
    this.latestFrame = frame
    this.latestFrameAt = now
    this.lastActivityAt = now
    this.lastError = null
    this.reconnectAttempt = 0
    this.frameTimestamps.push(now)
    this.pruneFrameTimestamps(now)

    this.resolveSnapshotWaiters(frame)

    for (const subscriber of this.subscribers) {
      try {
        subscriber(frame)
      } catch {
        // Ignore individual subscriber delivery errors
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.subscribers.size === 0) return
    const delayMs =
      BACKOFF_STEPS_MS[Math.min(this.reconnectAttempt, BACKOFF_STEPS_MS.length - 1)]
    this.reconnectAttempt += 1

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (this.subscribers.size > 0 && !this.proc) {
        this.startProcess()
      }
    }, delayMs)
  }

  private restartProcess(): void {
    this.stopProcess(false)
    if (this.subscribers.size > 0 || this.snapshotWaiters.size > 0) {
      this.startProcess()
    }
  }

  private stopProcess(forceKill: boolean): void {
    this.stopping = true
    this.clearWatchdogTimer()
    this.clearReconnectTimer()
    this.clearIdleTimer()

    const child = this.proc
    this.proc = null
    this.buffer = Buffer.alloc(0)

    if (child && !child.killed) {
      try {
        child.kill(forceKill ? 'SIGKILL' : 'SIGTERM')
      } catch {
        // Process already exited
      }
      if (!forceKill) {
        const killTimer = setTimeout(() => {
          if (!child.killed) {
            try {
              child.kill('SIGKILL')
            } catch {
              // Ignore
            }
          }
        }, 2_000)
        killTimer.unref?.()
      }
    }
  }
}

const globalForCamera = globalThis as typeof globalThis & {
  __skiCameraStreamManager?: CameraStreamManager
}

function getManager(): CameraStreamManager {
  if (!globalForCamera.__skiCameraStreamManager) {
    globalForCamera.__skiCameraStreamManager = new CameraStreamManager()
  }
  return globalForCamera.__skiCameraStreamManager
}

export function subscribe(callback: FrameSubscriber): () => void {
  return getManager().subscribe(callback)
}

export function getSnapshot(timeoutMs = 8_000): Promise<Buffer | null> {
  return getManager().getSnapshot(timeoutMs)
}

export function getStatus(): CameraStatus {
  return getManager().getStatus()
}

export function isConfigured(): boolean {
  return getManager().isConfigured()
}
