type RateLimitEntry = {
  timestamps: number[]
}

const MAX_BUCKETS = 5000
const buckets = new Map<string, RateLimitEntry>()
let callsSincePrune = 0

export function extractClientIp(request: Request): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for')?.split(',').pop()?.trim()
  if (vercelIp) return vercelIp

  const cfIp = request.headers.get('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp

  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp

  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    // Use the rightmost entry (appended by the closest trusted reverse proxy) rather than leftmost client-spoofable entry
    const parts = forwarded.split(',').map((s) => s.trim()).filter(Boolean)
    const last = parts[parts.length - 1]
    if (last) return last
  }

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
  if (buckets.size > MAX_BUCKETS) {
    const overflow = buckets.size - MAX_BUCKETS
    let deleted = 0
    for (const key of buckets.keys()) {
      buckets.delete(key)
      deleted += 1
      if (deleted >= overflow) break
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
  if (callsSincePrune >= 100 || buckets.size >= MAX_BUCKETS) {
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
