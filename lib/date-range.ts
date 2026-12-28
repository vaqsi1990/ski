// Helpers for turning admin "YYYY-MM-DD" date filters into exact time bounds.
//
// Rental bookings are created in the browser from local-midnight Date objects and
// sent as ISO strings, so a booking for "10 Dec" made in Georgia is stored as
// 2026-12-09T20:00:00Z. Filtering with UTC day bounds therefore shifts results by a
// day. We interpret admin-selected dates in the business timezone instead.

// Asia/Tbilisi is UTC+4 all year round (no daylight saving time).
const BUSINESS_UTC_OFFSET_MS = 4 * 60 * 60 * 1000

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function parseYmd(value: string | null | undefined): [number, number, number] | null {
  if (!value) return null
  const match = YMD_RE.exec(value)
  if (!match) return null
  const [, yStr, mStr, dStr] = match
  const y = Number(yStr)
  const m = Number(mStr)
  const d = Number(dStr)
  if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null
  const check = new Date(Date.UTC(y, m - 1, d))
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return null
  }
  return [y, m, d]
}

export function isYmd(value: string | null | undefined): value is string {
  return parseYmd(value) !== null
}

/** Start of the given calendar day (00:00:00.000) in the business timezone. */
export function businessDayStart(ymd: string): Date | null {
  const parts = parseYmd(ymd)
  if (!parts) return null
  const [y, m, d] = parts
  return new Date(Date.UTC(y, m - 1, d) - BUSINESS_UTC_OFFSET_MS)
}

/** End of the given calendar day (23:59:59.999) in the business timezone. */
export function businessDayEnd(ymd: string): Date | null {
  const parts = parseYmd(ymd)
  if (!parts) return null
  const [y, m, d] = parts
  return new Date(Date.UTC(y, m - 1, d + 1) - BUSINESS_UTC_OFFSET_MS - 1)
}

/** Start of the given calendar day in UTC (for @db.Date columns such as Lesson.date). */
export function utcDayStart(ymd: string): Date | null {
  const parts = parseYmd(ymd)
  if (!parts) return null
  const [y, m, d] = parts
  return new Date(Date.UTC(y, m - 1, d))
}

/** End of the given calendar day in UTC (for @db.Date columns such as Lesson.date). */
export function utcDayEnd(ymd: string): Date | null {
  const parts = parseYmd(ymd)
  if (!parts) return null
  const [y, m, d] = parts
  return new Date(Date.UTC(y, m - 1, d + 1) - 1)
}

/** Normalises an optional from/to pair: drops invalid values and swaps reversed ranges. */
export function normalizeYmdRange(
  dateFrom: string | null | undefined,
  dateTo: string | null | undefined,
): { from: string | null; to: string | null } {
  let from = isYmd(dateFrom) ? dateFrom : null
  let to = isYmd(dateTo) ? dateTo : null
  if (from && to && from > to) {
    ;[from, to] = [to, from]
  }
  return { from, to }
}

/** Current calendar date ("YYYY-MM-DD") in the business timezone (Asia/Tbilisi, UTC+4). */
export function getTodayTbilisiYmd(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + BUSINESS_UTC_OFFSET_MS)
  const y = shifted.getUTCFullYear()
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const d = String(shifted.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export type AdminSortOption = 'upcoming' | 'created_desc' | 'date_asc' | 'date_desc'

export function parseAdminSort(value: string | null | undefined): AdminSortOption {
  if (value === 'created_desc' || value === 'date_asc' || value === 'date_desc' || value === 'upcoming') {
    return value
  }
  return 'upcoming'
}

/** Adds `deltaDays` to a "YYYY-MM-DD" calendar date and returns "YYYY-MM-DD". */
export function addDaysYmd(ymd: string, deltaDays: number): string {
  const parts = parseYmd(ymd)
  if (!parts) return ymd
  const [y, m, d] = parts
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return formatUtcYmd(dt)
}

/** Returns inclusive calendar days between `startYmd` and `endYmd`, or 0 if invalid/reversed. */
export function inclusiveDaysYmd(startYmd: string, endYmd: string): number {
  const start = parseYmd(startYmd)
  const end = parseYmd(endYmd)
  if (!start || !end) return 0
  const startUtc = Date.UTC(start[0], start[1] - 1, start[2])
  const endUtc = Date.UTC(end[0], end[1] - 1, end[2])
  if (endUtc < startUtc) return 0
  return Math.round((endUtc - startUtc) / 86_400_000) + 1
}

/** Formats a Date as "YYYY-MM-DD" using UTC components (for @db.Date columns). */
export function formatUtcYmd(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Formats a Date as "YYYY-MM-DD" in the business timezone (Asia/Tbilisi, UTC+4). */
export function formatTbilisiYmd(date: Date): string {
  return getTodayTbilisiYmd(date)
}

/** Current hour (0-23) in the business timezone (Asia/Tbilisi, UTC+4). */
export function getCurrentTbilisiHour(now: Date = new Date()): number {
  const shifted = new Date(now.getTime() + BUSINESS_UTC_OFFSET_MS)
  return shifted.getUTCHours()
}

/** Enumerates every calendar date ("YYYY-MM-DD") from `startYmd` through `endYmd` inclusive. */
export function enumerateYmdRange(
  startYmd: string,
  endYmd: string,
  maxDays = 60,
): string[] {
  if (!isYmd(startYmd) || !isYmd(endYmd) || endYmd < startYmd) return []
  const days: string[] = []
  let current = startYmd
  for (let i = 0; i < maxDays; i++) {
    days.push(current)
    if (current >= endYmd) break
    current = addDaysYmd(current, 1)
  }
  return days
}

/** Splits a search query on whitespace into up to 5 non-empty tokens. */
export function tokenizeSearch(raw: string | null | undefined): string[] {
  if (!raw) return []
  return raw
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
}

/** If a search token looks like a phone fragment with formatting (+, spaces, dashes, parens), returns its digits when non-empty and different from the raw token. */
export function extractPhoneSearchDigits(token: string): string | null {
  const digits = token.replace(/[\s+()\-]/g, '')
  if (digits.length >= 1 && digits !== token && /^\d+$/.test(digits)) {
    return digits
  }
  return null
}
