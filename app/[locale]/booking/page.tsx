'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import DatePicker from 'react-datepicker'
import 'react-datepicker/dist/react-datepicker.css'
import PhoneInput from 'react-phone-input-2'
import 'react-phone-input-2/lib/style.css'
import { Link, useRouter } from '@/i18n/navigation'
import {
  CURRENCY_BUTTONS,
  formatConvertedAmount,
  formatNbgDate,
  type CurrencyCode,
  type ExchangeRatesResponse,
} from '@/components/Prices'

type Product = {
  id: string
  type: string
  price: number
  size?: string | null
  standard?: boolean | null
  professional?: boolean | null
  stock?: number | null
  description?: string | null
}

type CategoryTab = 'ski' | 'accessories' | 'vehicles'

type AvailabilitySlotInfo = {
  stock: number | null
  booked: number
  remaining: number | null
}

type LessonSlotInfo = {
  available: boolean
  booked: number
  remaining: number | null
  isPast: boolean
}

type GuestContact = {
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
}

const EMPTY_GUEST: GuestContact = {
  firstName: '',
  lastName: '',
  email: '',
  phoneNumber: '',
  personalId: '',
}

type ConfirmedSummary = {
  bookingNumber: string
  lessonBookingNumber?: string | null
  items: Array<{ product: Product; quantity: number }>
  startDate: Date
  endDate: Date
  days: number
  startTime?: string
  numberOfPeople: string
  guests?: GuestContact[]
  bookingTotal: number
  lessonTotal: number
  grandTotal: number
  lessonDetails?: {
    lessonType: string
    date: Date
    startTime: string
    duration: number
    numberOfPeople: number
  } | null
}

const SKI_TAB_TYPES = new Set([
  'ADULT_SKI_SET',
  'CHILD_SKI_SET',
  'ADULT_SNOWBOARD_SET',
  'CHILD_SNOWBOARD_SET',
  'SKI',
  'SNOWBOARD',
  'SKI_BOOTS',
  'SNOWBOARD_BOOTS',
])

const ACCESSORY_TAB_TYPES = new Set(['ACCESSORY', 'ADULT_CLOTH', 'CHILD_CLOTH'])
const VEHICLE_TAB_TYPES = new Set(['QUAD_BIKE', 'BAG', 'BURAN', 'WRANGLER_JEEP'])

const TYPE_SORT_ORDER: Record<string, number> = {
  ADULT_SKI_SET: 1,
  CHILD_SKI_SET: 2,
  ADULT_SNOWBOARD_SET: 3,
  CHILD_SNOWBOARD_SET: 4,
  SKI: 5,
  SNOWBOARD: 6,
  SKI_BOOTS: 7,
  SNOWBOARD_BOOTS: 8,
  ADULT_CLOTH: 9,
  CHILD_CLOTH: 10,
  ACCESSORY: 11,
  QUAD_BIKE: 12,
  BURAN: 13,
  BAG: 14,
  WRANGLER_JEEP: 15,
}

const TIME_SLOTS = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00']
const DEFAULT_LESSON_PRICING: Record<number, Record<number, number>> = {
  1: { 1: 120, 2: 200, 3: 270 },
  2: { 1: 200, 2: 360, 3: 480 },
  3: { 1: 270, 2: 480, 3: 720 },
  4: { 1: 400, 2: 640, 3: 960 },
}

function toLocalYmd(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function inclusiveDays(start: Date | null, end: Date | null): number {
  if (!start || !end) return 0
  const s = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const e = new Date(end.getFullYear(), end.getMonth(), end.getDate())
  if (e < s) return 0
  return Math.floor((e.getTime() - s.getTime()) / 86400000) + 1
}

function tabForProductType(type: string): CategoryTab {
  if (ACCESSORY_TAB_TYPES.has(type)) return 'accessories'
  if (VEHICLE_TAB_TYPES.has(type)) return 'vehicles'
  return 'ski'
}

function tabFromUrlParam(typeParam: string | null): CategoryTab {
  if (!typeParam) return 'ski'
  if (typeParam === 'ACCESSORY' || typeParam === 'ADULT_CLOTH' || typeParam === 'CHILD_CLOTH') {
    return 'accessories'
  }
  if (typeParam === 'VEHICLES' || VEHICLE_TAB_TYPES.has(typeParam)) {
    return 'vehicles'
  }
  return 'ski'
}

function downloadIcsFile(summary: ConfirmedSummary) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const fmtYmdCompact = (d: Date) =>
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
  const nextDay = new Date(
    summary.endDate.getFullYear(),
    summary.endDate.getMonth(),
    summary.endDate.getDate() + 1,
  )

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ski Rent Fanatic//Booking//EN',
    'BEGIN:VEVENT',
    `UID:${summary.bookingNumber}@skirentfanatic.ge`,
    `DTSTART;VALUE=DATE:${fmtYmdCompact(summary.startDate)}`,
    `DTEND;VALUE=DATE:${fmtYmdCompact(nextDay)}`,
    `SUMMARY:Ski Rent Fanatic Pickup (${summary.bookingNumber})`,
    'LOCATION:Redco IV Block, New Gudauri, Georgia',
    `DESCRIPTION:Booking ${summary.bookingNumber} — Total ${summary.grandTotal} GEL (Pay on site). Phone: +995577614151`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')

  const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `ski-rent-fanatic-${summary.bookingNumber}.ics`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export default function BookingPage() {
  const t = useTranslations('admin.bookings.form')
  const tFlow = useTranslations('bookingFlow')
  const tLessons = useTranslations('lessons')
  const tEquipment = useTranslations('admin.equipment.types')
  const tEquipForm = useTranslations('admin.equipment.form')
  const tPrices = useTranslations('prices')
  const locale = useLocale()
  const router = useRouter()
  const searchParams = useSearchParams()
  const productIdFromUrl = searchParams.get('productId')
  const typeFromUrl = searchParams.get('type')

  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<CategoryTab>(() =>
    tabFromUrlParam(typeFromUrl),
  )
  const [cart, setCart] = useState<Record<string, number>>(() =>
    productIdFromUrl ? { [productIdFromUrl]: 1 } : {},
  )

  const [startDate, setStartDate] = useState<Date | null>(null)
  const [endDate, setEndDate] = useState<Date | null>(null)
  const [vehicleStartTime, setVehicleStartTime] = useState('')
  const [groupSize, setGroupSize] = useState('1')

  // Real availability & NBG rates
  const [availability, setAvailability] = useState<Record<string, AvailabilitySlotInfo>>({})
  const [vehicleSlots, setVehicleSlots] = useState<
    Record<string, Record<string, AvailabilitySlotInfo>>
  >({})
  const [exchangeData, setExchangeData] = useState<ExchangeRatesResponse | null>(null)
  const [currency, setCurrency] = useState<CurrencyCode>('GEL')

  // Optional Lesson Add-on
  const [includeLesson, setIncludeLesson] = useState(false)
  const [lessonPricing, setLessonPricing] =
    useState<Record<number, Record<number, number>>>(DEFAULT_LESSON_PRICING)
  const [lessonSlots, setLessonSlots] = useState<Record<string, LessonSlotInfo>>({})
  const [lessonForm, setLessonForm] = useState({
    lessonType: 'SKI',
    level: 'BEGINNER',
    language: locale === 'ka' ? 'GEORGIAN' : locale === 'ru' ? 'RUSSIAN' : 'ENGLISH',
    date: null as Date | null,
    startTime: '',
    duration: '1',
    numberOfPeople: '1',
  })

  // Guest contact list (one form per guest) + honeypot
  const [guests, setGuests] = useState<GuestContact[]>([{ ...EMPTY_GUEST }])
  const [website, setWebsite] = useState('')

  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirmed, setConfirmed] = useState<ConfirmedSummary | null>(null)
  const [copiedRef, setCopiedRef] = useState(false)

  // Fetch catalog, NBG exchange rates, and lesson pricing
  useEffect(() => {
    let active = true

    async function loadInitial() {
      const [prodRes, ratesRes, lessonRes] = await Promise.allSettled([
        fetch('/api/products?limit=150', { cache: 'no-store' }),
        fetch('/api/exchange-rates'),
        fetch('/api/lessons'),
      ])

      if (!active) return

      if (prodRes.status === 'fulfilled' && prodRes.value.ok) {
        const json = await prodRes.value.json()
        const list: Product[] = Array.isArray(json.products) ? json.products : []
        setProducts(list)

        if (productIdFromUrl) {
          const target = list.find((p) => p.id === productIdFromUrl)
          if (target) {
            setActiveTab(tabForProductType(target.type))
          }
        }
      }

      if (ratesRes.status === 'fulfilled' && ratesRes.value.ok) {
        const ratesJson = (await ratesRes.value.json()) as ExchangeRatesResponse
        if (ratesJson?.rates?.USD && ratesJson?.rates?.EUR && ratesJson?.rates?.RUB) {
          setExchangeData(ratesJson)
        }
      }

      if (lessonRes.status === 'fulfilled' && lessonRes.value.ok) {
        const lJson = await lessonRes.value.json()
        if (lJson?.pricing) {
          setLessonPricing(lJson.pricing)
        }
      }

      setLoading(false)
    }

    loadInitial()
    return () => {
      active = false
    }
  }, [productIdFromUrl])

  // Fetch stock availability whenever rental dates or vehicleStartTime change
  useEffect(() => {
    if (!startDate || !endDate || inclusiveDays(startDate, endDate) <= 0) {
      setAvailability({})
      setVehicleSlots({})
      return
    }

    let active = true
    const sYmd = toLocalYmd(startDate)
    const eYmd = toLocalYmd(endDate)
    const qs = new URLSearchParams({ startDate: sYmd, endDate: eYmd })
    if (vehicleStartTime) qs.set('startTime', vehicleStartTime)

    fetch(`/api/availability?${qs.toString()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return
        setAvailability(json.availability || {})
        setVehicleSlots(json.vehicleSlots || {})
      })
      .catch((err) => console.error('Availability check failed:', err))

    return () => {
      active = false
    }
  }, [startDate, endDate, vehicleStartTime])

  // Sync guests array with groupSize (preserve existing entries)
  useEffect(() => {
    const parsed = parseInt(groupSize, 10)
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10) {
      return
    }
    setGuests((prev) => {
      if (prev.length === parsed) return prev
      const next: GuestContact[] = []
      for (let i = 0; i < parsed; i++) {
        next.push(prev[i] ?? { ...EMPTY_GUEST })
      }
      return next
    })
  }, [groupSize])

  // Sync optional lesson date with rental startDate if empty
  useEffect(() => {
    if (includeLesson && !lessonForm.date && startDate) {
      setLessonForm((prev) => ({ ...prev, date: startDate }))
    }
  }, [includeLesson, startDate, lessonForm.date])

  // Fetch instructor slot availability for optional lesson
  useEffect(() => {
    if (!includeLesson || !lessonForm.date) {
      setLessonSlots({})
      return
    }

    let active = true
    const dYmd = toLocalYmd(lessonForm.date)
    const qs = new URLSearchParams({
      date: dYmd,
      duration: lessonForm.duration || '1',
    })

    fetch(`/api/lessons/availability?${qs.toString()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return
        setLessonSlots(json.slots || {})
      })
      .catch((err) => console.error('Lesson availability failed:', err))

    return () => {
      active = false
    }
  }, [includeLesson, lessonForm.date, lessonForm.duration])

  const sortedProducts = useMemo(() => {
    return [...products].sort((a, b) => {
      const orderA = TYPE_SORT_ORDER[a.type] ?? 99
      const orderB = TYPE_SORT_ORDER[b.type] ?? 99
      if (orderA !== orderB) return orderA - orderB
      return a.price - b.price
    })
  }, [products])

  const tabProducts = useMemo(() => {
    return sortedProducts.filter((p) => {
      if (activeTab === 'ski') return SKI_TAB_TYPES.has(p.type)
      if (activeTab === 'accessories') return ACCESSORY_TAB_TYPES.has(p.type)
      return VEHICLE_TAB_TYPES.has(p.type)
    })
  }, [sortedProducts, activeTab])

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => {
        const product = products.find((p) => p.id === productId)
        return product ? { product, quantity } : null
      })
      .filter((entry): entry is { product: Product; quantity: number } => entry !== null)
  }, [cart, products])

  const tabSelectedCounts = useMemo(() => {
    const counts: Record<CategoryTab, number> = { ski: 0, accessories: 0, vehicles: 0 }
    for (const item of cartItems) {
      counts[tabForProductType(item.product.type)] += item.quantity
    }
    return counts
  }, [cartItems])

  const hasVehicleInCart = useMemo(
    () => cartItems.some((item) => VEHICLE_TAB_TYPES.has(item.product.type)),
    [cartItems],
  )

  const rentalDays = inclusiveDays(startDate, endDate)

  const equipmentTotalGel = useMemo(() => {
    if (rentalDays <= 0) return 0
    const daily = cartItems.reduce(
      (sum, item) => sum + item.product.price * item.quantity,
      0,
    )
    return Math.round(daily * rentalDays * 100) / 100
  }, [cartItems, rentalDays])

  const lessonTotalGel = useMemo(() => {
    if (!includeLesson) return 0
    const people = parseInt(lessonForm.numberOfPeople, 10) || 1
    const hours = parseInt(lessonForm.duration, 10) || 1
    return lessonPricing[people]?.[hours] ?? 0
  }, [includeLesson, lessonForm.numberOfPeople, lessonForm.duration, lessonPricing])

  const grandTotalGel = Math.round((equipmentTotalGel + lessonTotalGel) * 100) / 100

  const formatMoney = (gelAmount: number) => {
    if (currency === 'GEL' || !exchangeData?.rates) {
      return `${gelAmount} ₾`
    }
    return formatConvertedAmount(gelAmount, currency, exchangeData.rates)
  }

  const updateCartQuantity = (product: Product, delta: number) => {
    const stockInfo = availability[product.id]
    const maxRemaining =
      stockInfo && stockInfo.remaining !== null
        ? stockInfo.remaining
        : product.stock !== null && product.stock !== undefined
          ? product.stock
          : 20

    setCart((prev) => {
      const current = prev[product.id] || 0
      const next = Math.max(0, Math.min(maxRemaining, Math.min(20, current + delta)))
      const copy = { ...prev }
      if (next <= 0) {
        delete copy[product.id]
      } else {
        copy[product.id] = next
      }
      return copy
    })
    setSubmitError(null)
  }

  const adjustGuestCount = (delta: number) => {
    const current = parseInt(groupSize, 10)
    const base = Number.isInteger(current) && current >= 1 ? current : 1
    const next = Math.min(10, Math.max(1, base + delta))
    setGroupSize(String(next))
  }

  const updateGuest = (index: number, field: keyof GuestContact, value: string) => {
    setGuests((prev) =>
      prev.map((guest, idx) => (idx === index ? { ...guest, [field]: value } : guest)),
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrors({})
    setSubmitError(null)

    const newErrors: Record<string, string> = {}

    if (cartItems.length === 0) {
      newErrors.items = tFlow('errors.selectItems')
    }
    if (!startDate || !endDate) {
      newErrors.dates = tFlow('errors.selectDates')
    } else if (endDate < startDate) {
      newErrors.dates = tFlow('errors.endBeforeStart')
    } else if (rentalDays > 14) {
      newErrors.dates = tFlow('errors.maxTwoWeeks')
    }

    if (hasVehicleInCart && !vehicleStartTime) {
      newErrors.vehicleStartTime = tFlow('errors.selectVehicleTime')
    }

    if (
      includeLesson &&
      (!lessonForm.date || !lessonForm.startTime || !lessonForm.duration)
    ) {
      newErrors.lesson = tFlow('errors.selectLessonDetails')
    }

    const effectiveGuestCount = Math.min(10, Math.max(1, parseInt(groupSize, 10) || 1))
    const activeGuests = Array.from(
      { length: effectiveGuestCount },
      (_, idx) => guests[idx] ?? { ...EMPTY_GUEST },
    )

    activeGuests.forEach((guest, index) => {
      if (!guest.firstName.trim()) {
        newErrors[`guests.${index}.firstName`] = tFlow('errors.firstNameRequired')
      }
      if (!guest.lastName.trim()) {
        newErrors[`guests.${index}.lastName`] = tFlow('errors.lastNameRequired')
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guest.email.trim())) {
        newErrors[`guests.${index}.email`] = tFlow('errors.invalidEmail')
      }
      if (!guest.phoneNumber.trim() || guest.phoneNumber.replace(/\D/g, '').length < 6) {
        newErrors[`guests.${index}.phoneNumber`] = tFlow('errors.phoneRequired')
      }
      if (!guest.personalId.trim()) {
        newErrors[`guests.${index}.personalId`] = tFlow('errors.personalIdRequired')
      }
    })

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      setSubmitError(tFlow('errors.fixErrors'))
      return
    }

    const sanitizedGuests: GuestContact[] = activeGuests.map((guest) => ({
      firstName: guest.firstName.trim(),
      lastName: guest.lastName.trim(),
      email: guest.email.trim(),
      phoneNumber: guest.phoneNumber.trim(),
      personalId: guest.personalId.trim(),
    }))
    const primaryGuest = sanitizedGuests[0]

    setSubmitting(true)
    try {
      const payload: Record<string, unknown> = {
        items: cartItems.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
        })),
        startDate: toLocalYmd(startDate!),
        endDate: toLocalYmd(endDate!),
        startTime: hasVehicleInCart ? vehicleStartTime : '',
        duration: hasVehicleInCart ? '1' : '',
        numberOfPeople: String(effectiveGuestCount),
        firstName: primaryGuest.firstName,
        lastName: primaryGuest.lastName,
        email: primaryGuest.email,
        phoneNumber: primaryGuest.phoneNumber,
        personalId: primaryGuest.personalId,
        participants: sanitizedGuests,
        website,
        locale,
      }

      if (includeLesson && lessonForm.date) {
        payload.lesson = {
          lessonType: lessonForm.lessonType,
          level: lessonForm.level,
          language: lessonForm.language,
          date: toLocalYmd(lessonForm.date),
          startTime: lessonForm.startTime,
          duration: Number(lessonForm.duration),
          numberOfPeople: Number(lessonForm.numberOfPeople),
        }
      }

      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.message || tFlow('errors.submitFailed'))
      }

      setConfirmed({
        bookingNumber: data.bookingNumber,
        lessonBookingNumber: data.lessonBookingNumber || null,
        items: cartItems,
        startDate: startDate!,
        endDate: endDate!,
        days: rentalDays,
        startTime: hasVehicleInCart ? vehicleStartTime : undefined,
        numberOfPeople: String(effectiveGuestCount),
        guests: sanitizedGuests,
        bookingTotal: typeof data.totalPrice === 'number' ? data.totalPrice : equipmentTotalGel,
        lessonTotal: typeof data.lessonTotalPrice === 'number' ? data.lessonTotalPrice : lessonTotalGel,
        grandTotal: typeof data.grandTotal === 'number' ? data.grandTotal : grandTotalGel,
        lessonDetails:
          includeLesson && lessonForm.date
            ? {
                lessonType: lessonForm.lessonType,
                date: lessonForm.date,
                startTime: lessonForm.startTime,
                duration: Number(lessonForm.duration),
                numberOfPeople: Number(lessonForm.numberOfPeople),
              }
            : null,
      })
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : tFlow('errors.submitFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const closeAndRedirectHome = () => {
    setConfirmed(null)
    router.push('/')
  }

  const formattedNbgDate = formatNbgDate(exchangeData?.date)

  return (
    <div className="min-h-screen bg-slate-50 py-10 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Page Heading */}
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {tFlow('pageTitle')}
          </h1>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm text-slate-500 sm:text-base">
            {tFlow('pageSubtitle')}
          </p>
        </div>

        {/* Confirmation Modal */}
        {confirmed && (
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
                  className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  ✕
                </button>
              </div>

              <p className="mt-2 text-sm text-slate-600">{t('emailSentNotice')}</p>

              {/* References + Copy */}
              <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <div className="flex-1">
                  <div className="text-xs font-medium text-emerald-900">
                    {t('bookingNumber')}
                  </div>
                  <div className="mt-0.5 font-mono text-xl font-bold text-[#08964c]">
                    {confirmed.bookingNumber}
                  </div>
                  {confirmed.lessonBookingNumber && (
                    <div className="mt-1 text-xs text-emerald-900">
                      {tFlow('lessonRefLabel')}:{' '}
                      <span className="font-mono font-bold">
                        {confirmed.lessonBookingNumber}
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(confirmed.bookingNumber)
                    setCopiedRef(true)
                    setTimeout(() => setCopiedRef(false), 2000)
                  }}
                  className="cursor-pointer rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#08964c] transition-colors hover:bg-emerald-50"
                >
                  {copiedRef ? tFlow('copied') : tFlow('copyReference')}
                </button>
              </div>

              {/* Details Breakdown */}
              <div className="mt-5 space-y-3 border-y border-slate-100 py-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('dates')}</span>
                  <span className="font-semibold text-slate-900">
                    {toLocalYmd(confirmed.startDate)} – {toLocalYmd(confirmed.endDate)} ({confirmed.days}{' '}
                    {confirmed.days === 1 ? tFlow('daySingular') : tFlow('dayPlural')})
                  </span>
                </div>

                <div>
                  <div className="text-slate-500">{t('equipment')}</div>
                  <ul className="mt-1.5 space-y-1 text-slate-900">
                    {confirmed.items.map(({ product, quantity }) => (
                      <li key={product.id} className="flex justify-between">
                        <span>
                          {quantity}× {tEquipment(product.type) || product.type.replace(/_/g, ' ')}
                          {product.description ? ` (${product.description})` : ''}
                          {product.size ? ` — ${product.size}` : ''}
                        </span>
                        <span className="font-medium tabular-nums">
                          {formatMoney(product.price * quantity * confirmed.days)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {confirmed.lessonDetails && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">{tFlow('lessonSummaryLabel')}</span>
                    <span className="font-medium text-slate-900">
                      {confirmed.lessonDetails.lessonType === 'SNOWBOARD'
                        ? tLessons('snowboard')
                        : tLessons('ski')}{' '}
                      ({toLocalYmd(confirmed.lessonDetails.date)}{' '}
                      {confirmed.lessonDetails.startTime}) — {formatMoney(confirmed.lessonTotal)}
                    </span>
                  </div>
                )}

                {confirmed.guests && confirmed.guests.length > 1 && (
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-slate-500">{tFlow('guestsListTitle')}</span>
                    <span className="text-right font-medium text-slate-900">
                      {confirmed.guests
                        .map((g) => `${g.firstName} ${g.lastName}`.trim())
                        .join(', ')}
                    </span>
                  </div>
                )}

                <div className="flex justify-between pt-2 text-base font-bold text-slate-900">
                  <span>{t('totalPrice')}</span>
                  <span className="text-[#08964c] tabular-nums">
                    {confirmed.grandTotal} ₾
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <a
                  href={`https://wa.me/995577614151?text=${encodeURIComponent(
                    `Hi Ski Rent Fanatic! My booking reference is ${confirmed.bookingNumber} (${toLocalYmd(confirmed.startDate)} to ${toLocalYmd(confirmed.endDate)}).`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-xl bg-[#08964c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e]"
                >
                  {tFlow('whatsappButton')}
                </a>

                <button
                  type="button"
                  onClick={() => downloadIcsFile(confirmed)}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                >
                  {tFlow('addToCalendar')}
                </button>

                <Link
                  href={`/booking/status?ref=${encodeURIComponent(confirmed.bookingNumber)}`}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                >
                  {tFlow('checkStatusButton')}
                </Link>

                <button
                  type="button"
                  onClick={closeAndRedirectHome}
                  className="cursor-pointer rounded-xl bg-[#08964c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e]"
                >
                  {t('close')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main 2-Column Checkout Form */}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left Column */}
          <div className="space-y-6 lg:col-span-8">
            {/* Step 1: Rental Dates */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
              <h2 className="text-lg font-bold text-slate-900">{tFlow('stepDates')}</h2>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t('startDate')} *
                  </label>
                  <DatePicker
                    selected={startDate}
                    onChange={(date: Date | null) => {
                      setStartDate(date)
                      if (date && endDate && endDate < date) {
                        setEndDate(date)
                      }
                    }}
                    minDate={new Date()}
                    selectsStart
                    startDate={startDate}
                    endDate={endDate}
                    dateFormat="yyyy-MM-dd"
                    placeholderText={t('selectStartDate')}
                    className={`w-full rounded-xl border px-4 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none ${
                      errors.dates ? 'border-red-500' : 'border-slate-200'
                    }`}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {t('endDate')} *
                  </label>
                  <DatePicker
                    selected={endDate}
                    onChange={(date: Date | null) => setEndDate(date)}
                    minDate={startDate || new Date()}
                    maxDate={
                      startDate
                        ? new Date(
                            startDate.getFullYear(),
                            startDate.getMonth(),
                            startDate.getDate() + 13,
                          )
                        : undefined
                    }
                    selectsEnd
                    startDate={startDate}
                    endDate={endDate}
                    dateFormat="yyyy-MM-dd"
                    placeholderText={t('selectEndDate')}
                    className={`w-full rounded-xl border px-4 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none ${
                      errors.dates ? 'border-red-500' : 'border-slate-200'
                    }`}
                  />
                </div>
              </div>
              {errors.dates && (
                <p className="mt-2 text-xs font-medium text-red-600">{errors.dates}</p>
              )}
            </section>

            {/* Step 2: Visual Equipment Cards + Category Tabs */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900">{tFlow('stepEquipment')}</h2>
                {cartItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart({})}
                    className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-red-600"
                  >
                    {tFlow('clearCart')}
                  </button>
                )}
              </div>

              {/* Category Tabs */}
              <div className="mt-4 flex flex-wrap gap-2">
                {(
                  [
                    { id: 'ski', label: tFlow('tabSki') },
                    { id: 'accessories', label: tFlow('tabAccessories') },
                    { id: 'vehicles', label: tFlow('tabVehicles') },
                  ] as const
                ).map((tab) => {
                  const isActive = activeTab === tab.id
                  const badgeCount = tabSelectedCounts[tab.id]
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                        isActive
                          ? 'border-slate-900 bg-[#08964c] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {badgeCount > 0 && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                            isActive
                              ? 'bg-[#08964c] text-white'
                              : 'bg-emerald-50 text-[#08964c]'
                          }`}
                        >
                          {badgeCount}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              {/* Product Card Grid */}
              {loading ? (
                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-32 animate-pulse rounded-xl border border-slate-100 bg-slate-50 p-4"
                    />
                  ))}
                </div>
              ) : tabProducts.length === 0 ? (
                <p className="mt-5 text-sm text-slate-500">{tFlow('noProductsInCategory')}</p>
              ) : (
                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {tabProducts.map((product) => {
                    const qty = cart[product.id] || 0
                    const stockInfo = availability[product.id]
                    const remaining =
                      stockInfo?.remaining !== undefined
                        ? stockInfo.remaining
                        : product.stock ?? null
                    const isSoldOut = remaining !== null && remaining <= 0
                    const maxCap = remaining !== null ? remaining : 20

                    return (
                      <div
                        key={product.id}
                        className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                          qty > 0
                            ? 'border-[#08964c] bg-emerald-50/30'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                              {tEquipment(product.type) || product.type.replace(/_/g, ' ')}
                            </h3>
                            <span className="shrink-0 text-sm font-extrabold text-slate-900 tabular-nums">
                              {formatMoney(product.price)}
                              <span className="text-[11px] font-normal text-slate-400">
                                {' '}
                                / {tPrices('perDay')}
                              </span>
                            </span>
                          </div>

                          {product.description && (
                            <p className="mt-1 text-xs text-slate-500">{product.description}</p>
                          )}

                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {product.standard && (
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                {tEquipForm('standard')}
                              </span>
                            )}
                            {product.professional && (
                              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#08964c]">
                                {tEquipForm('professional')}
                              </span>
                            )}
                            {product.size && (
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                {product.size}
                              </span>
                            )}
                            {remaining !== null && (
                              <span
                                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                  isSoldOut
                                    ? 'bg-red-50 text-red-600'
                                    : remaining <= 2
                                      ? 'bg-amber-50 text-amber-700'
                                      : 'bg-emerald-50 text-[#08964c]'
                                }`}
                              >
                                {isSoldOut
                                  ? tFlow('soldOut')
                                  : tFlow('leftInStock', { count: remaining })}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 flex items-center justify-end">
                          {qty === 0 ? (
                            <button
                              type="button"
                              disabled={isSoldOut}
                              onClick={() => updateCartQuantity(product, 1)}
                              className="cursor-pointer rounded-lg bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-[#08964c] transition-colors hover:bg-[#08964c] hover:text-white disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                            >
                              {isSoldOut ? tFlow('soldOut') : `+ ${tFlow('add')}`}
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-2 rounded-lg border border-[#08964c]/30 bg-white px-2 py-1">
                              <button
                                type="button"
                                aria-label="Decrease quantity"
                                onClick={() => updateCartQuantity(product, -1)}
                                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-slate-100 text-sm font-bold text-slate-700 hover:bg-slate-200"
                              >
                                −
                              </button>
                              <span className="min-w-[1.5rem] text-center text-sm font-bold text-slate-900 tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                disabled={qty >= maxCap}
                                onClick={() => updateCartQuantity(product, 1)}
                                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-[#08964c] text-sm font-bold text-white hover:bg-[#067a3e] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {errors.items && (
                <p className="mt-3 text-xs font-medium text-red-600">{errors.items}</p>
              )}

              {/* Vehicle Pickup Slot & Passengers (only when cart contains a vehicle) */}
              {hasVehicleInCart && (
                <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      {tFlow('vehicleTimeTitle')}
                    </h3>
                    <span className="text-xs text-slate-500">
                      {tFlow('vehicleDurationFixed')}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        {tLessons('startTime')} *
                      </label>
                      <select
                        value={vehicleStartTime}
                        onChange={(e) => setVehicleStartTime(e.target.value)}
                        className={`w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-900 ${
                          errors.vehicleStartTime ? 'border-red-500' : 'border-slate-200'
                        }`}
                      >
                        <option value="">{tLessons('selectTime')}</option>
                        {TIME_SLOTS.map((slot) => {
                          const vehicleCart = cartItems.filter((i) =>
                            VEHICLE_TAB_TYPES.has(i.product.type),
                          )
                          const isFull = vehicleCart.some((item) => {
                            const sInfo = vehicleSlots[item.product.id]?.[slot]
                            return (
                              sInfo &&
                              sInfo.remaining !== null &&
                              sInfo.remaining < item.quantity
                            )
                          })
                          return (
                            <option key={slot} value={slot} disabled={isFull}>
                              {slot} {isFull ? `(${tFlow('slotFull')})` : ''}
                            </option>
                          )
                        })}
                      </select>
                      {errors.vehicleStartTime && (
                        <p className="mt-1 text-xs text-red-600">
                          {errors.vehicleStartTime}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        {t('numberOfPeople')}
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={groupSize}
                        onChange={(e) => setGroupSize(e.target.value)}
                        onBlur={() => {
                          const parsed = parseInt(groupSize, 10)
                          const clamped = Number.isInteger(parsed)
                            ? Math.min(10, Math.max(1, parsed))
                            : 1
                          setGroupSize(String(clamped))
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Step 3: Optional Lesson Add-On */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
              <label className="flex cursor-pointer items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {tFlow('lessonToggleTitle')}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {tFlow('lessonToggleSubtitle')}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={includeLesson}
                  onChange={(e) => setIncludeLesson(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-[#08964c] focus:ring-[#08964c]"
                />
              </label>

              {includeLesson && (
                <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      {tLessons('lessonType')}
                    </label>
                    <select
                      value={lessonForm.lessonType}
                      onChange={(e) =>
                        setLessonForm({ ...lessonForm, lessonType: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                    >
                      <option value="SKI">{tLessons('ski')}</option>
                      <option value="SNOWBOARD">{tLessons('snowboard')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      {tLessons('level')}
                    </label>
                    <select
                      value={lessonForm.level}
                      onChange={(e) =>
                        setLessonForm({ ...lessonForm, level: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                    >
                      <option value="BEGINNER">{tLessons('beginner')}</option>
                      <option value="INTERMEDIATE">{tLessons('intermediate')}</option>
                      <option value="EXPERT">{tLessons('expert')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      {tLessons('language')}
                    </label>
                    <select
                      value={lessonForm.language}
                      onChange={(e) =>
                        setLessonForm({ ...lessonForm, language: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                    >
                      <option value="ENGLISH">{tLessons('english')}</option>
                      <option value="RUSSIAN">{tLessons('russian')}</option>
                      <option value="GEORGIAN">{tLessons('georgian')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      {tFlow('lessonDate')} *
                    </label>
                    <DatePicker
                      selected={lessonForm.date}
                      onChange={(date: Date | null) =>
                        setLessonForm({ ...lessonForm, date })
                      }
                      minDate={new Date()}
                      dateFormat="yyyy-MM-dd"
                      placeholderText={tLessons('selectDate')}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      {tLessons('duration')}
                    </label>
                    <select
                      value={lessonForm.duration}
                      onChange={(e) =>
                        setLessonForm({ ...lessonForm, duration: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                    >
                      <option value="1">1 {tLessons('hour')}</option>
                      <option value="2">2 {tLessons('hours')}</option>
                      <option value="3">3 {tLessons('hours')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      {tFlow('lessonPeople')}
                    </label>
                    <select
                      value={lessonForm.numberOfPeople}
                      onChange={(e) =>
                        setLessonForm({ ...lessonForm, numberOfPeople: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                    >
                      <option value="1">1 {tLessons('person')}</option>
                      <option value="2">2 {tLessons('people')}</option>
                      <option value="3">3 {tLessons('people')}</option>
                      <option value="4">4 {tLessons('people')}</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      {tLessons('startTime')} *
                    </label>
                    <select
                      value={lessonForm.startTime}
                      onChange={(e) =>
                        setLessonForm({ ...lessonForm, startTime: e.target.value })
                      }
                      className={`w-full rounded-xl border px-3 py-2.5 text-sm text-slate-900 ${
                        errors.lesson ? 'border-red-500' : 'border-slate-200'
                      }`}
                    >
                      <option value="">{tLessons('selectTime')}</option>
                      {TIME_SLOTS.map((slot) => {
                        const info = lessonSlots[slot]
                        const disabled = info ? !info.available : false
                        return (
                          <option key={slot} value={slot} disabled={disabled}>
                            {slot}
                            {disabled ? ` (${tFlow('slotFull')})` : ''}
                          </option>
                        )
                      })}
                    </select>
                    {errors.lesson && (
                      <p className="mt-1.5 text-xs font-medium text-red-600">
                        {errors.lesson}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Step 4: Contact Details (one form per guest) */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
              <h2 className="text-lg font-bold text-slate-900">{tFlow('stepContact')}</h2>
              <p className="mt-1 text-xs text-slate-500">{tFlow('oneContactNote')}</p>

              {/* Number of riders / guests selector */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                <label
                  htmlFor="group-size-input"
                  className="text-sm font-medium text-slate-800"
                >
                  {tFlow('groupSizeLabel')}
                </label>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease guests"
                    disabled={(parseInt(groupSize, 10) || 1) <= 1}
                    onClick={() => adjustGuestCount(-1)}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    −
                  </button>
                  <input
                    id="group-size-input"
                    type="number"
                    min={1}
                    max={10}
                    value={groupSize}
                    onChange={(e) => setGroupSize(e.target.value)}
                    onBlur={() => {
                      const parsed = parseInt(groupSize, 10)
                      const clamped = Number.isInteger(parsed)
                        ? Math.min(10, Math.max(1, parsed))
                        : 1
                      setGroupSize(String(clamped))
                    }}
                    className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-sm font-bold text-slate-900 tabular-nums focus:border-[#08964c] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Increase guests"
                    disabled={(parseInt(groupSize, 10) || 1) >= 10}
                    onClick={() => adjustGuestCount(1)}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-[#08964c] text-sm font-bold text-white hover:bg-[#067a3e] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Hidden Honeypot against automated spam bots */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="website">Website</label>
                <input
                  id="website"
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              <div className="mt-5 space-y-5">
                {guests.map((guest, index) => (
                  <div
                    key={index}
                    className={
                      guests.length > 1
                        ? 'rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5'
                        : ''
                    }
                  >
                    {guests.length > 1 && (
                      <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                        <h3 className="text-sm font-bold text-slate-900">
                          {tFlow('guestHeading', { number: index + 1 })}
                        </h3>
                        {index === 0 && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#08964c]">
                            {tFlow('primaryContactBadge')}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-sm font-medium text-slate-700">
                          {t('firstName')} *
                        </label>
                        <input
                          type="text"
                          value={guest.firstName}
                          onChange={(e) => updateGuest(index, 'firstName', e.target.value)}
                          className={`w-full rounded-xl border bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none ${
                            errors[`guests.${index}.firstName`]
                              ? 'border-red-500'
                              : 'border-slate-200'
                          }`}
                        />
                        {errors[`guests.${index}.firstName`] && (
                          <p className="mt-1 text-xs text-red-600">
                            {errors[`guests.${index}.firstName`]}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="mb-1.5 block text-sm font-medium text-slate-700">
                          {t('lastName')} *
                        </label>
                        <input
                          type="text"
                          value={guest.lastName}
                          onChange={(e) => updateGuest(index, 'lastName', e.target.value)}
                          className={`w-full rounded-xl border bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none ${
                            errors[`guests.${index}.lastName`]
                              ? 'border-red-500'
                              : 'border-slate-200'
                          }`}
                        />
                        {errors[`guests.${index}.lastName`] && (
                          <p className="mt-1 text-xs text-red-600">
                            {errors[`guests.${index}.lastName`]}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="mb-1.5 block text-sm font-medium text-slate-700">
                          {t('email')} *
                        </label>
                        <input
                          type="email"
                          value={guest.email}
                          onChange={(e) => updateGuest(index, 'email', e.target.value)}
                          className={`w-full rounded-xl border bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none ${
                            errors[`guests.${index}.email`]
                              ? 'border-red-500'
                              : 'border-slate-200'
                          }`}
                        />
                        {errors[`guests.${index}.email`] && (
                          <p className="mt-1 text-xs text-red-600">
                            {errors[`guests.${index}.email`]}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="mb-1.5 block text-sm font-medium text-slate-700">
                          {t('phone')} *
                        </label>
                        <PhoneInput
                          country="ge"
                          value={guest.phoneNumber}
                          onChange={(val) => updateGuest(index, 'phoneNumber', val)}
                          inputProps={{ name: `phone-${index}` }}
                          inputStyle={{
                            width: '100%',
                            height: '42px',
                            fontSize: '14px',
                            borderRadius: '0.75rem',
                            borderColor: errors[`guests.${index}.phoneNumber`]
                              ? '#ef4444'
                              : undefined,
                          }}
                          buttonStyle={{
                            borderTopLeftRadius: '0.75rem',
                            borderBottomLeftRadius: '0.75rem',
                            borderColor: errors[`guests.${index}.phoneNumber`]
                              ? '#ef4444'
                              : undefined,
                          }}
                        />
                        {errors[`guests.${index}.phoneNumber`] && (
                          <p className="mt-1 text-xs text-red-600">
                            {errors[`guests.${index}.phoneNumber`]}
                          </p>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-sm font-medium text-slate-700">
                          {t('personalId')} *
                        </label>
                        <input
                          type="text"
                          value={guest.personalId}
                          onChange={(e) => updateGuest(index, 'personalId', e.target.value)}
                          className={`w-full rounded-xl border bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none ${
                            errors[`guests.${index}.personalId`]
                              ? 'border-red-500'
                              : 'border-slate-200'
                          }`}
                        />
                        {errors[`guests.${index}.personalId`] && (
                          <p className="mt-1 text-xs text-red-600">
                            {errors[`guests.${index}.personalId`]}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Right Sticky Order Summary */}
          <aside className="lg:col-span-4 lg:sticky lg:top-20">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-900">{tFlow('summaryTitle')}</h2>
                <div className="inline-flex rounded-lg border border-slate-200 p-0.5">
                  {CURRENCY_BUTTONS.map((btn) => (
                    <button
                      key={btn.code}
                      type="button"
                      disabled={btn.code !== 'GEL' && !exchangeData}
                      onClick={() => setCurrency(btn.code)}
                      className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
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

              {exchangeData && (
                <p className="mt-2 text-[11px] text-slate-400">
                  {tPrices('nbgRateLabel')}
                  {formattedNbgDate ? ` (${formattedNbgDate})` : ''}
                </p>
              )}

              <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm">
                {cartItems.length === 0 ? (
                  <p className="text-slate-500">{tFlow('emptyCart')}</p>
                ) : (
                  cartItems.map(({ product, quantity }) => (
                    <div key={product.id} className="flex items-start justify-between gap-3">
                      <div className="text-slate-700">
                        <span className="font-semibold text-slate-900">{quantity}×</span>{' '}
                        {tEquipment(product.type) || product.type.replace(/_/g, ' ')}
                        {product.size ? ` (${product.size})` : ''}
                        {rentalDays > 0 && (
                          <div className="text-xs text-slate-400">
                            {formatMoney(product.price)} × {rentalDays}{' '}
                            {rentalDays === 1 ? tFlow('daySingular') : tFlow('dayPlural')}
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                        {rentalDays > 0
                          ? formatMoney(product.price * quantity * rentalDays)
                          : `${formatMoney(product.price * quantity)}/${tPrices('perDay')}`}
                      </span>
                    </div>
                  ))
                )}

                {includeLesson && (
                  <div className="flex items-start justify-between gap-3 border-t border-slate-100 pt-3">
                    <div className="text-slate-700">
                      {tFlow('lessonSummaryLabel')} (
                      {lessonForm.lessonType === 'SNOWBOARD'
                        ? tLessons('snowboard')
                        : tLessons('ski')}
                      , {lessonForm.duration}h, {lessonForm.numberOfPeople}p)
                    </div>
                    <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                      {formatMoney(lessonTotalGel)}
                    </span>
                  </div>
                )}
              </div>

              {/* Total */}
              <div className="mt-5 border-t border-slate-200 pt-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-medium text-slate-600">
                    {tFlow('estimatedTotal')}
                  </span>
                  <span className="text-2xl font-extrabold text-[#08964c] tabular-nums">
                    {formatMoney(grandTotalGel)}
                  </span>
                </div>
                {currency !== 'GEL' && grandTotalGel > 0 && (
                  <div className="mt-0.5 text-right text-xs text-slate-400 tabular-nums">
                    {tFlow('baseGelTotal')}: {grandTotalGel} ₾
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
                className="mt-5 w-full cursor-pointer rounded-xl bg-[#08964c] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#067a3e] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? tFlow('submittingBooking') : tFlow('submitBooking')}
              </button>
            </div>
          </aside>
        </form>
      </div>
    </div>
  )
}
