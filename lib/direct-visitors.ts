import { addDaysYmd, extractPhoneSearchDigits, formatUtcYmd } from '@/lib/date-range'
import { type BookingPhotoCounts, summarizePhotoCounts } from '@/lib/booking-photos'
import { type AgreementSummary, summarizeAgreement } from '@/lib/rental-agreement'

export type DirectVisitorItem = {
  name: string
  pricePerDay: number
  quantity: number
}

export type DirectVisitorParticipant = {
  customerName: string
  phoneNumber: string
  personalId: string
  items?: DirectVisitorItem[]
}

export type DirectVisitorStatusValue = 'ACTIVE' | 'RETURNED'

export type DirectVisitorDto = {
  id: string
  customerName: string
  phoneNumber: string
  personalId: string
  participants: DirectVisitorParticipant[]
  visitDate: string
  endDate: string
  days: number
  numberOfPeople: number
  items: DirectVisitorItem[]
  itemsSummary: string
  dailySubtotal: number
  totalPrice: number
  status: DirectVisitorStatusValue
  notes: string | null
  photoCounts: BookingPhotoCounts
  agreement: AgreementSummary
  createdAt: string
  updatedAt: string
}

export type VisitorStatsRange = 'today' | 'week' | 'month' | 'all' | 'custom'

export type VisitorStatsResponse = {
  range: VisitorStatsRange
  dateFrom: string | null
  dateTo: string | null
  website: {
    people: number
    orders: number
    rentalsPeople: number
    lessonsPeople: number
    revenue: number
    percent: number
  }
  direct: {
    people: number
    orders: number
    revenue: number
    percent: number
  }
  total: {
    people: number
    orders: number
    revenue: number
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID_RE.test(value)
}

export function sanitizeDirectVisitorItems(raw: unknown): DirectVisitorItem[] {
  if (!Array.isArray(raw) || raw.length === 0) return []

  const result: DirectVisitorItem[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') return []
    const record = entry as Record<string, unknown>

    const name = typeof record.name === 'string' ? record.name.trim() : ''
    if (!name) return []

    const rawPrice =
      typeof record.pricePerDay === 'number'
        ? record.pricePerDay
        : typeof record.pricePerDay === 'string' && record.pricePerDay.trim() !== ''
          ? Number(record.pricePerDay)
          : NaN
    if (!Number.isFinite(rawPrice) || rawPrice < 0) return []
    const pricePerDay = Math.round(rawPrice * 100) / 100

    let quantity = 1
    if (record.quantity !== undefined && record.quantity !== null && record.quantity !== '') {
      const rawQty = Number(record.quantity)
      if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 1000) return []
      quantity = rawQty
    }

    result.push({ name, pricePerDay, quantity })
  }

  return result
}

export function sanitizeOptionalDirectVisitorItems(raw: unknown): {
  valid: boolean
  items: DirectVisitorItem[]
} {
  if (raw === undefined || raw === null) {
    return { valid: true, items: [] }
  }
  if (!Array.isArray(raw)) {
    return { valid: false, items: [] }
  }
  if (raw.length === 0) {
    return { valid: true, items: [] }
  }
  const items = sanitizeDirectVisitorItems(raw)
  return { valid: items.length === raw.length, items }
}

export function sanitizeDirectVisitorParticipants(raw: unknown): DirectVisitorParticipant[] {
  if (!Array.isArray(raw) || raw.length === 0) return []
  const result: DirectVisitorParticipant[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') return []
    const record = entry as Record<string, unknown>
    const customerName = typeof record.customerName === 'string' ? record.customerName.trim() : ''
    if (!customerName) return []
    const phoneNumber = typeof record.phoneNumber === 'string' ? record.phoneNumber.trim() : ''
    const personalId = typeof record.personalId === 'string' ? record.personalId.trim() : ''
    if (record.items !== undefined) {
      const { valid, items } = sanitizeOptionalDirectVisitorItems(record.items)
      if (!valid) return []
      result.push({ customerName, phoneNumber, personalId, items })
    } else {
      result.push({ customerName, phoneNumber, personalId })
    }
  }
  return result
}

export function parseStoredItems(raw: unknown): DirectVisitorItem[] {
  if (!Array.isArray(raw)) return []
  const items: DirectVisitorItem[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    const rawPrice = Number(record.pricePerDay)
    const rawQty = record.quantity === undefined || record.quantity === null ? 1 : Number(record.quantity)
    if (!name || !Number.isFinite(rawPrice) || rawPrice < 0) continue
    const quantity = Number.isInteger(rawQty) && rawQty >= 1 ? rawQty : 1
    items.push({
      name,
      pricePerDay: Math.round(rawPrice * 100) / 100,
      quantity,
    })
  }
  return items
}

export function parseStoredParticipants(
  raw: unknown,
  fallback: DirectVisitorParticipant,
  fallbackItems?: DirectVisitorItem[],
): DirectVisitorParticipant[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [
      {
        ...fallback,
        ...(fallbackItems ? { items: fallbackItems } : {}),
      },
    ]
  }
  const parsed: DirectVisitorParticipant[] = []
  let hasAnyStoredItems = false
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const customerName = typeof record.customerName === 'string' ? record.customerName.trim() : ''
    const phoneNumber = typeof record.phoneNumber === 'string' ? record.phoneNumber.trim() : ''
    const personalId = typeof record.personalId === 'string' ? record.personalId.trim() : ''
    if (!customerName && !phoneNumber && !personalId) continue
    const hasItemsArray = Array.isArray(record.items)
    if (hasItemsArray) hasAnyStoredItems = true
    parsed.push({
      customerName,
      phoneNumber,
      personalId,
      ...(hasItemsArray ? { items: parseStoredItems(record.items) } : {}),
    })
  }
  if (parsed.length === 0) {
    return [
      {
        ...fallback,
        ...(fallbackItems ? { items: fallbackItems } : {}),
      },
    ]
  }
  if (!hasAnyStoredItems && fallbackItems && fallbackItems.length > 0) {
    return parsed.map((p, idx) => ({
      ...p,
      items: idx === 0 ? fallbackItems : [],
    }))
  }
  return parsed
}

export function flattenParticipantItems(participants: DirectVisitorParticipant[]): DirectVisitorItem[] {
  return participants.flatMap((p) => p.items ?? [])
}

export function calculateDailySubtotal(items: DirectVisitorItem[]): number {
  const sum = items.reduce((acc, item) => acc + item.pricePerDay * item.quantity, 0)
  return Math.round(sum * 100) / 100
}

export function calculateDirectVisitorTotal(items: DirectVisitorItem[], days: number): number {
  const safeDays = Number.isFinite(days) && days >= 1 ? days : 1
  return Math.round(calculateDailySubtotal(items) * safeDays * 100) / 100
}

export function formatGelCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0
  const sign = safe < 0 ? '-' : ''
  const fixed = Math.abs(safe).toFixed(2)
  const [intPart, decPart] = fixed.split('.')
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${sign}${grouped}.${decPart} ₾`
}

export function formatDirectVisitorItemsSummary(items: DirectVisitorItem[]): string {
  if (items.length === 0) return '—'
  return items
    .map((item) => {
      const qtyPrefix = item.quantity > 1 ? `${item.quantity}× ` : ''
      return `${qtyPrefix}${item.name} (${item.pricePerDay} ₾/d)`
    })
    .join(', ')
}

export function resolveRentalGuestCount(numberOfPeople: string | null, participants: unknown): number {
  const parsed = numberOfPeople ? parseInt(numberOfPeople, 10) : NaN
  if (Number.isInteger(parsed) && parsed > 0) return parsed
  if (Array.isArray(participants) && participants.length > 0) return participants.length
  return 1
}

export type DirectVisitorRecord = {
  id: string
  customerName: string
  phoneNumber: string
  personalId: string
  participants?: unknown
  visitDate: Date
  days: number
  numberOfPeople: number
  items: unknown
  totalPrice: number
  status: string
  notes: string | null
  photos?: Array<{ phase: string }>
  agreement?: {
    id: string
    status: string
    token: string
    signedAt: Date | null
    signerName: string | null
  } | null
  createdAt: Date
  updatedAt: Date
}

export function formatDirectVisitor(record: DirectVisitorRecord): DirectVisitorDto {
  const visitDate = formatUtcYmd(record.visitDate)
  const endDate = addDaysYmd(visitDate, Math.max(0, record.days - 1))
  const recordItems = parseStoredItems(record.items)
  const participants = parseStoredParticipants(
    record.participants,
    {
      customerName: record.customerName,
      phoneNumber: record.phoneNumber,
      personalId: record.personalId,
    },
    recordItems,
  )
  const flattened = flattenParticipantItems(participants)
  const effectiveItems = flattened.length > 0 ? flattened : recordItems
  return {
    id: record.id,
    customerName: record.customerName,
    phoneNumber: record.phoneNumber,
    personalId: record.personalId,
    participants,
    visitDate,
    endDate,
    days: record.days,
    numberOfPeople: record.numberOfPeople,
    items: effectiveItems,
    itemsSummary: formatDirectVisitorItemsSummary(effectiveItems),
    dailySubtotal: calculateDailySubtotal(effectiveItems),
    totalPrice: Math.round(record.totalPrice * 100) / 100,
    status: record.status === 'RETURNED' ? 'RETURNED' : 'ACTIVE',
    notes: record.notes,
    photoCounts: summarizePhotoCounts(record.photos ?? []),
    agreement: summarizeAgreement(record.agreement),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  }
}

export function matchesDirectVisitorTokens(
  visitor: DirectVisitorRecord,
  tokens: string[],
): boolean {
  if (tokens.length === 0) return true
  const items = parseStoredItems(visitor.items)
  const participants = parseStoredParticipants(
    visitor.participants,
    {
      customerName: visitor.customerName,
      phoneNumber: visitor.phoneNumber,
      personalId: visitor.personalId,
    },
    items,
  )
  const participantItems = flattenParticipantItems(participants)
  const haystack = [
    visitor.customerName,
    visitor.phoneNumber,
    visitor.phoneNumber.replace(/\D/g, ''),
    visitor.personalId,
    visitor.notes ?? '',
    ...participants.flatMap((p) => [
      p.customerName,
      p.phoneNumber,
      p.phoneNumber.replace(/\D/g, ''),
      p.personalId,
    ]),
    ...items.map((item) => item.name),
    ...participantItems.map((item) => item.name),
  ]
    .join(' ')
    .toLowerCase()
  return tokens.every((token) => {
    const lower = token.toLowerCase()
    if (haystack.includes(lower)) return true
    const phoneDigits = extractPhoneSearchDigits(token)
    return phoneDigits !== null && haystack.includes(phoneDigits)
  })
}
