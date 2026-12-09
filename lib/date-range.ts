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
  const [, y, m, d] = match
  return [Number(y), Number(m), Number(d)]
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
