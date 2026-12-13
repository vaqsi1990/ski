'use client'

import React, { useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { z } from 'zod'
import { Link, useRouter } from '@/i18n/navigation'
import MobilePhoneInput from '@/components/MobilePhoneInput'
import {
  CURRENCY_BUTTONS,
  formatConvertedAmount,
  formatNbgDate,
  type CurrencyCode,
  type ExchangeRatesResponse,
} from '@/components/Prices'

type PersonContactInfo = {
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
}

type LessonFormData = {
  numberOfPeople: string
  duration: string
  level: string
  lessonType: string
  date: string
  startTime: string
  language: string
  participants: PersonContactInfo[]
  totalPrice: number
}

type ConfirmedLessonInfo = {
  bookingNumber?: string
  lessonType: string
  numberOfPeople: number
  duration: number
  level: string
  date: string
  startTime: string
  language: string
  totalPrice: number
  participants: PersonContactInfo[]
}

const EMPTY_PERSON: PersonContactInfo = {
  firstName: '',
  lastName: '',
  email: '',
  phoneNumber: '',
  personalId: '',
}

const TIME_SLOTS = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00']

const createPersonSchema = () =>
  z.object({
    firstName: z.string().trim().min(1, 'First name is required'),
    lastName: z.string().trim().min(1, 'Last name is required'),
    email: z.string().trim().email('Invalid email address'),
    phoneNumber: z
      .string()
      .trim()
      .refine((v) => v.replace(/\D/g, '').length >= 6, 'Phone number is required'),
    personalId: z.string().trim().min(1, 'Personal ID is required'),
  })

const lessonSchema = z.object({
  numberOfPeople: z
    .string()
    .min(1, 'Number of people is required')
    .refine(
      (val) => {
        const num = parseInt(val, 10)
        return num >= 1 && num <= 4
      },
      { message: 'Number of people must be between 1 and 4' },
    ),
  duration: z
    .string()
    .min(1, 'Duration is required')
    .refine((val) => ['1', '2', '3'].includes(val), {
      message: 'Duration must be 1, 2, or 3 hours',
    }),
  level: z.string().min(1, 'Level is required'),
  lessonType: z
    .string()
    .min(1, 'Lesson type is required')
    .refine((val) => ['SKI', 'SNOWBOARD'].includes(val), {
      message: 'Lesson type must be SKI or SNOWBOARD',
    }),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date is required'),
  startTime: z
    .string()
    .min(1, 'Start time is required')
    .refine(
      (val) => {
        const [hour] = val.split(':').map(Number)
        return hour >= 10 && hour < 16
      },
      { message: 'Start time must be between 10:00 and 15:00' },
    ),
  language: z.string().min(1, 'Language is required'),
  participants: z.array(createPersonSchema()).min(1, 'At least one participant is required'),
})

function downloadLessonIcsFile(info: ConfirmedLessonInfo) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const [startHour, startMinute] = info.startTime.split(':').map(Number)
  const endHour = (Number.isFinite(startHour) ? startHour : 10) + info.duration
  const ymdCompact = info.date.replace(/-/g, '')
  const dtStart = `${ymdCompact}T${pad(startHour || 10)}${pad(startMinute || 0)}00`
  const dtEnd = `${ymdCompact}T${pad(endHour)}${pad(startMinute || 0)}00`
  const ref = info.bookingNumber || 'LESSON'

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ski Rent Fanatic//Lesson//EN',
    'BEGIN:VEVENT',
    `UID:${ref}@skirentfanatic.ge`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:Ski Rent Fanatic ${info.lessonType === 'SNOWBOARD' ? 'Snowboard' : 'Ski'} Lesson (${ref})`,
    'LOCATION:Redco IV Block, New Gudauri, Georgia',
    `DESCRIPTION:Lesson ${ref} — ${info.numberOfPeople}p, ${info.duration}h — Total ${info.totalPrice} GEL (Pay on site). Phone: +995577614151`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')

  const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `ski-rent-fanatic-lesson-${ref}.ics`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function scrollToFirstError() {
  requestAnimationFrame(() => {
    const target = document.querySelector('[data-has-error="true"]')
    if (target instanceof HTMLElement) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  })
}

type LessonsClientProps = {
  initialPricing: Record<number, Record<number, number>>
  initialExchangeData: ExchangeRatesResponse | null
  initialTodayYmd: string
}

export default function LessonsClient({
  initialPricing,
  initialExchangeData,
  initialTodayYmd,
}: LessonsClientProps) {
  const t = useTranslations('lessons')
  const tFlow = useTranslations('bookingFlow')
  const locale = useLocale()
  const router = useRouter()

  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [honeypot, setHoneypot] = useState('')
  const [slotAvailability, setSlotAvailability] = useState<
    Record<string, { available: boolean; isPast: boolean }>
  >({})
  const [lessonInfo, setLessonInfo] = useState<ConfirmedLessonInfo | null>(null)
  const [copiedRef, setCopiedRef] = useState(false)

  const [pricing] = useState<Record<number, Record<number, number>>>(initialPricing)
  const [exchangeData, setExchangeData] = useState<ExchangeRatesResponse | null>(
    initialExchangeData,
  )
  const [currency, setCurrency] = useState<CurrencyCode>('GEL')

  const [formData, setFormData] = useState<LessonFormData>({
    numberOfPeople: '1',
    duration: '1',
    level: 'BEGINNER',
    lessonType: 'SKI',
    date: '',
    startTime: '',
    language: locale === 'ka' ? 'GEORGIAN' : locale === 'ru' ? 'RUSSIAN' : 'ENGLISH',
    participants: [{ ...EMPTY_PERSON }],
    totalPrice: initialPricing[1]?.[1] ?? 120,
  })

  // Sync participants array with numberOfPeople without erasing existing input
  useEffect(() => {
    const numPeople = parseInt(formData.numberOfPeople, 10) || 1
    if (numPeople < 1 || numPeople > 4) return
    setFormData((prev) => {
      if (prev.participants.length === numPeople) return prev
      const next: PersonContactInfo[] = []
      for (let i = 0; i < numPeople; i++) {
        next.push(prev.participants[i] ?? { ...EMPTY_PERSON })
      }
      return { ...prev, participants: next }
    })
  }, [formData.numberOfPeople])

  // Fallback fetch for NBG exchange rates only if SSR timed out
  useEffect(() => {
    if (initialExchangeData) return
    let active = true
    const controller = new AbortController()
    fetch('/api/exchange-rates', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((ratesJson: ExchangeRatesResponse | null) => {
        if (!active || !ratesJson?.rates?.USD || !ratesJson?.rates?.EUR || !ratesJson?.rates?.RUB) {
          return
        }
        setExchangeData(ratesJson)
      })
      .catch(() => {})
    return () => {
      active = false
      controller.abort()
    }
  }, [initialExchangeData])

  // Fetch instructor slot availability when lesson date or duration changes
  useEffect(() => {
    if (!formData.date) {
      setSlotAvailability({})
      return
    }
    const controller = new AbortController()
    const qs = new URLSearchParams({
      date: formData.date,
      duration: formData.duration || '1',
    })
    fetch(`/api/lessons/availability?${qs.toString()}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!json) return
        setSlotAvailability(json.slots || {})
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          console.error('Failed to check lesson availability', err)
        }
      })
    return () => controller.abort()
  }, [formData.date, formData.duration])

  // Auto-calculate GEL price
  useEffect(() => {
    const people = parseInt(formData.numberOfPeople, 10) || 1
    const hours = parseInt(formData.duration, 10) || 1
    const price = pricing[people]?.[hours] || 0
    setFormData((prev) => (prev.totalPrice === price ? prev : { ...prev, totalPrice: price }))
  }, [formData.numberOfPeople, formData.duration, pricing])

  const formatMoney = (gelAmount: number) => {
    if (currency === 'GEL' || !exchangeData?.rates) {
      return `${gelAmount} ₾`
    }
    return formatConvertedAmount(gelAmount, currency, exchangeData.rates)
  }

  const updateParticipant = (index: number, field: keyof PersonContactInfo, value: string) => {
    setFormData((prev) => ({
      ...prev,
      participants: prev.participants.map((p, idx) =>
        idx === index ? { ...p, [field]: value } : p,
      ),
    }))
  }

  const closeAndRedirectHome = () => {
    setLessonInfo(null)
    router.push('/')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrors({})
    setSubmitError(null)
    setSubmitting(true)

    try {
      const numPeople = parseInt(formData.numberOfPeople, 10) || 1
      if (formData.participants.length !== numPeople) {
        setErrors({
          participants: tFlow('errors.fixErrors'),
        })
        setSubmitError(tFlow('errors.fixErrors'))
        scrollToFirstError()
        return
      }

      const validated = lessonSchema.parse(formData)
      const primaryParticipant = validated.participants[0]

      const response = await fetch('/api/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numberOfPeople: validated.numberOfPeople,
          duration: validated.duration,
          level: validated.level,
          lessonType: validated.lessonType,
          date: validated.date,
          startTime: validated.startTime,
          language: validated.language,
          firstName: primaryParticipant.firstName,
          lastName: primaryParticipant.lastName,
          email: primaryParticipant.email,
          phoneNumber: primaryParticipant.phoneNumber,
          personalId: primaryParticipant.personalId,
          participants: validated.participants,
          website: honeypot,
          locale,
        }),
      })

      const data = await response
        .json()
        .catch(() => ({} as { bookingNumber?: string; message?: string }))
      if (!response.ok) {
        throw new Error(data.message || 'Failed to create lesson booking')
      }

      setLessonInfo({
        bookingNumber: data.bookingNumber,
        lessonType: validated.lessonType,
        numberOfPeople: parseInt(validated.numberOfPeople, 10),
        duration: parseInt(validated.duration, 10),
        level: validated.level,
        date: validated.date,
        startTime: validated.startTime,
        language: validated.language,
        totalPrice: formData.totalPrice,
        participants: validated.participants,
      })
    } catch (err) {
      if (err instanceof z.ZodError) {
        const newErrors: Record<string, string> = {}
        err.issues.forEach((issue) => {
          const path = issue.path
          if (path.length > 0) {
            if (path[0] === 'participants' && path.length > 1) {
              const participantIndex = path[1] as number
              const field = path[2] as string
              newErrors[`participants.${participantIndex}.${field}`] = issue.message
            } else {
              newErrors[path[0].toString()] = issue.message
            }
          }
        })
        setErrors(newErrors)
        setSubmitError(tFlow('errors.fixErrors'))
        scrollToFirstError()
      } else {
        setSubmitError(err instanceof Error ? err.message : 'Failed to create lesson booking')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const formattedNbgDate = formatNbgDate(exchangeData?.date)

  return (
    <div className="min-h-screen bg-slate-50 pt-8 pb-28 sm:pt-12 lg:pb-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Page Heading */}
        <div className="mb-6 text-center sm:mb-8">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {t('title')}
          </h1>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm text-slate-500 sm:text-base">
            {tFlow('lessonToggleSubtitle')}
          </p>
        </div>

        {/* Cross-link banner to book skis/snowboard + lesson together */}
        <div className="mb-6 flex justify-center">
          <Link
            href="/booking?withLesson=1"
            className="inline-flex min-h-[40px] touch-manipulation items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/70 px-4 py-2 text-center text-xs font-semibold text-[#08964c] transition-colors hover:bg-emerald-100/70 sm:text-sm"
          >
            {tFlow('bookGearAndLessonCta')}
          </Link>
        </div>

        {/* Confirmation Modal */}
        {lessonInfo && (
          <div
            onClick={closeAndRedirectHome}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl sm:p-8"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-[#08964c]">
                    {t('bookingSuccessTitle')}
                  </span>
                  <h2 className="mt-2 text-2xl font-bold text-slate-900">
                    {t('bookingSuccessMessage')}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeAndRedirectHome}
                  aria-label={t('close')}
                  className="cursor-pointer touch-manipulation rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  ✕
                </button>
              </div>

              <p className="mt-2 text-sm text-slate-600">{t('emailSentNotice')}</p>

              {/* Reference + Copy */}
              {lessonInfo.bookingNumber && (
                <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <div className="flex-1">
                    <div className="text-xs font-medium text-emerald-900">
                      {t('bookingNumber')}
                    </div>
                    <div className="mt-0.5 font-mono text-xl font-bold text-[#08964c]">
                      {lessonInfo.bookingNumber}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(lessonInfo.bookingNumber || '')
                      setCopiedRef(true)
                      setTimeout(() => setCopiedRef(false), 2000)
                    }}
                    className="cursor-pointer touch-manipulation rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#08964c] transition-colors hover:bg-emerald-50"
                  >
                    {copiedRef ? tFlow('copied') : tFlow('copyReference')}
                  </button>
                </div>
              )}

              {/* Details */}
              <div className="mt-5 space-y-3 border-y border-slate-100 py-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('lessonType')}</span>
                  <span className="font-semibold text-slate-900">
                    {lessonInfo.lessonType === 'SNOWBOARD' ? t('snowboard') : t('ski')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('date')}</span>
                  <span className="font-semibold text-slate-900">
                    {lessonInfo.date} • {lessonInfo.startTime}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('duration')}</span>
                  <span className="font-semibold text-slate-900">
                    {lessonInfo.duration} {lessonInfo.duration === 1 ? t('hour') : t('hours')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('numberOfPeople')}</span>
                  <span className="font-semibold text-slate-900">
                    {lessonInfo.numberOfPeople}{' '}
                    {lessonInfo.numberOfPeople === 1 ? t('person') : t('people')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('level')}</span>
                  <span className="font-semibold text-slate-900">
                    {t(lessonInfo.level.toLowerCase())}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('language')}</span>
                  <span className="font-semibold text-slate-900">
                    {t(lessonInfo.language.toLowerCase())}
                  </span>
                </div>
                {lessonInfo.participants.length > 1 && (
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-slate-500">{tFlow('guestsListTitle')}</span>
                    <span className="text-right font-medium text-slate-900">
                      {lessonInfo.participants
                        .map((p) => `${p.firstName} ${p.lastName}`.trim())
                        .join(', ')}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-2 text-base font-bold text-slate-900">
                  <span>{t('totalPrice')}</span>
                  <span className="text-[#08964c] tabular-nums">{lessonInfo.totalPrice} ₾</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <a
                  href={`https://wa.me/995577614151?text=${encodeURIComponent(
                    `Hi Ski Rent Fanatic! My lesson reference is ${lessonInfo.bookingNumber || ''} (${lessonInfo.date} at ${lessonInfo.startTime}).`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#08964c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e]"
                >
                  {tFlow('whatsappButton')}
                </a>

                <button
                  type="button"
                  onClick={() => downloadLessonIcsFile(lessonInfo)}
                  className="min-h-[44px] cursor-pointer touch-manipulation rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                >
                  {tFlow('addToCalendar')}
                </button>

                {lessonInfo.bookingNumber && (
                  <Link
                    href={`/booking/status?ref=${encodeURIComponent(lessonInfo.bookingNumber)}`}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                  >
                    {tFlow('checkStatusButton')}
                  </Link>
                )}

                <button
                  type="button"
                  onClick={closeAndRedirectHome}
                  className="min-h-[44px] cursor-pointer touch-manipulation rounded-xl bg-[#08964c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e]"
                >
                  {t('close')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 2-Column Layout */}
        <form
          id="lesson-checkout-form"
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start"
        >
          {/* Left Column */}
          <div className="space-y-6 lg:col-span-8">
            {/* Step 1: Lesson Configuration */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">1. {t('lessonType')}</h2>

              {/* Visual Ski / Snowboard Toggle */}
              <div className="mt-4 grid grid-cols-2 gap-3">
                {(['SKI', 'SNOWBOARD'] as const).map((kind) => {
                  const active = formData.lessonType === kind
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setFormData({ ...formData, lessonType: kind })}
                      className={`min-h-[44px] cursor-pointer touch-manipulation rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
                        active
                          ? 'border-[#08964c] bg-[#08964c] text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      {kind === 'SKI' ? t('ski') : t('snowboard')}
                    </button>
                  )
                })}
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t('numberOfPeople')} *
                  </label>
                  <select
                    value={formData.numberOfPeople}
                    onChange={(e) => setFormData({ ...formData, numberOfPeople: e.target.value })}
                    className={`min-h-[44px] w-full rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                      errors.numberOfPeople ? 'border-red-500' : 'border-slate-200'
                    }`}
                  >
                    <option value="1">1 {t('person')}</option>
                    <option value="2">2 {t('people')}</option>
                    <option value="3">3 {t('people')}</option>
                    <option value="4">4 {t('people')} ({t('groupLesson')})</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t('duration')} *
                  </label>
                  <select
                    value={formData.duration}
                    onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                    className={`min-h-[44px] w-full rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                      errors.duration ? 'border-red-500' : 'border-slate-200'
                    }`}
                  >
                    <option value="1">1 {t('hour')}</option>
                    <option value="2">2 {t('hours')}</option>
                    <option value="3">3 {t('hours')}</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t('level')} *
                  </label>
                  <select
                    value={formData.level}
                    onChange={(e) => setFormData({ ...formData, level: e.target.value })}
                    className={`min-h-[44px] w-full rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                      errors.level ? 'border-red-500' : 'border-slate-200'
                    }`}
                  >
                    <option value="BEGINNER">{t('beginner')}</option>
                    <option value="INTERMEDIATE">{t('intermediate')}</option>
                    <option value="EXPERT">{t('expert')}</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t('language')} *
                  </label>
                  <select
                    value={formData.language}
                    onChange={(e) => setFormData({ ...formData, language: e.target.value })}
                    className={`min-h-[44px] w-full rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                      errors.language ? 'border-red-500' : 'border-slate-200'
                    }`}
                  >
                    <option value="ENGLISH">{t('english')}</option>
                    <option value="RUSSIAN">{t('russian')}</option>
                    <option value="GEORGIAN">{t('georgian')}</option>
                  </select>
                </div>
              </div>
            </section>

            {/* Step 2: Date & Interactive Time Slot Grid */}
            <section
              data-has-error={errors.date || errors.startTime ? 'true' : undefined}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs sm:p-6"
            >
              <h2 className="text-lg font-bold text-slate-900">
                2. {t('date')} & {t('startTime')}
              </h2>

              <div className="mt-4">
                <label
                  htmlFor="lesson-date-input"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  {t('date')} *
                </label>
                <input
                  id="lesson-date-input"
                  type="date"
                  min={initialTodayYmd}
                  value={formData.date}
                  onChange={(e) =>
                    setFormData({ ...formData, date: e.target.value, startTime: '' })
                  }
                  className={`min-h-[44px] w-full rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                    errors.date ? 'border-red-500' : 'border-slate-200'
                  }`}
                />
                {errors.date && <p className="mt-1.5 text-xs text-red-600">{errors.date}</p>}
              </div>

              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-700">{t('startTime')} *</span>
                  <span className="text-xs text-slate-400">{t('timeRange')}</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                  {TIME_SLOTS.map((slot) => {
                    const slotInfo = slotAvailability[slot]
                    const disabled = slotInfo ? !slotInfo.available : false
                    const selected = formData.startTime === slot
                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={disabled}
                        onClick={() => setFormData({ ...formData, startTime: slot })}
                        className={`min-h-[44px] cursor-pointer touch-manipulation rounded-xl border px-3 py-2.5 text-center text-sm font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 ${
                          selected
                            ? 'border-[#08964c] bg-[#08964c] text-white'
                            : 'border-slate-200 bg-white text-slate-800 hover:border-[#08964c]/60 hover:bg-emerald-50/40'
                        }`}
                      >
                        <div>{slot}</div>
                        {disabled && (
                          <div className="text-[10px] font-normal text-red-500">
                            {tFlow('slotFull')}
                          </div>
                        )}
                      </button>
                    )
                  })}
                </div>
                {errors.startTime && (
                  <p className="mt-1.5 text-xs text-red-600">{errors.startTime}</p>
                )}
              </div>
            </section>

            {/* Step 3: Participant Contact Details */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">3. {t('contactInfo')}</h2>
              <p className="mt-1 text-xs text-slate-500">{tFlow('oneContactNote')}</p>

              {/* Hidden Honeypot */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="lesson-website">Website</label>
                <input
                  id="lesson-website"
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div className="mt-5 space-y-5">
                {formData.participants.map((participant, index) => {
                  const fErr = errors[`participants.${index}.firstName`]
                  const lErr = errors[`participants.${index}.lastName`]
                  const eErr = errors[`participants.${index}.email`]
                  const pErr = errors[`participants.${index}.phoneNumber`]
                  const idErr = errors[`participants.${index}.personalId`]
                  return (
                    <div
                      key={index}
                      className={
                        formData.participants.length > 1
                          ? 'rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5'
                          : ''
                      }
                    >
                      {formData.participants.length > 1 && (
                        <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                          <h3 className="text-sm font-bold text-slate-900">
                            {t('participant')} {index + 1}
                          </h3>
                          {index === 0 && (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#08964c]">
                              {tFlow('primaryContactBadge')}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div data-has-error={fErr ? 'true' : undefined}>
                          <label className="mb-1.5 block text-sm font-medium text-slate-700">
                            {t('firstName')} *
                          </label>
                          <input
                            type="text"
                            autoComplete={index === 0 ? 'given-name' : 'off'}
                            value={participant.firstName}
                            onChange={(e) => updateParticipant(index, 'firstName', e.target.value)}
                            className={`min-h-[44px] w-full rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                              fErr ? 'border-red-500' : 'border-slate-200'
                            }`}
                          />
                          {fErr && <p className="mt-1 text-xs text-red-600">{fErr}</p>}
                        </div>

                        <div data-has-error={lErr ? 'true' : undefined}>
                          <label className="mb-1.5 block text-sm font-medium text-slate-700">
                            {t('lastName')} *
                          </label>
                          <input
                            type="text"
                            autoComplete={index === 0 ? 'family-name' : 'off'}
                            value={participant.lastName}
                            onChange={(e) => updateParticipant(index, 'lastName', e.target.value)}
                            className={`min-h-[44px] w-full rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                              lErr ? 'border-red-500' : 'border-slate-200'
                            }`}
                          />
                          {lErr && <p className="mt-1 text-xs text-red-600">{lErr}</p>}
                        </div>

                        <div data-has-error={eErr ? 'true' : undefined}>
                          <label className="mb-1.5 block text-sm font-medium text-slate-700">
                            {t('email')} *
                          </label>
                          <input
                            type="email"
                            inputMode="email"
                            autoComplete={index === 0 ? 'email' : 'off'}
                            value={participant.email}
                            onChange={(e) => updateParticipant(index, 'email', e.target.value)}
                            className={`min-h-[44px] w-full rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                              eErr ? 'border-red-500' : 'border-slate-200'
                            }`}
                          />
                          {eErr && <p className="mt-1 text-xs text-red-600">{eErr}</p>}
                        </div>

                        <div data-has-error={pErr ? 'true' : undefined}>
                          <label className="mb-1.5 block text-sm font-medium text-slate-700">
                            {t('phoneNumber')} *
                          </label>
                          <MobilePhoneInput
                            name={`phone-${index}`}
                            value={participant.phoneNumber}
                            onChange={(value) => updateParticipant(index, 'phoneNumber', value)}
                            hasError={Boolean(pErr)}
                          />
                          {pErr && <p className="mt-1 text-xs text-red-600">{pErr}</p>}
                        </div>

                        <div
                          data-has-error={idErr ? 'true' : undefined}
                          className="sm:col-span-2"
                        >
                          <label className="mb-1.5 block text-sm font-medium text-slate-700">
                            {t('personalId')} *
                          </label>
                          <input
                            type="text"
                            value={participant.personalId}
                            onChange={(e) => updateParticipant(index, 'personalId', e.target.value)}
                            className={`min-h-[44px] w-full rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                              idErr ? 'border-red-500' : 'border-slate-200'
                            }`}
                          />
                          {idErr && <p className="mt-1 text-xs text-red-600">{idErr}</p>}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          </div>

          {/* Right Sticky Order Summary */}
          <aside className="lg:sticky lg:top-20 lg:col-span-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-900">{tFlow('summaryTitle')}</h2>
                <div className="inline-flex rounded-lg border border-slate-200 p-0.5">
                  {CURRENCY_BUTTONS.map((btn) => (
                    <button
                      key={btn.code}
                      type="button"
                      disabled={btn.code !== 'GEL' && !exchangeData}
                      onClick={() => setCurrency(btn.code)}
                      className={`cursor-pointer touch-manipulation rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                        currency === btn.code
                          ? 'bg-[#08964c] text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {btn.code}
                    </button>
                  ))}
                </div>
              </div>

              {exchangeData && formattedNbgDate && (
                <p className="mt-2 text-[11px] text-slate-400">
                  NBG ({formattedNbgDate})
                </p>
              )}

              <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('lessonType')}</span>
                  <span className="font-semibold text-slate-900">
                    {formData.lessonType === 'SNOWBOARD' ? t('snowboard') : t('ski')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('level')}</span>
                  <span className="font-medium text-slate-900">
                    {t(formData.level.toLowerCase())}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('language')}</span>
                  <span className="font-medium text-slate-900">
                    {t(formData.language.toLowerCase())}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('numberOfPeople')}</span>
                  <span className="font-medium text-slate-900">
                    {formData.numberOfPeople}{' '}
                    {parseInt(formData.numberOfPeople, 10) === 1 ? t('person') : t('people')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('duration')}</span>
                  <span className="font-medium text-slate-900">
                    {formData.duration}{' '}
                    {parseInt(formData.duration, 10) === 1 ? t('hour') : t('hours')}
                  </span>
                </div>
                {formData.date && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t('date')}</span>
                    <span className="font-medium text-slate-900">
                      {formData.date}
                      {formData.startTime ? ` • ${formData.startTime}` : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-5 border-t border-slate-200 pt-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-medium text-slate-600">{t('totalPrice')}</span>
                  <span className="text-2xl font-extrabold text-[#08964c] tabular-nums">
                    {formatMoney(formData.totalPrice)}
                  </span>
                </div>
                {currency !== 'GEL' && formData.totalPrice > 0 && (
                  <div className="mt-0.5 text-right text-xs text-slate-400 tabular-nums">
                    {tFlow('baseGelTotal')}: {formData.totalPrice} ₾
                  </div>
                )}
                <p className="mt-3 text-xs text-slate-500">{tFlow('payOnSiteBadge')}</p>
              </div>

              {submitError && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-5 min-h-[48px] w-full cursor-pointer touch-manipulation rounded-xl bg-[#08964c] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#067a3e] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? t('submitting') : t('book')}
              </button>
            </div>
          </aside>
        </form>
      </div>

      {/* Mobile Sticky Bottom Checkout Bar */}
      {!lessonInfo && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur-xs lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-slate-500">
                {formData.lessonType === 'SNOWBOARD' ? t('snowboard') : t('ski')} ·{' '}
                {formData.numberOfPeople}p · {formData.duration}h
              </div>
              <div className="text-lg font-extrabold text-[#08964c] tabular-nums">
                {formatMoney(formData.totalPrice)}
              </div>
            </div>
            <button
              type="submit"
              form="lesson-checkout-form"
              disabled={submitting}
              className="min-h-[44px] shrink-0 cursor-pointer touch-manipulation rounded-xl bg-[#08964c] px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#067a3e] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? t('submitting') : t('book')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
