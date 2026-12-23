import { Resend } from 'resend'
import nodemailer from 'nodemailer'
import ka from '@/messages/ka.json'
import en from '@/messages/en.json'
import ru from '@/messages/ru.json'
import { formatItemSpecsSummary, isRepairProductType } from '@/lib/item-specs'

export type AppLocale = 'ka' | 'en' | 'ru'
export type EmailSendResult = { sent: boolean; error: string | null }

const catalogs = { ka, en, ru }
const SITE_URL = 'https://skirentfanatic.ge'
const WHATSAPP_URL = 'https://wa.me/995577614151'
const TIMEZONE = 'Asia/Tbilisi'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const copy = {
  ka: {
    pendingBookingSubject: (ref: string, item: string) => `ჯავშანი მიღებულია (${ref}) — ${item}`,
    bookingSubject: (item: string) => `ჯავშანი დადასტურებულია — ${item}`,
    cancelledBookingSubject: (ref: string) => `ჯავშანი გაუქმებულია (${ref}) — Ski Rent Fanatic`,
    pendingLessonSubject: (ref: string) => `გაკვეთილის მოთხოვნა მიღებულია (${ref}) — Ski Rent Fanatic`,
    lessonSubject: 'გაკვეთილი დადასტურებულია — Ski Rent Fanatic',
    cancelledLessonSubject: (ref: string) => `გაკვეთილი გაუქმებულია (${ref}) — Ski Rent Fanatic`,
    staffNewBookingSubject: (name: string, item: string) => `ახალი ჯავშანი — ${name} — ${item}`,
    staffBookingSubject: (name: string, item: string) => `დადასტურებული ჯავშანი — ${name} — ${item}`,
    staffCancelledBookingSubject: (name: string, ref: string) => `გაუქმებული ჯავშანი (${ref}) — ${name}`,
    staffNewLessonSubject: (name: string) => `ახალი გაკვეთილი — ${name}`,
    staffLessonSubject: (name: string) => `დადასტურებული გაკვეთილი — ${name}`,
    staffCancelledLessonSubject: (name: string, ref: string) => `გაუქმებული გაკვეთილი (${ref}) — ${name}`,
    greeting: (name: string) => `გამარჯობა, ${name}`,
    hello: 'გამარჯობა',
    pendingBookingIntro: 'მადლობა! თქვენი ჯავშნის მოთხოვნა მიღებულია და ჩვენი გუნდი მალე დაგიდასტურებთ.',
    bookingIntro: 'თქვენი ჯავშანი დადასტურებულია. ქვემოთ იხილავთ ჯავშნის დეტალებს.',
    cancelledBookingIntro: 'გაცნობებთ, რომ თქვენი ჯავშანი გაუქმებულია. თუ გსურთ ახალი ჯავშნის გაფორმება, დაგვიკავშირდით ნებისმიერ დროს.',
    pendingLessonIntro: 'მადლობა! თქვენი გაკვეთილის მოთხოვნა მიღებულია და ჩვენი გუნდი მალე დაგიდასტურებთ.',
    lessonIntro: 'თქვენი გაკვეთილი დადასტურებულია. ქვემოთ იხილავთ დეტალებს.',
    cancelledLessonIntro: 'გაცნობებთ, რომ თქვენი გაკვეთილის ჯავშანი გაუქმებულია. კითხვების შემთხვევაში დაგვიკავშირდით.',
    staffNewIntro: 'საიტიდან ახალი ჯავშანი შემოვიდა.',
    staffIntro: 'ჯავშანი დადასტურდა.',
    staffCancelledIntro: 'ჯავშანი გაუქმდა.',
    staffCancelledByClientIntro: 'კლიენტმა გააუქმა ჯავშანი ვებგვერდიდან.',
    reference: 'ჯავშნის ნომერი',
    bookingRefLabel: 'ჯავშნის კოდი',
    fullName: 'სახელი და გვარი',
    days: 'დღეების რაოდენობა',
    day: 'დღე',
    daysWord: 'დღე',
    pendingNote: 'სტატუსი: დასტურის მოლოდინში. დადასტურებისთანავე მიიღებთ საბოლოო შეტყობინებას.',
    confirmedNote: 'თქვენი ჯავშანი დადასტურებულია! გელით ახალ გუდაურში (Redco IV ბლოკი / Redco Loft 2).',
    cancelledNote: 'ეს ჯავშანი გაუქმებულია. გადახდა საჭირო არ არის — ახალი ჯავშნისთვის მოგვწერეთ WhatsApp-ში ან ეწვიეთ ვებგვერდს.',
    payOnSite: 'გადახდა ადგილზე — გაქირავების პუნქტში მისვლისას',
    checkStatusCta: 'სტატუსის შემოწმება',
    whatsappCta: 'მოგვწერეთ WhatsApp-ში',
    cancellation: 'ჯავშნის შეცვლის ან გაუქმების შემთხვევაში მოგვწერეთ ან დაგვირეკეთ ნომერზე +995 577 61 41 51.',
    contact: 'კონტაქტი',
    address: 'მისამართი',
    website: 'ვებგვერდი',
    footer: 'Ski Rent Fanatic · ახალი გუდაური, Redco IV ბლოკი / Redco Loft 2',
  },
  en: {
    pendingBookingSubject: (ref: string, item: string) => `Booking received (${ref}) — ${item}`,
    bookingSubject: (item: string) => `Booking confirmed — ${item}`,
    cancelledBookingSubject: (ref: string) => `Booking cancelled (${ref}) — Ski Rent Fanatic`,
    pendingLessonSubject: (ref: string) => `Lesson request received (${ref}) — Ski Rent Fanatic`,
    lessonSubject: 'Lesson confirmed — Ski Rent Fanatic',
    cancelledLessonSubject: (ref: string) => `Lesson cancelled (${ref}) — Ski Rent Fanatic`,
    staffNewBookingSubject: (name: string, item: string) => `New booking — ${name} — ${item}`,
    staffBookingSubject: (name: string, item: string) => `Confirmed booking — ${name} — ${item}`,
    staffCancelledBookingSubject: (name: string, ref: string) => `Cancelled booking (${ref}) — ${name}`,
    staffNewLessonSubject: (name: string) => `New lesson — ${name}`,
    staffLessonSubject: (name: string) => `Confirmed lesson — ${name}`,
    staffCancelledLessonSubject: (name: string, ref: string) => `Cancelled lesson (${ref}) — ${name}`,
    greeting: (name: string) => `Hello, ${name}`,
    hello: 'Hello',
    pendingBookingIntro: 'Thank you! We received your booking request and our team will confirm it shortly.',
    bookingIntro: 'Great news — your booking is confirmed. Your full reservation details are below.',
    cancelledBookingIntro: 'Your booking has been cancelled. If you would like to rebook or adjust your dates, feel free to contact us anytime.',
    pendingLessonIntro: 'Thank you! We received your lesson request and our team will confirm it shortly.',
    lessonIntro: 'Great news — your ski/snowboard lesson is confirmed. Full details are below.',
    cancelledLessonIntro: 'Your ski/snowboard lesson booking has been cancelled. Please reach out if you would like to reschedule.',
    staffNewIntro: 'A new booking was submitted on the website.',
    staffIntro: 'A booking has been confirmed.',
    staffCancelledIntro: 'A booking was cancelled.',
    staffCancelledByClientIntro: 'A client cancelled their booking on the website.',
    reference: 'Booking reference',
    bookingRefLabel: 'Booking Reference',
    fullName: 'Name',
    days: 'Number of days',
    day: 'day',
    daysWord: 'days',
    pendingNote: 'Status: Pending confirmation. We will send another email as soon as our shop confirms your reservation.',
    confirmedNote: 'Confirmed! Your gear or instructor will be ready for you in New Gudauri (Redco IV Block / Redco Loft 2).',
    cancelledNote: 'This booking is cancelled and no payment is due. Contact us on WhatsApp or visit skirentfanatic.ge anytime to rebook.',
    payOnSite: 'Pay on site at pickup • No online prepayment required',
    checkStatusCta: 'Check Booking Status',
    whatsappCta: 'WhatsApp Us',
    cancellation: 'Need to modify or cancel? Text or call us anytime at +995 577 61 41 51.',
    contact: 'Contact',
    address: 'Address',
    website: 'Website',
    footer: 'Ski Rent Fanatic · New Gudauri, Redco IV Block / Redco Loft 2',
  },
  ru: {
    pendingBookingSubject: (ref: string, item: string) => `Заявка на бронирование (${ref}) — ${item}`,
    bookingSubject: (item: string) => `Бронирование подтверждено — ${item}`,
    cancelledBookingSubject: (ref: string) => `Бронирование отменено (${ref}) — Ski Rent Fanatic`,
    pendingLessonSubject: (ref: string) => `Заявка на урок получена (${ref}) — Ski Rent Fanatic`,
    lessonSubject: 'Урок подтверждён — Ski Rent Fanatic',
    cancelledLessonSubject: (ref: string) => `Урок отменён (${ref}) — Ski Rent Fanatic`,
    staffNewBookingSubject: (name: string, item: string) => `Новое бронирование — ${name} — ${item}`,
    staffBookingSubject: (name: string, item: string) => `Подтверждено — ${name} — ${item}`,
    staffCancelledBookingSubject: (name: string, ref: string) => `Отменено (${ref}) — ${name}`,
    staffNewLessonSubject: (name: string) => `Новый урок — ${name}`,
    staffLessonSubject: (name: string) => `Подтверждённый урок — ${name}`,
    staffCancelledLessonSubject: (name: string, ref: string) => `Урок отменён (${ref}) — ${name}`,
    greeting: (name: string) => `Здравствуйте, ${name}`,
    hello: 'Здравствуйте',
    pendingBookingIntro: 'Спасибо! Мы получили вашу заявку на бронирование и скоро подтвердим её.',
    bookingIntro: 'Отличные новости — ваше бронирование подтверждено. Детали заказа ниже.',
    cancelledBookingIntro: 'Ваше бронирование отменено. Если хотите оформить новый заказ или выбрать другие даты, напишите нам в любое время.',
    pendingLessonIntro: 'Спасибо! Мы получили вашу заявку на урок и скоро подтвердим её.',
    lessonIntro: 'Отличные новости — ваш урок подтверждён. Детали ниже.',
    cancelledLessonIntro: 'Ваше бронирование урока отменено. Свяжитесь с нами, если захотите перенести занятие.',
    staffNewIntro: 'На сайте оформлено новое бронирование.',
    staffIntro: 'Бронирование подтверждено.',
    staffCancelledIntro: 'Бронирование отменено.',
    staffCancelledByClientIntro: 'Клиент отменил бронирование на сайте.',
    reference: 'Номер бронирования',
    bookingRefLabel: 'Код бронирования',
    fullName: 'Имя и фамилия',
    days: 'Количество дней',
    day: 'день',
    daysWord: 'дн.',
    pendingNote: 'Статус: ожидает подтверждения. Как только мы подтвердим бронь, вы получите письмо.',
    confirmedNote: 'Подтверждено! Снаряжение или инструктор будут ждать вас в Новом Гудаури (Redco IV Блок / Redco Loft 2).',
    cancelledNote: 'Бронирование отменено, оплата не требуется. Чтобы оформить новую бронь, напишите нам в WhatsApp или на сайте.',
    payOnSite: 'Оплата на месте при получении',
    checkStatusCta: 'Проверить статус',
    whatsappCta: 'Написать в WhatsApp',
    cancellation: 'Чтобы изменить или отменить бронь, напишите или позвоните нам: +995 577 61 41 51.',
    contact: 'Контакты',
    address: 'Адрес',
    website: 'Сайт',
    footer: 'Ski Rent Fanatic · Новый Гудаури, Redco IV Блок / Redco Loft 2',
  },
} as const

export type RentalProduct = {
  type: string
  size?: string | null
  description?: string | null
  standard?: boolean | null
  professional?: boolean | null
  quantity?: number | null
  unitPrice?: number | null
  details?: unknown
}

export type BookingParticipant = {
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
}

export function bookingParticipantsFromJson(
  value: unknown,
  fallback: BookingParticipant,
): BookingParticipant[] {
  if (!Array.isArray(value)) return [fallback]

  const participants: BookingParticipant[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const person = item as Record<string, unknown>
    const firstName = typeof person.firstName === 'string' ? person.firstName.trim() : ''
    const lastName = typeof person.lastName === 'string' ? person.lastName.trim() : ''
    const email = typeof person.email === 'string' ? person.email.trim() : ''
    const phoneNumber = typeof person.phoneNumber === 'string' ? person.phoneNumber.trim() : ''
    const personalId = typeof person.personalId === 'string' ? person.personalId.trim() : ''
    if (!email && !firstName && !lastName) continue
    participants.push({
      firstName,
      lastName,
      email,
      phoneNumber,
      personalId,
    })
  }

  return participants.length > 0 ? participants : [fallback]
}

export type RentalEmailInput = {
  locale?: unknown
  to: string
  firstName: string
  lastName: string
  phoneNumber: string
  personalId?: string | null
  participants?: unknown
  bookingId: string
  status: string
  startDate: Date
  endDate: Date
  startTime?: string | null
  duration?: number | null
  numberOfPeople?: string | null
  totalPrice: number
  products: RentalProduct[]
  cancelledByClient?: boolean
}

export type LessonRecipient = {
  firstName: string
  lastName: string
  email: string
  phoneNumber?: string | null
}

export function lessonRecipientsFromJson(value: unknown, fallback: LessonRecipient): LessonRecipient[] {
  if (!Array.isArray(value)) return [fallback]

  const recipients: LessonRecipient[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const person = item as Record<string, unknown>
    const email = typeof person.email === 'string' ? person.email.trim() : ''
    if (!email) continue
    recipients.push({
      firstName: typeof person.firstName === 'string' ? person.firstName.trim() : '',
      lastName: typeof person.lastName === 'string' ? person.lastName.trim() : '',
      email,
      phoneNumber: typeof person.phoneNumber === 'string' ? person.phoneNumber : null,
    })
  }

  return recipients.length > 0 ? recipients : [fallback]
}

export type LessonEmailInput = {
  locale?: unknown
  bookingId: string
  status: string
  recipients: LessonRecipient[]
  lessonType: string
  level: string
  language: string
  date: Date
  startTime: string
  duration: number
  numberOfPeople: number
  totalPrice: number
  teacherName?: string | null
  cancelledByClient?: boolean
}

type Detail = { label: string; value: string }

let resendClient: Resend | null = null
let resendKey: string | null = null

export function normalizeLocale(value: unknown): AppLocale {
  if (value === 'ka' || value === 'en' || value === 'ru') return value
  return 'en'
}

function getResend(apiKey: string) {
  if (!resendClient || resendKey !== apiKey) {
    resendClient = new Resend(apiKey)
    resendKey = apiKey
  }
  return resendClient
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function oneLine(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

function clip(value: string, max = 90) {
  const clean = oneLine(value)
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

function localeTag(locale: AppLocale) {
  if (locale === 'ka') return 'ka-GE'
  if (locale === 'ru') return 'ru-RU'
  return 'en-GB'
}

function formatDate(date: Date, locale: AppLocale) {
  return new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: TIMEZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function formatMoney(amount: number, locale: AppLocale) {
  return new Intl.NumberFormat(localeTag(locale), {
    style: 'currency',
    currency: 'GEL',
    maximumFractionDigits: 2,
  }).format(amount)
}

function calendarKey(date: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function rentalDays(start: Date, end: Date) {
  const [sy, sm, sd] = calendarKey(start).split('-').map(Number)
  const [ey, em, ed] = calendarKey(end).split('-').map(Number)
  const diff = Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)
  return Math.floor(diff / 86400000) + 1
}

function labels(locale: AppLocale) {
  const messages = catalogs[locale]
  const lessons = messages.lessons as Record<string, string>
  const equipmentTypes = messages.admin.equipment.types as Record<string, string>
  const statuses = messages.admin.bookings.status as Record<string, string>

  return {
    equipment: messages.admin.bookings.form.equipment,
    dates: messages.admin.bookings.form.dates,
    price: messages.admin.bookings.form.price,
    phone: messages.admin.bookings.form.phone,
    email: messages.admin.bookings.form.email,
    statusLabel: messages.admin.bookings.form.status,
    people: messages.admin.bookings.form.numberOfPeople,
    date: lessons.date,
    startTime: lessons.startTime,
    duration: lessons.duration,
    lessonType: lessons.lessonType,
    level: lessons.level,
    teacher: lessons.teacher,
    language: lessons.language,
    participant: lessons.participant,
    hour: lessons.hour,
    hours: lessons.hours,
    person: lessons.person,
    peopleWord: lessons.people,
    shopPhone: messages.footer.phone,
    shopEmail: messages.footer.email,
    location: `${messages.footer.location} / ${messages.footer.location2}`,
    standard: messages.admin.equipment.form.standard,
    professional: messages.admin.equipment.form.professional,
    status: (value: string) => statuses[value.toLowerCase()] || value,
    productType: (type: string) => equipmentTypes[type] || type.replace(/_/g, ' '),
    lessonTypeValue: (type: string) => (type === 'SNOWBOARD' ? lessons.snowboard : lessons.ski),
    levelValue: (level: string) => lessons[level.toLowerCase()] || level,
    languageValue: (language: string) => lessons[language.toLowerCase()] || language,
  }
}

function formatProduct(locale: AppLocale, product: RentalProduct) {
  const text = labels(locale)
  let name = text.productType(product.type)
  if (product.description) name += ` (${product.description})`
  const specsSummary = formatItemSpecsSummary(product.details)
  if (!specsSummary && product.size) name += ` — ${product.size}`
  const badges = [
    product.standard ? text.standard : '',
    product.professional ? text.professional : '',
    product.unitPrice != null ? `${product.unitPrice} ₾` : '',
  ].filter(Boolean)
  if (badges.length > 0) name += ` (${badges.join(', ')})`
  if (specsSummary) name += ` [${specsSummary}]`
  const prefix = product.quantity && product.quantity > 1 ? `${product.quantity}× ` : ''
  return `${prefix}${name}`
}

function durationLabel(locale: AppLocale, hours: number) {
  const text = labels(locale)
  return `${hours} ${hours === 1 ? text.hour : text.hours}`
}

function peopleLabel(locale: AppLocale, count: number) {
  const text = labels(locale)
  return `${count} ${count === 1 ? text.person : text.peopleWord}`
}

function daysLabel(locale: AppLocale, count: number) {
  const text = copy[locale]
  return `${count} ${count === 1 ? text.day : text.daysWord}`
}

function statusNote(locale: AppLocale, status: string) {
  if (status === 'PENDING') return copy[locale].pendingNote
  if (status === 'CONFIRMED') return copy[locale].confirmedNote
  if (status === 'CANCELLED') return copy[locale].cancelledNote
  return null
}

function renderEmail(options: {
  locale: AppLocale
  preheader: string
  title: string
  intro: string
  bookingRef: string
  status: string
  details: Detail[]
  note?: string | null
}) {
  const text = copy[options.locale]
  const siteLabels = labels(options.locale)
  const isConfirmed = options.status === 'CONFIRMED'
  const isCancelled = options.status === 'CANCELLED'
  const statusText = siteLabels.status(options.status)
  const statusBg = isCancelled ? '#fef2f2' : isConfirmed ? '#ecfdf5' : '#fffbeb'
  const statusColor = isCancelled ? '#b91c1c' : isConfirmed ? '#08964c' : '#b45309'
  const statusBorder = isCancelled ? '#fecaca' : isConfirmed ? '#a7f3d0' : '#fde68a'
  const statusUrl = `${SITE_URL}/${options.locale}/booking/status?ref=${encodeURIComponent(options.bookingRef)}`

  const rows = options.details
    .map(
      (detail) => `<tr>
        <td style="padding:11px 0;border-bottom:1px solid #e5e7eb;color:#64748b;font-size:13px;width:40%;vertical-align:top;">${escapeHtml(detail.label)}</td>
        <td style="padding:11px 0;border-bottom:1px solid #e5e7eb;color:#0f172a;font-size:14px;font-weight:600;vertical-align:top;">${escapeHtml(detail.value)}</td>
      </tr>`
    )
    .join('')

  const noteHtml = options.note
    ? `<div style="margin:20px 0 0;padding:14px 16px;background:${statusBg};border:1px solid ${statusBorder};border-radius:10px;color:${statusColor};font-size:14px;line-height:1.55;font-weight:600;">${escapeHtml(options.note)}</div>`
    : ''

  const html = `<!DOCTYPE html>
<html lang="${options.locale}">
  <body style="margin:0;padding:0;background:#f8fafc;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(options.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
            <tr>
              <td style="background:#08964c;background-image:linear-gradient(135deg,#08964c 0%,#067a3e 100%);padding:24px 28px;">
                <div style="color:#d1fae5;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;">Ski Rent Fanatic · Gudauri</div>
                <div style="color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:23px;font-weight:700;margin-top:6px;">${escapeHtml(options.title)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
                <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(options.intro)}</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                  <tr>
                    <td style="padding:14px 16px;">
                      <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;">${escapeHtml(text.bookingRefLabel)}</div>
                      <div style="font-family:Consolas,Monaco,monospace;font-size:20px;font-weight:700;color:#08964c;margin-top:3px;">${escapeHtml(options.bookingRef)}</div>
                    </td>
                    <td align="right" style="padding:14px 16px;vertical-align:middle;">
                      <span style="display:inline-block;padding:6px 12px;border-radius:999px;background:${statusBg};border:1px solid ${statusBorder};color:${statusColor};font-size:12px;font-weight:700;">${escapeHtml(statusText)}</span>
                    </td>
                  </tr>
                </table>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
                ${noteHtml}
                ${isCancelled ? '' : `<div style="margin:18px 0 0;padding:12px 16px;background:#f1f5f9;border-radius:10px;font-size:14px;line-height:1.5;color:#0f172a;font-weight:700;">${escapeHtml(text.payOnSite)}</div>`}
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 0;">
                  <tr>
                    <td style="padding-right:10px;">
                      <a href="${statusUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#08964c;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:10px;">${escapeHtml(text.checkStatusCta)}</a>
                    </td>
                    <td>
                      <a href="${WHATSAPP_URL}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#ffffff;color:#08964c;border:1px solid #08964c;font-size:14px;font-weight:700;text-decoration:none;padding:11px 18px;border-radius:10px;">${escapeHtml(text.whatsappCta)}</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:#475569;">${escapeHtml(text.cancellation)}</p>
                <p style="margin:18px 0 0;padding-top:16px;border-top:1px solid #e2e8f0;font-size:13px;line-height:1.7;color:#475569;">
                  <strong style="color:#0f172a;">${escapeHtml(text.contact)}</strong><br />
                  ${escapeHtml(text.address)}: ${escapeHtml(siteLabels.location)}<br />
                  <a href="tel:+995577614151" style="color:#08964c;text-decoration:none;">${escapeHtml(siteLabels.shopPhone)}</a> &middot;
                  <a href="mailto:${escapeHtml(siteLabels.shopEmail)}" style="color:#08964c;text-decoration:none;">${escapeHtml(siteLabels.shopEmail)}</a><br />
                  ${escapeHtml(text.website)}: <a href="${SITE_URL}" style="color:#08964c;text-decoration:none;">skirentfanatic.ge</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748b;">${escapeHtml(text.footer)}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

  const plain = [
    options.title,
    '',
    options.intro,
    `${text.bookingRefLabel}: ${options.bookingRef} (${statusText})`,
    '',
    ...options.details.map((detail) => `${detail.label}: ${detail.value}`),
    '',
    options.note || '',
    isCancelled ? '' : text.payOnSite,
    '',
    `${text.checkStatusCta}: ${statusUrl}`,
    `${text.whatsappCta}: ${WHATSAPP_URL}`,
    '',
    text.cancellation,
    '',
    text.contact,
    `${text.address}: ${siteLabels.location}`,
    siteLabels.shopPhone,
    siteLabels.shopEmail,
    SITE_URL,
  ]
    .filter((line) => line !== '')
    .join('\n')

  return { html, text: plain }
}

async function deliver(
  to: string,
  subject: string,
  html: string,
  text: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!EMAIL_RE.test(to)) {
    const errMsg = `Invalid recipient email address: ${to}`
    console.warn('[email]', errMsg)
    return { ok: false, error: errMsg }
  }

  const replyTo = process.env.RESEND_REPLY_TO?.trim() || catalogs.ka.footer.email
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.RESEND_FROM_EMAIL?.trim()

  if (apiKey && from) {
    try {
      const { error } = await getResend(apiKey).emails.send({
        from,
        to,
        replyTo,
        subject: clip(subject, 140),
        html,
        text,
      })

      if (error) {
        console.error('[email] Resend rejected the email:', error)
        return { ok: false, error: error.message || 'Resend rejected the email' }
      }
      return { ok: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Resend request failed'
      console.error('[email] Resend exception:', err)
      return { ok: false, error: msg }
    }
  }

  const smtpHost = process.env.SMTP_HOST?.trim()
  const smtpUser = process.env.SMTP_USER?.trim()
  const smtpPass = process.env.SMTP_PASS?.trim()
  const smtpPort = Number.parseInt(process.env.SMTP_PORT || '587', 10) || 587
  const smtpSecure = process.env.SMTP_SECURE === 'true' || smtpPort === 465
  const smtpFrom = process.env.SMTP_FROM_EMAIL?.trim() || from || smtpUser

  if (smtpHost && smtpUser && smtpPass && smtpFrom) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      })

      await transporter.sendMail({
        from: smtpFrom,
        to,
        replyTo,
        subject: clip(subject, 140),
        html,
        text,
      })

      return { ok: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP delivery failed'
      console.error('[email] SMTP delivery failed:', err)
      return { ok: false, error: msg }
    }
  }

  const missingMsg =
    'Missing RESEND_API_KEY / RESEND_FROM_EMAIL (or SMTP_HOST / SMTP_USER / SMTP_PASS) in environment variables'
  console.warn(`[email] ${missingMsg}; email to ${to} was not sent`)
  return { ok: false, error: missingMsg }
}

async function notifyShop(toCustomer: string, subject: string, html: string, text: string) {
  const notify = process.env.RESEND_NOTIFY_EMAIL?.trim() || process.env.NOTIFY_EMAIL?.trim()
  if (!notify || notify.toLowerCase() === toCustomer.toLowerCase()) return
  const res = await deliver(notify, subject, html, text)
  if (!res.ok) {
    console.error('[email] Shop notification was not sent:', res.error)
  }
}

function rentalDetails(
  input: RentalEmailInput,
  locale: AppLocale,
  recipient?: BookingParticipant,
): Detail[] {
  const text = copy[locale]
  const site = labels(locale)
  const equipment = input.products.map((product) => formatProduct(locale, product)).join(', ') || '—'
  const sameDay = calendarKey(input.startDate) === calendarKey(input.endDate)
  const dates = sameDay
    ? formatDate(input.startDate, locale)
    : `${formatDate(input.startDate, locale)} – ${formatDate(input.endDate, locale)}`
  const people = Number.parseInt(input.numberOfPeople || '', 10)
  const primaryFallback: BookingParticipant = {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.to,
    phoneNumber: input.phoneNumber,
    personalId: input.personalId || '',
  }
  const activeRecipient = recipient ?? primaryFallback
  const allParticipants = bookingParticipantsFromJson(input.participants, primaryFallback)
  const participantNames = allParticipants
    .map((p) => `${p.firstName} ${p.lastName}`.trim())
    .filter(Boolean)

  const isRepair = input.products.some((p) => isRepairProductType(p.type))
  const details: Detail[] = [
    { label: text.reference, value: input.bookingId },
    { label: text.fullName, value: `${activeRecipient.firstName} ${activeRecipient.lastName}`.trim() },
    { label: site.phone, value: activeRecipient.phoneNumber || input.phoneNumber },
    { label: site.email, value: activeRecipient.email || input.to },
    { label: site.equipment, value: equipment },
    { label: isRepair ? site.date : site.dates, value: dates },
    ...(isRepair
      ? []
      : [{ label: text.days, value: daysLabel(locale, rentalDays(input.startDate, input.endDate)) }]),
  ]

  if (input.startTime) details.push({ label: site.startTime, value: input.startTime })
  if (input.duration && input.duration > 0) {
    details.push({ label: site.duration, value: durationLabel(locale, input.duration) })
  }
  if ((input.startTime || input.duration) && Number.isFinite(people) && people > 0) {
    details.push({ label: site.people, value: peopleLabel(locale, people) })
  } else if (Number.isFinite(people) && people > 1) {
    details.push({ label: site.people, value: peopleLabel(locale, people) })
  }
  if (allParticipants.length > 1 && participantNames.length > 1) {
    details.push({ label: site.participant, value: participantNames.join(', ') })
  }

  details.push(
    { label: site.price, value: formatMoney(input.totalPrice, locale) },
    { label: site.statusLabel, value: site.status(input.status) }
  )

  return details
}

export async function sendRentalBookingEmail(input: RentalEmailInput): Promise<EmailSendResult> {
  try {
    if (input.status !== 'PENDING' && input.status !== 'CONFIRMED' && input.status !== 'CANCELLED') {
      return { sent: false, error: null }
    }
    const isPending = input.status === 'PENDING'
    const isCancelled = input.status === 'CANCELLED'
    const locale = normalizeLocale(input.locale)
    const text = copy[locale]
    const equipment = input.products.map((product) => formatProduct(locale, product)).join(', ') || '—'
    const intro = isCancelled
      ? text.cancelledBookingIntro
      : isPending
        ? text.pendingBookingIntro
        : text.bookingIntro
    const subject = isCancelled
      ? text.cancelledBookingSubject(input.bookingId)
      : isPending
        ? text.pendingBookingSubject(input.bookingId, equipment)
        : text.bookingSubject(equipment)
    const primaryFallback: BookingParticipant = {
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.to,
      phoneNumber: input.phoneNumber,
      personalId: input.personalId || '',
    }
    const allParticipants = bookingParticipantsFromJson(input.participants, primaryFallback)

    const uniqueRecipients = new Map<string, BookingParticipant>()
    for (const participant of allParticipants) {
      const email = participant.email.trim()
      if (!email) continue
      const key = email.toLowerCase()
      if (!uniqueRecipients.has(key)) {
        uniqueRecipients.set(key, { ...participant, email })
      }
    }
    if (uniqueRecipients.size === 0 && input.to.trim()) {
      uniqueRecipients.set(input.to.trim().toLowerCase(), {
        ...primaryFallback,
        email: input.to.trim(),
      })
    }

    let sentAny = false
    let firstError: string | null = null
    for (const recipient of uniqueRecipients.values()) {
      const recipientName = `${recipient.firstName} ${recipient.lastName}`.trim()
      const customer = renderEmail({
        locale,
        preheader: intro,
        title: text.greeting(recipientName || text.hello),
        intro,
        bookingRef: input.bookingId,
        status: input.status,
        details: rentalDetails(input, locale, recipient),
        note: statusNote(locale, input.status),
      })

      const res = await deliver(recipient.email, subject, customer.html, customer.text)
      if (res.ok) {
        sentAny = true
      } else if (!firstError && res.error) {
        firstError = res.error
      }
    }

    const staffLocale: AppLocale = 'ka'
    const staffEquipment = input.products.map((product) => formatProduct(staffLocale, product)).join(', ') || '—'
    const customerName = `${input.firstName} ${input.lastName}`.trim()
    const staffDetails = rentalDetails(input, staffLocale, primaryFallback)
    if (allParticipants.length > 1) {
      const staffGuests = allParticipants
        .map((p) => {
          const name = `${p.firstName} ${p.lastName}`.trim()
          return [name, p.email, p.phoneNumber, p.personalId].filter(Boolean).join(' — ')
        })
        .filter(Boolean)
      if (staffGuests.length > 0) {
        staffDetails.push({ label: copy.ka.fullName, value: staffGuests.join('; ') })
      }
    }

    const staffIntroText = isCancelled
      ? input.cancelledByClient
        ? copy.ka.staffCancelledByClientIntro
        : copy.ka.staffCancelledIntro
      : isPending
        ? copy.ka.staffNewIntro
        : copy.ka.staffIntro
    const staffSubjectText = isCancelled
      ? copy.ka.staffCancelledBookingSubject(customerName, input.bookingId)
      : isPending
        ? copy.ka.staffNewBookingSubject(customerName, staffEquipment)
        : copy.ka.staffBookingSubject(customerName, staffEquipment)

    const staff = renderEmail({
      locale: staffLocale,
      preheader: staffIntroText,
      title: staffIntroText,
      intro: staffIntroText,
      bookingRef: input.bookingId,
      status: input.status,
      details: staffDetails,
      note: null,
    })
    await notifyShop(input.to, staffSubjectText, staff.html, staff.text)

    return { sent: sentAny, error: sentAny ? null : firstError }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to send rental confirmation'
    console.error('[email] Failed to send rental email', error)
    return { sent: false, error: msg }
  }
}

function lessonDetails(input: LessonEmailInput, locale: AppLocale, recipient?: LessonRecipient): Detail[] {
  const text = copy[locale]
  const site = labels(locale)
  const names = input.recipients
    .map((person) => `${person.firstName} ${person.lastName}`.trim())
    .filter(Boolean)
  const details: Detail[] = []

  if (recipient) {
    details.push({ label: text.fullName, value: `${recipient.firstName} ${recipient.lastName}`.trim() })
    if (recipient.phoneNumber) details.push({ label: site.phone, value: recipient.phoneNumber })
    details.push({ label: site.email, value: recipient.email })
  }

  details.push(
    { label: text.reference, value: input.bookingId },
    { label: site.lessonType, value: site.lessonTypeValue(input.lessonType) },
    { label: site.people, value: peopleLabel(locale, input.numberOfPeople) },
    { label: site.duration, value: durationLabel(locale, input.duration) },
    { label: site.level, value: site.levelValue(input.level) }
  )

  if (input.teacherName) details.push({ label: site.teacher, value: input.teacherName })

  details.push(
    { label: site.date, value: formatDate(input.date, locale) },
    { label: site.startTime, value: input.startTime },
    { label: site.language, value: site.languageValue(input.language) },
    { label: site.price, value: formatMoney(input.totalPrice, locale) },
    { label: site.statusLabel, value: site.status(input.status) }
  )

  if (names.length > 1) {
    details.push({ label: site.participant, value: names.join(', ') })
  }

  return details
}

export async function sendLessonBookingEmail(input: LessonEmailInput): Promise<EmailSendResult> {
  try {
    if (input.status !== 'PENDING' && input.status !== 'CONFIRMED' && input.status !== 'CANCELLED') {
      return { sent: false, error: null }
    }
    const isPending = input.status === 'PENDING'
    const isCancelled = input.status === 'CANCELLED'
    const locale = normalizeLocale(input.locale)
    const text = copy[locale]
    const intro = isCancelled
      ? text.cancelledLessonIntro
      : isPending
        ? text.pendingLessonIntro
        : text.lessonIntro
    const subject = isCancelled
      ? text.cancelledLessonSubject(input.bookingId)
      : isPending
        ? text.pendingLessonSubject(input.bookingId)
        : text.lessonSubject
    const unique = new Map<string, LessonRecipient>()
    for (const recipient of input.recipients) {
      const email = recipient.email?.trim()
      if (!email) continue
      const key = email.toLowerCase()
      if (!unique.has(key)) unique.set(key, { ...recipient, email })
    }
    if (unique.size === 0) return { sent: false, error: 'No recipient email address found' }

    let sentAny = false
    let firstError: string | null = null
    for (const recipient of unique.values()) {
      const name = `${recipient.firstName} ${recipient.lastName}`.trim()
      const message = renderEmail({
        locale,
        preheader: intro,
        title: name ? text.greeting(name) : text.hello,
        intro,
        bookingRef: input.bookingId,
        status: input.status,
        details: lessonDetails(input, locale, recipient),
        note: statusNote(locale, input.status),
      })
      const res = await deliver(recipient.email, subject, message.html, message.text)
      if (res.ok) {
        sentAny = true
      } else if (!firstError && res.error) {
        firstError = res.error
      }
    }

    const staffNames = input.recipients
      .map((person) => {
        const name = `${person.firstName} ${person.lastName}`.trim()
        return [name, person.email, person.phoneNumber].filter(Boolean).join(' — ')
      })
      .filter(Boolean)
    const staffDetails = lessonDetails(input, 'ka')
    if (staffNames.length > 0) {
      staffDetails.push({ label: copy.ka.fullName, value: staffNames.join('; ') })
    }
    const primary = input.recipients[0]
    const staffIntroText = isCancelled
      ? input.cancelledByClient
        ? copy.ka.staffCancelledByClientIntro
        : copy.ka.staffCancelledIntro
      : isPending
        ? copy.ka.staffNewIntro
        : copy.ka.staffIntro
    const staffNameStr = `${primary?.firstName || ''} ${primary?.lastName || ''}`.trim()
    const staffSubjectText = isCancelled
      ? copy.ka.staffCancelledLessonSubject(staffNameStr, input.bookingId)
      : isPending
        ? copy.ka.staffNewLessonSubject(staffNameStr)
        : copy.ka.staffLessonSubject(staffNameStr)

    const staff = renderEmail({
      locale: 'ka',
      preheader: staffIntroText,
      title: staffIntroText,
      intro: staffIntroText,
      bookingRef: input.bookingId,
      status: input.status,
      details: staffDetails,
      note: null,
    })
    await notifyShop(primary?.email || '', staffSubjectText, staff.html, staff.text)

    return { sent: sentAny, error: sentAny ? null : firstError }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to send lesson confirmation'
    console.error('[email] Failed to send lesson email', error)
    return { sent: false, error: msg }
  }
}

const GOOGLE_REVIEW_URL =
  'https://search.google.com/local/writereview?placeid=ChIJ8QjsMwApRUARUr6vGFO17_E'

const reviewCopy = {
  ka: {
    subject: 'გმადლობთ სტუმრობისთვის — Ski Rent Fanatic გუდაური',
    intro: (ref: string) =>
      `იმედი გვაქვს, ისიამოვნეთ სრიალით გუდაურში! თქვენი ჯავშანი (${ref}) დასრულებულია.`,
    ask: 'თუ კმაყოფილი დარჩით ჩვენი აღჭურვილობითა და სერვისით, ძალიან გაგვიხარდება თქვენი მოკლე შეფასება Google-ზე — ეს მხოლოდ 30 წამს წაგართმევთ.',
    cta: 'დატოვეთ შეფასება Google-ზე',
  },
  en: {
    subject: 'Thank you for riding with us — Ski Rent Fanatic Gudauri',
    intro: (ref: string) =>
      `We hope you had a great time on the slopes in Gudauri! Your booking (${ref}) is now complete.`,
    ask: 'If you enjoyed our gear and service, we would really appreciate a quick 30-second review on Google Maps.',
    cta: 'Leave a Google Review',
  },
  ru: {
    subject: 'Спасибо за визит — Ski Rent Fanatic Гудаури',
    intro: (ref: string) =>
      `Надеемся, вы отлично покатались в Гудаури! Ваше бронирование (${ref}) завершено.`,
    ask: 'Если вам понравились наше снаряжение и сервис, будем очень благодарны за короткий отзыв на Google Картах — это займет всего 30 секунд.',
    cta: 'Оставить отзыв в Google',
  },
} as const

export async function sendReviewRequestEmail(input: {
  locale?: unknown
  to: string
  firstName: string
  lastName: string
  bookingId: string
  kind: 'booking' | 'lesson'
}): Promise<boolean> {
  try {
    const locale = normalizeLocale(input.locale)
    const text = copy[locale]
    const rev = reviewCopy[locale]
    const siteLabels = labels(locale)
    const customerName = `${input.firstName} ${input.lastName}`.trim()
    const greeting = customerName ? text.greeting(customerName) : text.hello

    const html = `<!DOCTYPE html>
<html lang="${locale}">
  <body style="margin:0;padding:0;background:#fcfcfb;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fcfcfb;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb;">
            <tr>
              <td style="background:#08964c;padding:22px 28px;">
                <div style="color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;">Ski Rent Fanatic</div>
                <div style="color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:22px;font-weight:700;margin-top:6px;">${escapeHtml(greeting)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;font-family:Arial,Helvetica,sans-serif;color:#111111;">
                <p style="margin:0 0 14px;font-size:16px;line-height:1.6;">${escapeHtml(rev.intro(input.bookingId))}</p>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#374151;">${escapeHtml(rev.ask)}</p>
                <div style="margin:0 0 24px;">
                  <a href="${GOOGLE_REVIEW_URL}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#08964c;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:13px 24px;border-radius:10px;">${escapeHtml(rev.cta)}</a>
                </div>
                <p style="margin:0;font-size:13px;line-height:1.6;color:#6b7280;">
                  ${escapeHtml(siteLabels.location)}<br />
                  <a href="${SITE_URL}" style="color:#08964c;text-decoration:none;">skirentfanatic.ge</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

    const plain = [
      greeting,
      '',
      rev.intro(input.bookingId),
      rev.ask,
      '',
      `${rev.cta}: ${GOOGLE_REVIEW_URL}`,
      '',
      text.footer,
    ].join('\n')

    const res = await deliver(input.to.trim(), rev.subject, html, plain)
    return res.ok
  } catch (error) {
    console.error('[email] Failed to send review request', error)
    return false
  }
}
