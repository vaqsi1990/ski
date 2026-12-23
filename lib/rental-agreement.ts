import crypto from 'node:crypto'
import { addDaysYmd, formatTbilisiYmd, formatUtcYmd, inclusiveDaysYmd } from '@/lib/date-range'
import {
  flattenParticipantItems,
  parseStoredItems,
  parseStoredParticipants,
  resolveRentalGuestCount,
} from '@/lib/direct-visitors'
import { formatItemSpecsSummary } from '@/lib/item-specs'

export type AgreementLocale = 'ka' | 'en' | 'ru'
export type AgreementStatusValue = 'PENDING' | 'SIGNED'

export type AgreementSummary = {
  id: string
  status: AgreementStatusValue
  token: string
  signedAt: string | null
  signerName: string | null
} | null

export type AgreementSnapshotItem = {
  label: string
  quantity: number
  details?: string | null
}

export type AgreementSnapshotParticipant = {
  name: string
  phoneNumber?: string
  personalId?: string
}

export type AgreementSnapshot = {
  source: 'BOOKING' | 'DIRECT_VISITOR'
  reference: string
  customerName: string
  phoneNumber: string
  personalId: string
  startDate: string
  endDate: string
  days: number
  numberOfPeople: number
  participants: AgreementSnapshotParticipant[]
  items: AgreementSnapshotItem[]
  totalPrice: number
  notes?: string | null
}

export type RentalAgreementDto = {
  id: string
  token: string
  bookingId: string | null
  directVisitorId: string | null
  status: AgreementStatusValue
  locale: AgreementLocale
  contractVersion: string
  snapshot: AgreementSnapshot
  termsText: string | null
  signerName: string | null
  signerPersonalId: string | null
  signatureDataUrl: string | null
  signedAt: string | null
  signerIp: string | null
  signerUserAgent: string | null
  createdAt: string
  updatedAt: string
}

export type PublicRentalAgreementDto = {
  id: string
  token: string
  status: AgreementStatusValue
  locale: AgreementLocale
  contractVersion: string
  snapshot: AgreementSnapshot
  termsText: string | null
  signerName: string | null
  signerPersonalId: string | null
  signatureDataUrl: string | null
  signedAt: string | null
  createdAt: string
}

export type AgreementTermsClause = {
  heading: string
  body: string
}

export type AgreementTermsContent = {
  title: string
  subtitle: string
  shopLine: string
  clauses: AgreementTermsClause[]
  plainText: string
}

export function normalizeAgreementLocale(value: unknown): AgreementLocale {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'ka' || normalized === 'en' || normalized === 'ru') {
      return normalized
    }
  }
  return 'en'
}

export function generateAgreementToken(): string {
  return crypto.randomBytes(24).toString('base64url')
}

export function summarizeAgreement(
  agreement:
    | {
        id: string
        status: string
        token: string
        signedAt: Date | null
        signerName: string | null
      }
    | null
    | undefined,
): AgreementSummary {
  if (!agreement) return null
  return {
    id: agreement.id,
    status: agreement.status === 'SIGNED' ? 'SIGNED' : 'PENDING',
    token: agreement.token,
    signedAt: agreement.signedAt ? agreement.signedAt.toISOString() : null,
    signerName: agreement.signerName ?? null,
  }
}

export function areAgreementSummariesEqual(
  a: AgreementSummary | undefined,
  b: AgreementSummary,
): boolean {
  if (a === undefined) return false
  if (a === null && b === null) return true
  if (!a || !b) return false
  return (
    a.id === b.id &&
    a.status === b.status &&
    a.token === b.token &&
    a.signedAt === b.signedAt &&
    a.signerName === b.signerName
  )
}

const BIDI_CONTROL_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g

export function stripBidiChars(value: string): string {
  return value.replace(BIDI_CONTROL_RE, '').replace(/\u00A0/g, ' ')
}

function normalizeSnapshot(raw: unknown): AgreementSnapshot {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const participantsRaw = Array.isArray(obj.participants) ? obj.participants : []
  const itemsRaw = Array.isArray(obj.items) ? obj.items : []

  return {
    source: obj.source === 'DIRECT_VISITOR' ? 'DIRECT_VISITOR' : 'BOOKING',
    reference: typeof obj.reference === 'string' ? stripBidiChars(obj.reference) : '',
    customerName: typeof obj.customerName === 'string' ? stripBidiChars(obj.customerName) : '',
    phoneNumber: typeof obj.phoneNumber === 'string' ? stripBidiChars(obj.phoneNumber) : '',
    personalId: typeof obj.personalId === 'string' ? stripBidiChars(obj.personalId) : '',
    startDate: typeof obj.startDate === 'string' ? obj.startDate : '',
    endDate: typeof obj.endDate === 'string' ? obj.endDate : '',
    days: typeof obj.days === 'number' && Number.isFinite(obj.days) ? obj.days : 1,
    numberOfPeople:
      typeof obj.numberOfPeople === 'number' && Number.isFinite(obj.numberOfPeople)
        ? obj.numberOfPeople
        : 1,
    participants: participantsRaw
      .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
      .map((entry) => {
        const cleanPhone =
          typeof entry.phoneNumber === 'string' ? stripBidiChars(entry.phoneNumber) : ''
        const cleanPid =
          typeof entry.personalId === 'string' ? stripBidiChars(entry.personalId) : ''
        return {
          name: typeof entry.name === 'string' ? stripBidiChars(entry.name) : '',
          ...(cleanPhone ? { phoneNumber: cleanPhone } : {}),
          ...(cleanPid ? { personalId: cleanPid } : {}),
        }
      }),
    items: itemsRaw
      .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
      .map((entry) => {
        const cleanDetails =
          typeof entry.details === 'string' ? stripBidiChars(entry.details) : ''
        return {
          label: typeof entry.label === 'string' ? stripBidiChars(entry.label) : '',
          quantity:
            typeof entry.quantity === 'number' && Number.isFinite(entry.quantity)
              ? entry.quantity
              : 1,
          ...(cleanDetails ? { details: cleanDetails } : {}),
        }
      }),
    totalPrice:
      typeof obj.totalPrice === 'number' && Number.isFinite(obj.totalPrice) ? obj.totalPrice : 0,
    ...(typeof obj.notes === 'string' && stripBidiChars(obj.notes)
      ? { notes: stripBidiChars(obj.notes) }
      : {}),
  }
}

export type RentalAgreementRecord = {
  id: string
  token: string
  bookingId: string | null
  directVisitorId: string | null
  status: string
  locale: string
  contractVersion: string
  snapshot: unknown
  termsText: string | null
  signerName: string | null
  signerPersonalId: string | null
  signatureDataUrl: string | null
  signedAt: Date | null
  signerIp: string | null
  signerUserAgent: string | null
  createdAt: Date
  updatedAt: Date
}

export function toRentalAgreementDto(record: RentalAgreementRecord): RentalAgreementDto {
  return {
    id: record.id,
    token: record.token,
    bookingId: record.bookingId,
    directVisitorId: record.directVisitorId,
    status: record.status === 'SIGNED' ? 'SIGNED' : 'PENDING',
    locale: normalizeAgreementLocale(record.locale),
    contractVersion: record.contractVersion,
    snapshot: normalizeSnapshot(record.snapshot),
    termsText: record.termsText,
    signerName: record.signerName,
    signerPersonalId: record.signerPersonalId,
    signatureDataUrl: record.signatureDataUrl,
    signedAt: record.signedAt ? record.signedAt.toISOString() : null,
    signerIp: record.signerIp,
    signerUserAgent: record.signerUserAgent,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  }
}

export function toPublicRentalAgreementDto(
  record: RentalAgreementRecord,
): PublicRentalAgreementDto {
  return {
    id: record.id,
    token: record.token,
    status: record.status === 'SIGNED' ? 'SIGNED' : 'PENDING',
    locale: normalizeAgreementLocale(record.locale),
    contractVersion: record.contractVersion,
    snapshot: normalizeSnapshot(record.snapshot),
    termsText: record.termsText,
    signerName: record.signerName,
    signerPersonalId: record.signerPersonalId,
    signatureDataUrl: record.signatureDataUrl,
    signedAt: record.signedAt ? record.signedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
  }
}

export function buildBookingAgreementSnapshot(booking: {
  bookingNumber: string
  firstName: string
  lastName: string
  phoneNumber: string
  personalId: string
  numberOfPeople: string | null
  participants: unknown
  startDate: Date
  endDate: Date
  totalPrice: number
  products: Array<{
    quantity: number
    unitPrice?: number | null
    details: unknown
    product: {
      type: string
      size: string | null
      standard: boolean
      professional: boolean
    }
  }>
}): AgreementSnapshot {
  const startDate = formatTbilisiYmd(booking.startDate)
  const endDate = formatTbilisiYmd(booking.endDate)
  const days = Math.max(1, inclusiveDaysYmd(startDate, endDate))
  const customerName = `${booking.firstName} ${booking.lastName}`.trim()
  const numberOfPeople = resolveRentalGuestCount(booking.numberOfPeople, booking.participants)

  const parsedParticipants: AgreementSnapshotParticipant[] = []
  if (Array.isArray(booking.participants)) {
    for (const entry of booking.participants) {
      if (!entry || typeof entry !== 'object') continue
      const p = entry as Record<string, unknown>
      const first = typeof p.firstName === 'string' ? p.firstName.trim() : ''
      const last = typeof p.lastName === 'string' ? p.lastName.trim() : ''
      const fullName = `${first} ${last}`.trim()
      if (!fullName) continue
      const phone = typeof p.phoneNumber === 'string' ? p.phoneNumber.trim() : ''
      const pid = typeof p.personalId === 'string' ? p.personalId.trim() : ''
      parsedParticipants.push({
        name: fullName,
        ...(phone ? { phoneNumber: phone } : {}),
        ...(pid ? { personalId: pid } : {}),
      })
    }
  }
  if (parsedParticipants.length === 0) {
    parsedParticipants.push({
      name: customerName,
      ...(booking.phoneNumber ? { phoneNumber: booking.phoneNumber } : {}),
      ...(booking.personalId ? { personalId: booking.personalId } : {}),
    })
  }

  const items: AgreementSnapshotItem[] = booking.products.map((bp) => {
    const typeLabel = bp.product.type
      .toLowerCase()
      .split('_')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ')
    const tier = bp.product.professional
      ? 'Pro'
      : bp.product.standard
        ? 'Standard'
        : ''
    const specs = formatItemSpecsSummary(bp.details)
    const sizeNote = !specs && bp.product.size ? bp.product.size : ''
    const priceNote = bp.unitPrice != null ? `${bp.unitPrice} GEL/day` : ''
    const detailParts = [tier, priceNote, sizeNote, specs].filter(Boolean)
    return {
      label: typeLabel,
      quantity: bp.quantity,
      ...(detailParts.length > 0 ? { details: detailParts.join(' · ') } : {}),
    }
  })

  return {
    source: 'BOOKING',
    reference: booking.bookingNumber,
    customerName,
    phoneNumber: booking.phoneNumber,
    personalId: booking.personalId,
    startDate,
    endDate,
    days,
    numberOfPeople,
    participants: parsedParticipants,
    items,
    totalPrice: Math.round(booking.totalPrice * 100) / 100,
  }
}

export function buildDirectVisitorAgreementSnapshot(visitor: {
  customerName: string
  phoneNumber: string
  personalId: string
  participants: unknown
  visitDate: Date
  days: number
  numberOfPeople: number
  items: unknown
  totalPrice: number
  notes: string | null
}): AgreementSnapshot {
  const startDate = formatUtcYmd(visitor.visitDate)
  const safeDays = Math.max(1, visitor.days)
  const endDate = addDaysYmd(startDate, safeDays - 1)

  const recordItems = parseStoredItems(visitor.items)
  const storedParticipants = parseStoredParticipants(
    visitor.participants,
    {
      customerName: visitor.customerName,
      phoneNumber: visitor.phoneNumber,
      personalId: visitor.personalId,
    },
    recordItems,
  )
  const flattened = flattenParticipantItems(storedParticipants)
  const effectiveItems = flattened.length > 0 ? flattened : recordItems

  const participants: AgreementSnapshotParticipant[] = storedParticipants.map((p) => ({
    name: p.customerName,
    ...(p.phoneNumber ? { phoneNumber: p.phoneNumber } : {}),
    ...(p.personalId ? { personalId: p.personalId } : {}),
  }))

  const items: AgreementSnapshotItem[] = effectiveItems.map((item) => ({
    label: item.name,
    quantity: item.quantity,
    details: `${item.pricePerDay} GEL / day`,
  }))

  return {
    source: 'DIRECT_VISITOR',
    reference: 'DIRECT',
    customerName: visitor.customerName,
    phoneNumber: visitor.phoneNumber,
    personalId: visitor.personalId,
    startDate,
    endDate,
    days: safeDays,
    numberOfPeople: Math.max(1, visitor.numberOfPeople),
    participants,
    items,
    totalPrice: Math.round(visitor.totalPrice * 100) / 100,
    ...(visitor.notes ? { notes: visitor.notes } : {}),
  }
}

const TERMS_BY_LOCALE: Record<AgreementLocale, Omit<AgreementTermsContent, 'plainText'>> = {
  en: {
    title: 'Equipment Rental & Liability Agreement',
    subtitle: 'Please review the rental summary and terms below, then sign with your finger.',
    shopLine: 'Ski Rent Fanatic · New Gudauri, Redco IV Block & Redco Loft 2',
    clauses: [
      {
        heading: '1. Equipment Condition & Inspection',
        body: 'The Renter confirms they have inspected the rented ski/snowboard equipment, boots, bindings, clothing, and accessories listed above and received them in clean, safe, and serviceable condition. Any existing scratches or marks have been noted prior to departure.',
      },
      {
        heading: '2. Safe Use & Assumption of Risk',
        body: 'Skiing, snowboarding, and mountain activities carry inherent risks of personal injury or property damage. The Renter accepts full responsibility for safe use of the equipment, agrees to follow resort safety rules, and releases Ski Rent Fanatic from liability for injuries arising from normal or improper use.',
      },
      {
        heading: '3. Damage, Loss & Theft Responsibility',
        body: 'The Renter is fully responsible for the rented equipment until it is returned and checked in by shop staff. In the event of breakage, severe base/edge damage beyond normal wear, loss, or theft, the Renter agrees to cover the repair or replacement cost.',
      },
      {
        heading: '4. Return Schedule & Late Fees',
        body: 'Equipment must be returned by the end of the agreed rental period (before shop closing time on the return date). Late returns are billed at the daily rental rate for each additional day. Equipment may not be transferred or sub-rented to third parties.',
      },
      {
        heading: '5. Personal Information & Electronic Signature',
        body: 'The Renter confirms that the name, ID/passport number, and contact details provided are accurate, and agrees that this electronic signature has the same binding effect as a handwritten signature for this rental.',
      },
    ],
  },
  ka: {
    title: 'აღჭურვილობის ქირავნობისა და პასუხისმგებლობის ხელშეკრულება',
    subtitle: 'გთხოვთ გაეცნოთ ქირავნობის დეტალებსა და პირობებს და მოაწეროთ ხელი თითით.',
    shopLine: 'Ski Rent Fanatic · ახალი გუდაური, რედკო IV ბლოკი და რედკო ლოფტ 2',
    clauses: [
      {
        heading: '1. აღჭურვილობის მდგომარეობა და შემოწმება',
        body: 'დამქირავებელი ადასტურებს, რომ შეამოწმა ზემოთ ჩამოთვლილი თხილამურები/სნოუბორდი, ფეხსაცმელი, სამაგრები, ტანსაცმელი და აქსესუარები და ჩაიბარა გამართულ, სუფთა და უსაფრთხო მდგომარეობაში. არსებული ნაკაწრები ან შენიშვნები დაფიქსირებულია გაცემამდე.',
      },
      {
        heading: '2. უსაფრთხო გამოყენება და რისკზე პასუხისმგებლობა',
        body: 'სათხილამურო სპორტი და მთაში სრიალი დაკავშირებულია ტრავმის რისკთან. დამქირავებელი იღებს სრულ პასუხისმგებლობას აღჭურვილობის უსაფრთხო გამოყენებაზე, კურორტის წესების დაცვაზე და ათავისუფლებს Ski Rent Fanatic-ს სრიალისას მიღებული დაზიანებების პასუხისმგებლობისგან.',
      },
      {
        heading: '3. დაზიანება, დაკარგვა და ქურდობა',
        body: 'დამქირავებელი სრულად აგებს პასუხს აღჭურვილობაზე მის უკან დაბრუნებამდე და თანამშრომლის მიერ ჩაბარებამდე. გატეხვის, ნორმალურ ცვეთაზე მეტი მძიმე დაზიანების, დაკარგვის ან ქურდობის შემთხვევაში დამქირავებელი ანაზღაურებს შეკეთების ან ჩანაცვლების ღირებულებას.',
      },
      {
        heading: '4. დაბრუნების ვადა და დაგვიანება',
        body: 'აღჭურვილობა უნდა დაბრუნდეს შეთანხმებული ვადის ამოწურვამდე (დაბრუნების დღეს მაღაზიის დაკეტვამდე). დაგვიანების შემთხვევაში ყოველ დამატებით დღეზე დაირიცხება დღიური ტარიფი. აღჭურვილობის მესამე პირზე გადაცემა დაუშვებელია.',
      },
      {
        heading: '5. პერსონალური მონაცემები და ელექტრონული ხელმოწერა',
        body: 'დამქირავებელი ადასტურებს მითითებული სახელის, პირადი/პასპორტის ნომრისა და საკონტაქტო მონაცემების სისწორეს და ეთანხმება, რომ ეს ელექტრონული ხელმოწერა ტოლფასია ხელნაწერი ხელმოწერისა.',
      },
    ],
  },
  ru: {
    title: 'Договор аренды снаряжения и ответственности',
    subtitle: 'Пожалуйста, ознакомьтесь с деталями аренды и условиями ниже, затем распишитесь пальцем.',
    shopLine: 'Ski Rent Fanatic · Новый Гудаури, Redco IV Блок и Redco Loft 2',
    clauses: [
      {
        heading: '1. Состояние и осмотр снаряжения',
        body: 'Арендатор подтверждает, что осмотрел перечисленные выше лыжи/сноуборд, ботинки, крепления, одежду и аксессуары и получил их в чистом, исправном и безопасном состоянии. Все имеющиеся царапины и дефекты зафиксированы до выдачи.',
      },
      {
        heading: '2. Безопасное использование и принятие рисков',
        body: 'Катание на лыжах и сноуборде связано с естественным риском травм. Арендатор принимает полную ответственность за соблюдение правил курорта и безопасное использование снаряжения и освобождает Ski Rent Fanatic от ответственности за травмы при катании.',
      },
      {
        heading: '3. Повреждение, утеря и кража',
        body: 'Арендатор несёт полную материальную ответственность за снаряжение до его возврата и приёмки сотрудником проката. В случае поломки, серьёзного повреждения скользяка/кантов сверх естественного износа, утери или кражи Арендатор обязуется возместить стоимость ремонта или замены.',
      },
      {
        heading: '4. Сроки возврата и продление',
        body: 'Снаряжение необходимо вернуть по окончании согласованного срока аренды (до закрытия проката в день возврата). За каждый день просрочки начисляется суточная стоимость аренды. Передача снаряжения третьим лицам запрещена.',
      },
      {
        heading: '5. Персональные данные и электронная подпись',
        body: 'Арендатор подтверждает достоверность указанных имени, номера паспорта/ID и контактных данных и соглашается, что данная электронная подпись имеет ту же юридическую силу, что и собственноручная подпись.',
      },
    ],
  },
}

export function getAgreementTerms(locale: AgreementLocale): AgreementTermsContent {
  const base = TERMS_BY_LOCALE[locale] ?? TERMS_BY_LOCALE.en
  const plainText = [
    base.title,
    base.shopLine,
    '',
    ...base.clauses.flatMap((c) => [c.heading, c.body, '']),
  ].join('\n')

  return {
    ...base,
    plainText: plainText.trim(),
  }
}

export function stripTermsHeader(termsText: string, title: string, shopLine: string): string {
  const lines = termsText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const normTitle = title.trim()
  const normShop = shopLine.trim()
  let idx = 0

  while (idx < lines.length && !lines[idx].trim()) {
    idx += 1
  }
  if (idx < lines.length && normTitle && lines[idx].trim() === normTitle) {
    idx += 1
  }
  while (idx < lines.length && !lines[idx].trim()) {
    idx += 1
  }
  if (
    idx < lines.length &&
    (lines[idx].trim() === normShop || lines[idx].trim().startsWith('Ski Rent Fanatic ·'))
  ) {
    idx += 1
  }
  while (idx < lines.length && !lines[idx].trim()) {
    idx += 1
  }

  return lines.slice(idx).join('\n').trim()
}

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,'
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/
const MIN_SIGNATURE_BYTES = 200
const MAX_SIGNATURE_BYTES = 250 * 1024

export function validateSignatureDataUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed.startsWith(PNG_DATA_URL_PREFIX)) return null

  const base64Part = trimmed.slice(PNG_DATA_URL_PREFIX.length)
  if (!base64Part || !BASE64_RE.test(base64Part)) return null

  const buffer = Buffer.from(base64Part, 'base64')
  if (buffer.byteLength < MIN_SIGNATURE_BYTES || buffer.byteLength > MAX_SIGNATURE_BYTES) {
    return null
  }

  // Verify PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] !== 0x89 ||
    buffer[1] !== 0x50 ||
    buffer[2] !== 0x4e ||
    buffer[3] !== 0x47 ||
    buffer[4] !== 0x0d ||
    buffer[5] !== 0x0a ||
    buffer[6] !== 0x1a ||
    buffer[7] !== 0x0a
  ) {
    return null
  }

  return `${PNG_DATA_URL_PREFIX}${base64Part}`
}

export type AgreementUiCopy = {
  walkInBadge: string
  rentalDetailsTitle: string
  termsTitle: string
  signatureTitle: string
  acceptCheckbox: string
  drawSignatureLabel: string
  signaturePlaceholder: string
  clearSignature: string
  signatureCaptured: string
  submitButton: string
  submitting: string
  exitStaff: string
  handBackTitle: string
  handBackDesc: string
  returnToAdmin: string
  fields: {
    renter: string
    phone: string
    personalId: string
    dates: string
    daysUnit: string
    participants: string
    equipment: string
    totalPrice: string
    signerName: string
    signerNamePlaceholder: string
    signerPersonalId: string
    signerPersonalIdPlaceholder: string
    signedAt: string
  }
  errors: {
    nameRequired: string
    acceptRequired: string
    signatureRequired: string
    submitFailed: string
  }
}

const UI_COPY_BY_LOCALE: Record<AgreementLocale, AgreementUiCopy> = {
  en: {
    walkInBadge: 'Walk-in Rental',
    rentalDetailsTitle: 'Rental Summary',
    termsTitle: 'Terms & Conditions',
    signatureTitle: 'Signature',
    acceptCheckbox:
      'I confirm that the rental items and personal details above are accurate, and I accept all terms & liability conditions of this rental agreement.',
    drawSignatureLabel: 'Sign below with your finger',
    signaturePlaceholder: 'Sign here with your finger',
    clearSignature: 'Clear',
    signatureCaptured: 'Signature captured',
    submitButton: 'Confirm & Sign Agreement',
    submitting: 'Saving signature...',
    exitStaff: 'Exit',
    handBackTitle: 'Agreement Signed!',
    handBackDesc: 'Thank you, {name}. Please hand this device back to our staff.',
    returnToAdmin: 'Return to Admin',
    fields: {
      renter: 'Renter',
      phone: 'Phone',
      personalId: 'ID / Passport',
      dates: 'Rental Dates',
      daysUnit: 'day(s)',
      participants: 'Guests',
      equipment: 'Equipment',
      totalPrice: 'Total Price',
      signerName: 'Full Name',
      signerNamePlaceholder: 'Enter your full name',
      signerPersonalId: 'ID / Passport Number',
      signerPersonalIdPlaceholder: 'Optional if already provided',
      signedAt: 'Signed at',
    },
    errors: {
      nameRequired: 'Please enter your full name.',
      acceptRequired: 'Please tick the checkbox to accept the rental terms.',
      signatureRequired: 'Please draw your signature in the box before submitting.',
      submitFailed: 'Failed to save signature. Please try again.',
    },
  },
  ka: {
    walkInBadge: 'ადგილზე ქირაობა',
    rentalDetailsTitle: 'ქირავნობის დეტალები',
    termsTitle: 'პირობები და წესები',
    signatureTitle: 'ხელმოწერა',
    acceptCheckbox:
      'ვადასტურებ, რომ ზემოთ მითითებული აღჭურვილობა და პერსონალური მონაცემები სწორია და ვეთანხმები ქირავნობის ხელშეკრულების ყველა პირობას.',
    drawSignatureLabel: 'მოაწერეთ ხელი თითით ქვემოთ',
    signaturePlaceholder: 'მოაწერეთ ხელი თითით აქ',
    clearSignature: 'გასუფთავება',
    signatureCaptured: 'ხელმოწერა დაფიქსირებულია',
    submitButton: 'დადასტურება და ხელმოწერა',
    submitting: 'ინახება...',
    exitStaff: 'დახურვა',
    handBackTitle: 'ხელშეკრულება ხელმოწერილია!',
    handBackDesc: 'გმადლობთ, {name}. გთხოვთ დაუბრუნოთ ეს მოწყობილობა თანამშრომელს.',
    returnToAdmin: 'ადმინში დაბრუნება',
    fields: {
      renter: 'დამქირავებელი',
      phone: 'ტელეფონი',
      personalId: 'პირადი / პასპორტის №',
      dates: 'ქირავნობის თარიღები',
      daysUnit: 'დღე',
      participants: 'სტუმრები',
      equipment: 'აღჭურვილობა',
      totalPrice: 'სულ ფასი',
      signerName: 'სრული სახელი და გვარი',
      signerNamePlaceholder: 'შეიყვანეთ სახელი და გვარი',
      signerPersonalId: 'პირადი / პასპორტის ნომერი',
      signerPersonalIdPlaceholder: 'არასავალდებულო თუ უკვე მითითებულია',
      signedAt: 'ხელმოწერის დრო',
    },
    errors: {
      nameRequired: 'გთხოვთ შეიყვანოთ თქვენი სახელი და გვარი.',
      acceptRequired: 'გთხოვთ მონიშნოთ პირობებზე თანხმობა.',
      signatureRequired: 'გთხოვთ მოაწეროთ ხელი ველში გაგზავნამდე.',
      submitFailed: 'ხელმოწერის შენახვა ვერ მოხერხდა. სცადეთ თავიდან.',
    },
  },
  ru: {
    walkInBadge: 'Оформление на месте',
    rentalDetailsTitle: 'Детали аренды',
    termsTitle: 'Условия аренды',
    signatureTitle: 'Подпись',
    acceptCheckbox:
      'Я подтверждаю, что указанные выше данные и список снаряжения верны, и принимаю все условия договора аренды и ответственности.',
    drawSignatureLabel: 'Распишитесь пальцем ниже',
    signaturePlaceholder: 'Распишитесь здесь пальцем',
    clearSignature: 'Очистить',
    signatureCaptured: 'Подпись добавлена',
    submitButton: 'Подтвердить и подписать',
    submitting: 'Сохранение подписи...',
    exitStaff: 'Закрыть',
    handBackTitle: 'Договор подписан!',
    handBackDesc: 'Спасибо, {name}. Пожалуйста, верните устройство сотруднику.',
    returnToAdmin: 'Вернуться в админку',
    fields: {
      renter: 'Арендатор',
      phone: 'Телефон',
      personalId: 'Паспорт / ID',
      dates: 'Даты аренды',
      daysUnit: 'дн.',
      participants: 'Гости',
      equipment: 'Снаряжение',
      totalPrice: 'Итого',
      signerName: 'Имя и фамилия',
      signerNamePlaceholder: 'Введите имя и фамилию',
      signerPersonalId: 'Номер паспорта / ID',
      signerPersonalIdPlaceholder: 'Необязательно, если уже указан',
      signedAt: 'Дата подписи',
    },
    errors: {
      nameRequired: 'Пожалуйста, введите имя и фамилию.',
      acceptRequired: 'Пожалуйста, подтвердите согласие с условиями.',
      signatureRequired: 'Пожалуйста, поставьте подпись в поле перед отправкой.',
      submitFailed: 'Не удалось сохранить подпись. Попробуйте ещё раз.',
    },
  },
}

export function getAgreementUiCopy(locale: AgreementLocale): AgreementUiCopy {
  return UI_COPY_BY_LOCALE[locale] ?? UI_COPY_BY_LOCALE.en
}
