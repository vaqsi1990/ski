type RateLimitEntry = {
  timestamps: number[]
}

const buckets = new Map<string, RateLimitEntry>()
let callsSincePrune = 0

function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  return 'unknown'
}

function pruneBuckets(now: number, maxWindowMs: number) {
  for (const [key, entry] of buckets.entries()) {
    const fresh = entry.timestamps.filter((ts) => now - ts < maxWindowMs)
    if (fresh.length === 0) {
      buckets.delete(key)
    } else {
      entry.timestamps = fresh
    }
  }
}

export function checkRateLimit(
  request: Request,
  bucket: string,
  maxRequests = 10,
  windowMs = 10 * 60 * 1000,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now()
  callsSincePrune += 1
  if (callsSincePrune >= 100) {
    callsSincePrune = 0
    pruneBuckets(now, Math.max(windowMs, 15 * 60 * 1000))
  }

  const ip = extractClientIp(request)
  const key = `${bucket}:${ip}`
  const entry = buckets.get(key) || { timestamps: [] }
  const active = entry.timestamps.filter((ts) => now - ts < windowMs)

  if (active.length >= maxRequests) {
    const oldest = active[0] ?? now
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
    entry.timestamps = active
    buckets.set(key, entry)
    return { allowed: false, retryAfterSec }
  }

  active.push(now)
  entry.timestamps = active
  buckets.set(key, entry)
  return { allowed: true, retryAfterSec: 0 }
}

export function isHoneypotTriggered(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false
  const record = body as Record<string, unknown>
  const website = typeof record.website === 'string' ? record.website.trim() : ''
  const company = typeof record.company === 'string' ? record.company.trim() : ''
  return website.length > 0 || company.length > 0
}
