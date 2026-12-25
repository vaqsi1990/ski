'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Link, useRouter } from '@/i18n/navigation'
import MobilePhoneInput from '@/components/MobilePhoneInput'
import MobileDateInput from '@/components/MobileDateInput'
import {
  CURRENCY_BUTTONS,
  formatConvertedAmount,
  formatNbgDate,
  type CurrencyCode,
  type ExchangeRatesResponse,
} from '@/components/Prices'
import type { InitialProduct } from '@/lib/booking-initial-data'
import {
  CHILD_AGES,
  CLOTHING_SIZES,
  REPAIR_TIME_SLOTS,
  formatItemSpecsSummary,
  getItemSpecRequirement,
  getProductPriceOptions,
  isRepairProductType,
  isSpecialProductType,
  needsAnySpec,
  sanitizeUnitSpec,
  type ItemUnitSpec,
} from '@/lib/item-specs'
import { getCurrentTbilisiHour } from '@/lib/date-range'

type EquipmentTab = 'ski' | 'accessories' | 'lessons' | 'special' | 'repair' | 'vehicles'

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
  items: Array<{
    product: InitialProduct
    quantity: number
    unitPrice?: number
    details?: ItemUnitSpec[]
  }>
  startDate: string
  endDate: string
  days: number
  startTime?: string
  numberOfPeople: string
  guests?: GuestContact[]
  bookingTotal: number
  lessonTotal: number
  grandTotal: number
  lessonDetails?: {
    lessonType: string
    date: string
    startTime: string
    duration: number
    numberOfPeople: number
  } | null
}

const SKI_TAB_TYPES = new Set([
  'ADULT_SKI_SET',
  'CHILD_SKI_SET',
  'ADULT_SNOWBOARD_SET',
  'PROFESSIONAL_SNOWBOARD_SET',
  'CHILD_SNOWBOARD_SET',
  'SKI',
  'SNOWBOARD',
  'SKI_BOOTS',
  'SNOWBOARD_BOOTS',
])

const SNOWBOARD_GEAR_TYPES = new Set([
  'ADULT_SNOWBOARD_SET',
  'PROFESSIONAL_SNOWBOARD_SET',
  'CHILD_SNOWBOARD_SET',
  'SNOWBOARD',
  'SNOWBOARD_BOOTS',
])

const SKI_GEAR_TYPES = new Set([
  'ADULT_SKI_SET',
  'CHILD_SKI_SET',
  'SKI',
  'SKI_BOOTS',
])

const ACCESSORY_TAB_TYPES = new Set(['ACCESSORY', 'ADULT_CLOTH', 'CHILD_CLOTH', 'CLOTHES'])
const VEHICLE_TAB_TYPES = new Set(['QUAD_BIKE', 'BAG', 'BURAN', 'WRANGLER_JEEP'])

const TYPE_SORT_ORDER: Record<string, number> = {
  ADULT_SKI_SET: 1,
  CHILD_SKI_SET: 2,
  ADULT_SNOWBOARD_SET: 3,
  PROFESSIONAL_SNOWBOARD_SET: 3.5,
  CHILD_SNOWBOARD_SET: 4,
  SKI: 5,
  SNOWBOARD: 6,
  SKI_BOOTS: 7,
  SNOWBOARD_BOOTS: 8,
  ADULT_CLOTH: 9,
  CHILD_CLOTH: 10,
  CLOTHES: 11,
  ACCESSORY: 12,
  QUAD_BIKE: 13,
  BURAN: 14,
  BAG: 15,
  WRANGLER_JEEP: 16,
  STEP_ON: 17,
  SKI_TOUR: 18,
  SHORT_CARVING_SKIS: 19,
  SPLITBOARD_SETUP: 20,
  REPAIR_SERVICE: 21,
}

const TIME_SLOTS = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00']

function addDaysYmd(ymd: string, daysToAdd: number): string {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return ymd
  const [, y, m, d] = match
  const ms = Date.UTC(Number(y), Number(m) - 1, Number(d) + daysToAdd)
  const out = new Date(ms)
  const oy = out.getUTCFullYear()
  const om = String(out.getUTCMonth() + 1).padStart(2, '0')
  const od = String(out.getUTCDate()).padStart(2, '0')
  return `${oy}-${om}-${od}`
}

function inclusiveDaysYmd(startYmd: string, endYmd: string): number {
  const sm = startYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const em = endYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!sm || !em) return 0
  const sMs = Date.UTC(Number(sm[1]), Number(sm[2]) - 1, Number(sm[3]))
  const eMs = Date.UTC(Number(em[1]), Number(em[2]) - 1, Number(em[3]))
  if (eMs < sMs) return 0
  return Math.floor((eMs - sMs) / 86400000) + 1
}

function tabForProductType(type: string): EquipmentTab {
  if (isRepairProductType(type)) return 'repair'
  if (isSpecialProductType(type)) return 'special'
  if (ACCESSORY_TAB_TYPES.has(type)) return 'accessories'
  if (VEHICLE_TAB_TYPES.has(type)) return 'vehicles'
  return 'ski'
}

function tabFromUrlParam(typeParam: string | null, lessonFirst = false): EquipmentTab {
  if (!typeParam) return 'ski'
  if (typeParam === 'REPAIR' || typeParam === 'REPAIR_SERVICE') {
    return 'repair'
  }
  if ((typeParam === 'LESSONS' || typeParam === 'LESSON') && !lessonFirst) {
    return 'lessons'
  }
  if (typeParam === 'SPECIAL' || isSpecialProductType(typeParam)) {
    return 'special'
  }
  if (
    typeParam === 'ACCESSORY' ||
    typeParam === 'ADULT_CLOTH' ||
    typeParam === 'CHILD_CLOTH' ||
    typeParam === 'CLOTHES'
  ) {
    return 'accessories'
  }
  if (typeParam === 'VEHICLES' || VEHICLE_TAB_TYPES.has(typeParam)) {
    return 'vehicles'
  }
  return 'ski'
}

function downloadIcsFile(summary: ConfirmedSummary) {
  const startCompact = summary.startDate.replace(/-/g, '')
  const endCompact = addDaysYmd(summary.endDate, 1).replace(/-/g, '')

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ski Rent Fanatic//Booking//EN',
    'BEGIN:VEVENT',
    `UID:${summary.bookingNumber}@skirentfanatic.ge`,
    `DTSTART;VALUE=DATE:${startCompact}`,
    `DTEND;VALUE=DATE:${endCompact}`,
    `SUMMARY:Ski Rent Fanatic Pickup (${summary.bookingNumber})`,
    'LOCATION:Redco IV Block / Redco Loft 2, New Gudauri, Georgia',
    `DESCRIPTION:Booking ${summary.bookingNumber}${summary.startTime ? ` at ${summary.startTime}` : ''} — Total ${summary.grandTotal} GEL (Pay on site). Phone: +995577614151`,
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

function scrollToFirstError() {
  requestAnimationFrame(() => {
    const target = document.querySelector('[data-has-error="true"]')
    if (target instanceof HTMLElement) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  })
}

type BookingClientProps = {
  initialProducts: InitialProduct[]
  initialLessonPricing: Record<number, Record<number, number>>
  initialExchangeData: ExchangeRatesResponse | null
  initialTodayYmd: string
  initialLessonsEnabled?: boolean
  initialBlockedLessonDates?: string[]
  defaultIncludeLesson?: boolean
  lessonFirst?: boolean
}

export default function BookingClient({
  initialProducts,
  initialLessonPricing,
  initialExchangeData,
  initialTodayYmd,
  initialLessonsEnabled = true,
  initialBlockedLessonDates = [],
  defaultIncludeLesson = false,
  lessonFirst = false,
}: BookingClientProps) {
  const lessonsEnabled = initialLessonsEnabled
  const [blockedLessonDates, setBlockedLessonDates] = useState<string[]>(initialBlockedLessonDates)
  const blockedLessonDateSet = useMemo(() => new Set(blockedLessonDates), [blockedLessonDates])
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
  const withLessonFromUrl = searchParams.get('withLesson')

  const [products, setProducts] = useState<InitialProduct[]>(initialProducts)
  const [loading, setLoading] = useState(initialProducts.length === 0)
  const [activeTab, setActiveTab] = useState<EquipmentTab>(() => {
    if (productIdFromUrl) {
      return tabForProductType(
        initialProducts.find((p) => p.id === productIdFromUrl)?.type || '',
      )
    }
    const candidate = tabFromUrlParam(typeFromUrl, lessonFirst)
    return candidate === 'lessons' && !initialLessonsEnabled ? 'ski' : candidate
  })
  const [cart, setCart] = useState<Record<string, number>>(() =>
    productIdFromUrl ? { [productIdFromUrl]: 1 } : {},
  )
  const [itemSpecs, setItemSpecs] = useState<Record<string, ItemUnitSpec[]>>({})
  const [selectedPrices, setSelectedPrices] = useState<Record<string, number>>({})

  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [repairDate, setRepairDate] = useState('')
  const [repairTime, setRepairTime] = useState('')
  const [vehicleStartTime, setVehicleStartTime] = useState('')
  const [groupSize, setGroupSize] = useState('1')

  // Real availability & NBG rates
  const [availability, setAvailability] = useState<Record<string, AvailabilitySlotInfo>>({})
  const [vehicleSlots, setVehicleSlots] = useState<
    Record<string, Record<string, AvailabilitySlotInfo>>
  >({})
  const [exchangeData, setExchangeData] = useState<ExchangeRatesResponse | null>(
    initialExchangeData,
  )
  const [currency, setCurrency] = useState<CurrencyCode>('GEL')

  // Optional Lesson Add-on (always accessible in the same 1-session checkout)
  const preselectedProductType = productIdFromUrl
    ? initialProducts.find((p) => p.id === productIdFromUrl)?.type || ''
    : ''
  const preselectedIsSpecial = Boolean(preselectedProductType && isSpecialProductType(preselectedProductType))
  const preselectedIsRepair = Boolean(
    (preselectedProductType && isRepairProductType(preselectedProductType)) ||
      typeFromUrl === 'REPAIR' ||
      typeFromUrl === 'REPAIR_SERVICE',
  )
  const [includeLesson, setIncludeLesson] = useState(
    () =>
      initialLessonsEnabled &&
      !preselectedIsSpecial &&
      !preselectedIsRepair &&
      (defaultIncludeLesson ||
        typeFromUrl === 'LESSONS' ||
        typeFromUrl === 'LESSON' ||
        withLessonFromUrl === '1'),
  )
  const [lessonPricing] =
    useState<Record<number, Record<number, number>>>(initialLessonPricing)
  const [lessonSlots, setLessonSlots] = useState<Record<string, LessonSlotInfo>>({})
  const [lessonForm, setLessonForm] = useState({
    lessonType: 'SKI',
    level: 'BEGINNER',
    language: locale === 'ka' ? 'GEORGIAN' : locale === 'ru' ? 'RUSSIAN' : 'ENGLISH',
    date: '',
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

  // Only fetch fallback catalog or exchange rates client-side if SSR skipped them
  useEffect(() => {
    let active = true
    const controller = new AbortController()

    async function loadFallback() {
      const tasks: Promise<void>[] = []

      if (initialProducts.length === 0) {
        tasks.push(
          fetch('/api/products?limit=150', { cache: 'no-store', signal: controller.signal })
            .then((r) => (r.ok ? r.json() : null))
            .then((json) => {
              if (!active || !json) return
              const list: InitialProduct[] = Array.isArray(json.products) ? json.products : []
              setProducts(list)
              if (productIdFromUrl) {
                const target = list.find((p) => p.id === productIdFromUrl)
                if (target) setActiveTab(tabForProductType(target.type))
              }
            })
            .catch(() => {})
            .finally(() => {
              if (active) setLoading(false)
            }),
        )
      }

      if (!initialExchangeData) {
        tasks.push(
          fetch('/api/exchange-rates', { signal: controller.signal })
            .then((r) => (r.ok ? r.json() : null))
            .then((ratesJson: ExchangeRatesResponse | null) => {
              if (!active || !ratesJson?.rates?.USD || !ratesJson?.rates?.EUR || !ratesJson?.rates?.RUB) {
                return
              }
              setExchangeData(ratesJson)
            })
            .catch(() => {}),
        )
      }

      await Promise.all(tasks)
    }

    if (initialProducts.length === 0 || !initialExchangeData) {
      loadFallback()
    }

    return () => {
      active = false
      controller.abort()
    }
  }, [initialProducts.length, initialExchangeData, productIdFromUrl])

  // Sync activeTab / includeLesson if URL query parameters change during client navigation
  useEffect(() => {
    if (productIdFromUrl) {
      const target = products.find((p) => p.id === productIdFromUrl)
      if (target) setActiveTab(tabForProductType(target.type))
      return
    }
    if (typeFromUrl) {
      const nextTab = tabFromUrlParam(typeFromUrl, lessonFirst)
      setActiveTab(nextTab === 'lessons' && !lessonsEnabled ? 'ski' : nextTab)
      if (lessonsEnabled && (typeFromUrl === 'LESSONS' || typeFromUrl === 'LESSON')) {
        setIncludeLesson(true)
      }
    }
  }, [typeFromUrl, productIdFromUrl, lessonFirst, lessonsEnabled, products])

  // Fetch stock availability whenever rental dates or vehicleStartTime change
  useEffect(() => {
    if (!startDate || !endDate || inclusiveDaysYmd(startDate, endDate) <= 0) {
      setAvailability({})
      setVehicleSlots({})
      return
    }

    const controller = new AbortController()
    const qs = new URLSearchParams({ startDate, endDate })
    if (vehicleStartTime) qs.set('startTime', vehicleStartTime)

    fetch(`/api/availability?${qs.toString()}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!json) return
        setAvailability(json.availability || {})
        setVehicleSlots(json.vehicleSlots || {})
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          console.error('Availability check failed:', err)
        }
      })

    return () => controller.abort()
  }, [startDate, endDate, vehicleStartTime])

  // Clamp cart quantities to updated availability when dates change
  useEffect(() => {
    if (Object.keys(availability).length === 0) return
    setCart((prev) => {
      let changed = false
      const next: Record<string, number> = {}
      for (const [productId, qty] of Object.entries(prev)) {
        const info = availability[productId]
        if (!info || info.remaining === null) {
          next[productId] = qty
          continue
        }
        if (info.remaining <= 0) {
          changed = true
          continue
        }
        const clamped = Math.min(qty, info.remaining)
        if (clamped !== qty) changed = true
        next[productId] = clamped
      }
      return changed ? next : prev
    })
  }, [availability])

  // Preserve filled guest entries when groupSize grows or temporarily shrinks
  useEffect(() => {
    const parsed = parseInt(groupSize, 10)
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10) {
      return
    }
    setGuests((prev) => {
      if (prev.length >= parsed) return prev
      const next = [...prev]
      while (next.length < parsed) {
        next.push({ ...EMPTY_GUEST })
      }
      return next
    })
  }, [groupSize])

  // Fetch instructor slot availability for lesson
  useEffect(() => {
    if (!includeLesson || !lessonForm.date) {
      setLessonSlots({})
      return
    }

    const controller = new AbortController()
    const qs = new URLSearchParams({
      date: lessonForm.date,
      duration: lessonForm.duration || '1',
    })

    fetch(`/api/lessons/availability?${qs.toString()}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!json) return
        setLessonSlots(json.slots || {})
        if (Array.isArray(json.blockedDates)) {
          setBlockedLessonDates(json.blockedDates)
        }
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          console.error('Lesson availability failed:', err)
        }
      })

    return () => controller.abort()
  }, [includeLesson, lessonForm.date, lessonForm.duration])

  // Clear selected lesson slot if availability confirms it is full/past
  useEffect(() => {
    if (!lessonForm.startTime) return
    const info = lessonSlots[lessonForm.startTime]
    if (info && !info.available) {
      setLessonForm((prev) => ({ ...prev, startTime: '' }))
    }
  }, [lessonSlots, lessonForm.startTime])

  const sortedProducts = useMemo(() => {
    return [...products]
      .filter(
        (p) =>
          !(
            p.type === 'ACCESSORY' &&
            p.description?.trim().toLowerCase() === 'poles'
          ),
      )
      .sort((a, b) => {
        const orderA = TYPE_SORT_ORDER[a.type] ?? 99
        const orderB = TYPE_SORT_ORDER[b.type] ?? 99
        if (orderA !== orderB) return orderA - orderB
        return a.price - b.price
      })
  }, [products])

  const tabProducts = useMemo(() => {
    return sortedProducts.filter((p) => {
      if (isSpecialProductType(p.type) || isRepairProductType(p.type)) return false
      if (activeTab === 'lessons' || activeTab === 'repair') return false
      if (activeTab === 'ski') return SKI_TAB_TYPES.has(p.type)
      if (activeTab === 'accessories') return ACCESSORY_TAB_TYPES.has(p.type)
      return VEHICLE_TAB_TYPES.has(p.type)
    })
  }, [sortedProducts, activeTab])

  const specialProducts = useMemo(
    () => sortedProducts.filter((p) => isSpecialProductType(p.type)),
    [sortedProducts],
  )

  const repairProducts = useMemo(
    () => sortedProducts.filter((p) => isRepairProductType(p.type)),
    [sortedProducts],
  )

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => {
        const product = products.find((p) => p.id === productId)
        return product ? { product, quantity } : null
      })
      .filter((entry): entry is { product: InitialProduct; quantity: number } => entry !== null)
  }, [cart, products])

  const selectedSpecialItem = useMemo(
    () => cartItems.find((i) => isSpecialProductType(i.product.type)) ?? null,
    [cartItems],
  )
  const isSpecialMode = Boolean(selectedSpecialItem)

  const selectedRepairItem = useMemo(
    () => cartItems.find((i) => isRepairProductType(i.product.type)) ?? null,
    [cartItems],
  )
  const isRepairMode = Boolean(selectedRepairItem)
  const hasNonRepairCartItems = useMemo(
    () => cartItems.some((i) => !isRepairProductType(i.product.type)),
    [cartItems],
  )
  const isRepairBlockedByOther = isSpecialMode || hasNonRepairCartItems || includeLesson

  const getEffectiveProductPrice = (product: InitialProduct): number => {
    const opts = getProductPriceOptions(product)
    if (opts) {
      return selectedPrices[product.id] ?? opts[0]
    }
    return product.price
  }

  const equipmentQty = useMemo(
    () => cartItems.reduce((sum, i) => sum + i.quantity, 0),
    [cartItems],
  )

  const tabSelectedCounts = useMemo(() => {
    const counts: Record<EquipmentTab, number> = {
      ski: 0,
      accessories: 0,
      lessons: includeLesson ? 1 : 0,
      special: isSpecialMode ? 1 : 0,
      repair: selectedRepairItem ? selectedRepairItem.quantity : 0,
      vehicles: 0,
    }
    for (const item of cartItems) {
      if (isSpecialProductType(item.product.type) || isRepairProductType(item.product.type)) continue
      counts[tabForProductType(item.product.type)] += item.quantity
    }
    return counts
  }, [cartItems, includeLesson, isSpecialMode, selectedRepairItem])

  // Auto-select the repair service when opening /booking?type=REPAIR_SERVICE with an empty cart
  useEffect(() => {
    if (
      (typeFromUrl === 'REPAIR' || typeFromUrl === 'REPAIR_SERVICE') &&
      !productIdFromUrl &&
      cartItems.length === 0 &&
      !includeLesson &&
      repairProducts[0]
    ) {
      setCart({ [repairProducts[0].id]: 1 })
      setGroupSize('1')
    }
  }, [typeFromUrl, productIdFromUrl, cartItems.length, includeLesson, repairProducts])

  // Keep guest count synced with lesson participant count when booking a lesson individually
  useEffect(() => {
    if (cartItems.length === 0 && includeLesson) {
      setGroupSize(lessonForm.numberOfPeople)
    }
  }, [cartItems.length, includeLesson, lessonForm.numberOfPeople])

  const itemsNeedingSpecs = useMemo(
    () =>
      cartItems.filter(
        (item) =>
          !isSpecialProductType(item.product.type) &&
          needsAnySpec(getItemSpecRequirement(item.product.type)),
      ),
    [cartItems],
  )

  // Keep itemSpecs synced for ALL cart items (regular + Special)
  const allCartItemsNeedingSpecs = useMemo(
    () => cartItems.filter((item) => needsAnySpec(getItemSpecRequirement(item.product.type))),
    [cartItems],
  )

  // Keep per-unit itemSpecs synced with cart quantities while preserving filled values
  useEffect(() => {
    setItemSpecs((prev) => {
      const next: Record<string, ItemUnitSpec[]> = {}
      let changed = false

      for (const { product, quantity } of allCartItemsNeedingSpecs) {
        const existing = prev[product.id]
        if (existing && existing.length === quantity) {
          next[product.id] = existing
        } else {
          changed = true
          const units: ItemUnitSpec[] = []
          for (let i = 0; i < quantity; i++) {
            units.push(existing?.[i] ?? {})
          }
          next[product.id] = units
        }
      }

      if (!changed && Object.keys(prev).length !== Object.keys(next).length) {
        changed = true
      }

      return changed ? next : prev
    })
  }, [allCartItemsNeedingSpecs])

  const hasVehicleInCart = useMemo(
    () => cartItems.some((item) => VEHICLE_TAB_TYPES.has(item.product.type)),
    [cartItems],
  )

  // Clear selected vehicle pickup slot if dates/availability leave that slot full
  useEffect(() => {
    if (!hasVehicleInCart || !vehicleStartTime) return
    const vehicleCart = cartItems.filter((i) => VEHICLE_TAB_TYPES.has(i.product.type))
    const isFull = vehicleCart.some((item) => {
      const sInfo = vehicleSlots[item.product.id]?.[vehicleStartTime]
      return Boolean(sInfo && sInfo.remaining !== null && sInfo.remaining < item.quantity)
    })
    if (isFull) {
      setVehicleStartTime('')
    }
  }, [hasVehicleInCart, vehicleStartTime, vehicleSlots, cartItems])

  const rentalDays = inclusiveDaysYmd(startDate, endDate)

  const equipmentTotalGel = useMemo(() => {
    if (isRepairMode) {
      const total = cartItems.reduce(
        (sum, item) => sum + getEffectiveProductPrice(item.product) * item.quantity,
        0,
      )
      return Math.round(total * 100) / 100
    }
    if (rentalDays <= 0) return 0
    const daily = cartItems.reduce(
      (sum, item) => sum + getEffectiveProductPrice(item.product) * item.quantity,
      0,
    )
    return Math.round(daily * rentalDays * 100) / 100
  }, [cartItems, rentalDays, isRepairMode, selectedPrices])

  const lessonTotalGel = useMemo(() => {
    if (!includeLesson) return 0
    const people = parseInt(lessonForm.numberOfPeople, 10) || 1
    const hours = parseInt(lessonForm.duration, 10) || 1
    return lessonPricing[people]?.[hours] ?? 0
  }, [includeLesson, lessonForm.numberOfPeople, lessonForm.duration, lessonPricing])

  const grandTotalGel = Math.round((equipmentTotalGel + lessonTotalGel) * 100) / 100

  const getProductDisplay = (product: InitialProduct) => {
    const categoryLabel =
      tEquipment(product.type) || product.type.replace(/_/g, ' ')
    const rawDesc = product.description?.trim() || ''
    const descKeyMap: Record<string, string> = {
      gloves: 'gloves',
      pants: 'pants',
      jacket: 'jacket',
      goggles: 'goggles',
      helmet: 'helmet',
      poles: 'poles',
      'ski, boots, poles': 'skiBootsPoles',
      'board, boots': 'boardBoots',
      'snowboard (without boots)': 'snowboardWithoutBoots',
      'snowboard; bindings; boots': 'snowboardBindingsBoots',
    }
    const mappedKey = descKeyMap[rawDesc.toLowerCase()]
    const translatedDesc = mappedKey ? tFlow(`productLabels.${mappedKey}`) : rawDesc

    const isNamedItemCategory =
      product.type === 'ADULT_CLOTH' ||
      product.type === 'CHILD_CLOTH' ||
      product.type === 'CLOTHES' ||
      product.type === 'ACCESSORY'

    if (isNamedItemCategory && translatedDesc) {
      return {
        title: translatedDesc,
        subtitle: categoryLabel,
      }
    }

    const hideRedundantSubtitle =
      !translatedDesc ||
      rawDesc.toLowerCase() === 'ski' ||
      translatedDesc.toLowerCase() === categoryLabel.toLowerCase()

    return {
      title: categoryLabel,
      subtitle: hideRedundantSubtitle ? null : translatedDesc,
    }
  }

  const formatMoney = (gelAmount: number) => {
    if (currency === 'GEL' || !exchangeData?.rates) {
      return `${gelAmount} ₾`
    }
    return formatConvertedAmount(gelAmount, currency, exchangeData.rates)
  }

  // Two-way date sync between equipment rental dates and lesson date
  const clearErrorKey = (key: 'dates' | 'lesson') => {
    setErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const handleStartDateChange = (nextStart: string) => {
    clearErrorKey('dates')
    if (!nextStart) {
      setStartDate('')
      setEndDate('')
      return
    }
    const clampedStart = nextStart < initialTodayYmd ? initialTodayYmd : nextStart
    const prevStart = startDate
    setStartDate(clampedStart)
    if (!endDate || endDate < clampedStart) {
      setEndDate(clampedStart)
    } else if (inclusiveDaysYmd(clampedStart, endDate) > 14) {
      setEndDate(addDaysYmd(clampedStart, 13))
    }
    if (includeLesson && (!lessonForm.date || lessonForm.date === prevStart)) {
      setLessonForm((prev) => ({ ...prev, date: clampedStart, startTime: '' }))
    }
  }

  const handleEndDateChange = (nextEnd: string) => {
    clearErrorKey('dates')
    if (!nextEnd) {
      setEndDate('')
      return
    }
    let clampedEnd = nextEnd < initialTodayYmd ? initialTodayYmd : nextEnd
    if (startDate) {
      if (clampedEnd < startDate) {
        clampedEnd = startDate
      } else if (inclusiveDaysYmd(startDate, clampedEnd) > 14) {
        clampedEnd = addDaysYmd(startDate, 13)
      }
    }
    setEndDate(clampedEnd)
  }

  const handleLessonDateChange = (nextLessonDate: string) => {
    clearErrorKey('lesson')
    const clampedLessonDate =
      nextLessonDate && nextLessonDate < initialTodayYmd
        ? initialTodayYmd
        : nextLessonDate
    if (clampedLessonDate && blockedLessonDateSet.has(clampedLessonDate)) {
      setLessonForm((prev) => ({
        ...prev,
        date: '',
        startTime: '',
      }))
      setErrors((prev) => ({ ...prev, lesson: tFlow('lessonDateBlocked') }))
      return
    }
    const prevLessonDate = lessonForm.date
    setLessonForm((prev) => ({
      ...prev,
      date: clampedLessonDate,
      startTime: '',
    }))
    if (clampedLessonDate) {
      if (
        !startDate ||
        (cartItems.length === 0 &&
          startDate === prevLessonDate &&
          endDate === prevLessonDate)
      ) {
        setStartDate(clampedLessonDate)
        setEndDate(clampedLessonDate)
      } else if (!endDate || endDate < startDate) {
        setEndDate(startDate)
      }
    }
  }

  const openBundleLessonSection = () => {
    if (!lessonsEnabled || isSpecialMode || isRepairMode) return
    const hasSnowboard = cartItems.some((i) => SNOWBOARD_GEAR_TYPES.has(i.product.type))
    const hasSki = cartItems.some((i) => SKI_GEAR_TYPES.has(i.product.type))
    setLessonForm((prev) => ({
      ...prev,
      lessonType: hasSnowboard && !hasSki ? 'SNOWBOARD' : prev.lessonType,
      date: prev.date || (startDate && !blockedLessonDateSet.has(startDate) ? startDate : ''),
    }))
    setIncludeLesson(true)
    requestAnimationFrame(() => {
      document.getElementById('lesson-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    })
  }

  const selectLessonsTab = () => {
    if (!lessonsEnabled || isSpecialMode || isRepairMode) return
    const hasSnowboard = cartItems.some((i) => SNOWBOARD_GEAR_TYPES.has(i.product.type))
    const hasSki = cartItems.some((i) => SKI_GEAR_TYPES.has(i.product.type))
    setLessonForm((prev) => ({
      ...prev,
      lessonType: hasSnowboard && !hasSki ? 'SNOWBOARD' : prev.lessonType,
      date: prev.date || (startDate && !blockedLessonDateSet.has(startDate) ? startDate : ''),
    }))
    setIncludeLesson(true)
    setActiveTab('lessons')
  }

  const selectRepairTab = () => {
    setActiveTab('repair')
    if (!isRepairBlockedByOther && cartItems.length === 0 && repairProducts[0]) {
      setCart({ [repairProducts[0].id]: 1 })
      setGroupSize('1')
      setErrors({})
      setSubmitError(null)
    }
  }

  const toggleRepairProduct = (product: InitialProduct) => {
    if (isRepairBlockedByOther) return
    if (cart[product.id]) {
      setCart({})
      setErrors({})
      setSubmitError(null)
      return
    }
    setCart({ [product.id]: 1 })
    setIncludeLesson(false)
    setGroupSize('1')
    setVehicleStartTime('')
    setErrors({})
    setSubmitError(null)
  }

  const updateRepairQuantity = (product: InitialProduct, delta: number) => {
    if (isRepairBlockedByOther) return
    setCart((prev) => {
      const current = prev[product.id] || 1
      const next = Math.max(1, Math.min(10, current + delta))
      return { [product.id]: next }
    })
    setSubmitError(null)
  }

  const handleRepairDateChange = (nextDate: string) => {
    setErrors((prev) => {
      if (!prev.repairDate) return prev
      const next = { ...prev }
      delete next.repairDate
      return next
    })
    const clamped = nextDate && nextDate < initialTodayYmd ? initialTodayYmd : nextDate
    setRepairDate(clamped)
    if (clamped === initialTodayYmd && repairTime) {
      const currentHour = getCurrentTbilisiHour()
      const slotHour = parseInt(repairTime.split(':')[0], 10)
      if (slotHour <= currentHour) {
        setRepairTime('')
      }
    }
  }

  const toggleSpecialProduct = (product: InitialProduct) => {
    if (isRepairMode) return
    if (cart[product.id]) {
      setCart({})
      setErrors({})
      setSubmitError(null)
      return
    }
    setCart({ [product.id]: 1 })
    setIncludeLesson(false)
    setGroupSize('1')
    setVehicleStartTime('')
    setErrors({})
    setSubmitError(null)
  }

  const updateCartQuantity = (product: InitialProduct, delta: number) => {
    if (isSpecialMode || isRepairMode) return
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

  const isStandaloneLessonActive = cartItems.length === 0 && includeLesson

  const updateGroupSizeValue = (rawValue: string) => {
    setGroupSize(rawValue)
    if (isStandaloneLessonActive) {
      const parsed = parseInt(rawValue, 10)
      if (Number.isInteger(parsed)) {
        const clamped = Math.min(4, Math.max(1, parsed))
        setLessonForm((prev) => ({ ...prev, numberOfPeople: String(clamped) }))
      }
    }
  }

  const adjustGuestCount = (delta: number) => {
    const maxAllowed = isStandaloneLessonActive ? 4 : 10
    const current = parseInt(groupSize, 10)
    const base = Number.isInteger(current) && current >= 1 ? current : 1
    const next = Math.min(maxAllowed, Math.max(1, base + delta))
    updateGroupSizeValue(String(next))
  }

  const updateGuest = (index: number, field: keyof GuestContact, value: string) => {
    setGuests((prev) =>
      prev.map((guest, idx) => (idx === index ? { ...guest, [field]: value } : guest)),
    )
  }

  const updateItemUnitSpec = (
    productId: string,
    unitIndex: number,
    field: keyof ItemUnitSpec,
    value: string,
  ) => {
    setItemSpecs((prev) => {
      const currentUnits = prev[productId] ? [...prev[productId]] : []
      while (currentUnits.length <= unitIndex) {
        currentUnits.push({})
      }
      currentUnits[unitIndex] = {
        ...currentUnits[unitIndex],
        [field]: value,
      }
      return { ...prev, [productId]: currentUnits }
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrors({})
    setSubmitError(null)

    const newErrors: Record<string, string> = {}
    const hasEquipment = cartItems.length > 0

    if (!hasEquipment && !includeLesson) {
      newErrors.items = tFlow('errors.selectItemsOrLesson')
    }

    if (hasEquipment && !isRepairMode) {
      if (!startDate || !endDate || startDate < initialTodayYmd) {
        newErrors.dates = tFlow('errors.selectDates')
      } else if (endDate < startDate) {
        newErrors.dates = tFlow('errors.endBeforeStart')
      } else if (rentalDays > 14) {
        newErrors.dates = tFlow('errors.maxTwoWeeks')
      }
    }

    if (isRepairMode) {
      if (!repairDate || repairDate < initialTodayYmd) {
        newErrors.repairDate = tFlow('errors.selectRepairDate')
      }
      if (!repairTime) {
        newErrors.repairTime = tFlow('errors.selectRepairTime')
      } else if (repairDate === initialTodayYmd) {
        const slotHour = parseInt(repairTime.split(':')[0], 10)
        if (slotHour <= getCurrentTbilisiHour()) {
          newErrors.repairTime = tFlow('errors.selectRepairTime')
        }
      }
    }

    if (hasVehicleInCart && !vehicleStartTime) {
      newErrors.vehicleStartTime = tFlow('errors.selectVehicleTime')
    }

    if (lessonsEnabled && includeLesson) {
      if (lessonForm.date && blockedLessonDateSet.has(lessonForm.date)) {
        newErrors.lesson = tFlow('lessonDateBlocked')
      } else if (
        !lessonForm.date ||
        lessonForm.date < initialTodayYmd ||
        !lessonForm.startTime ||
        !lessonForm.duration ||
        (lessonSlots[lessonForm.startTime] && !lessonSlots[lessonForm.startTime].available)
      ) {
        newErrors.lesson = tFlow('errors.selectLessonDetails')
      }
    }

    // Validate required equipment sizes, child ages, and measurements per unit
    const sanitizedSpecsMap: Record<string, ItemUnitSpec[]> = {}
    for (const { product, quantity } of cartItems) {
      const req = getItemSpecRequirement(product.type)
      if (!needsAnySpec(req)) continue
      const units = itemSpecs[product.id] ?? []
      const cleanedUnits: ItemUnitSpec[] = []

      for (let idx = 0; idx < quantity; idx++) {
        const cleaned = sanitizeUnitSpec(units[idx], req)
        cleanedUnits.push(cleaned)

        if (req.childAge) {
          const age = Number(cleaned.age)
          if (!Number.isInteger(age) || age < 3 || age > 12) {
            newErrors[`specs.${product.id}.${idx}.age`] = tFlow('errors.childAgeRequired')
          }
        }
        if (req.footSize) {
          const foot = Number(cleaned.footSize)
          if (!Number.isFinite(foot) || foot < 20 || foot > 52) {
            newErrors[`specs.${product.id}.${idx}.footSize`] = tFlow('errors.footSizeRequired')
          }
        }
        if (req.height) {
          const height = Number(cleaned.height)
          if (!Number.isFinite(height) || height < 70 || height > 230) {
            newErrors[`specs.${product.id}.${idx}.height`] = tFlow('errors.heightRequired')
          }
        }
        if (req.weight) {
          const weight = Number(cleaned.weight)
          if (!Number.isFinite(weight) || weight < 10 || weight > 180) {
            newErrors[`specs.${product.id}.${idx}.weight`] = tFlow('errors.weightRequired')
          }
        }
        if (req.clothingSize) {
          if (
            !cleaned.clothingSize ||
            !CLOTHING_SIZES.includes(cleaned.clothingSize as (typeof CLOTHING_SIZES)[number])
          ) {
            newErrors[`specs.${product.id}.${idx}.clothingSize`] = tFlow('errors.clothingSizeRequired')
          }
        }
      }
      sanitizedSpecsMap[product.id] = cleanedUnits
    }

    const maxGuestCap = !hasEquipment && includeLesson ? 4 : 10
    const effectiveGuestCount =
      isSpecialMode || isRepairMode
        ? 1
        : Math.min(maxGuestCap, Math.max(1, parseInt(groupSize, 10) || 1))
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
      if (
        isSpecialMode &&
        (Object.keys(newErrors).some((k) => k.startsWith('specs.')) ||
          (lessonFirst && newErrors.dates))
      ) {
        setActiveTab('special')
      }
      if (isRepairMode && (newErrors.repairDate || newErrors.repairTime)) {
        setActiveTab('repair')
      }
      scrollToFirstError()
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
      if (!hasEquipment && lessonsEnabled && includeLesson && lessonForm.date) {
        const lessonPeopleCount = Math.min(
          4,
          Math.max(1, parseInt(lessonForm.numberOfPeople, 10) || 1),
        )
        const lessonParticipants = Array.from(
          { length: lessonPeopleCount },
          (_, idx) => sanitizedGuests[idx] ?? primaryGuest,
        )

        const response = await fetch('/api/lessons', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            numberOfPeople: lessonForm.numberOfPeople,
            duration: lessonForm.duration,
            level: lessonForm.level,
            lessonType: lessonForm.lessonType,
            date: lessonForm.date,
            startTime: lessonForm.startTime,
            language: lessonForm.language,
            firstName: primaryGuest.firstName,
            lastName: primaryGuest.lastName,
            email: primaryGuest.email,
            phoneNumber: primaryGuest.phoneNumber,
            personalId: primaryGuest.personalId,
            participants: lessonParticipants,
            website,
            locale,
          }),
        })

        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(data.message || tFlow('errors.submitFailed'))
        }

        const serverLessonPrice =
          typeof data.lesson?.totalPrice === 'number' ? data.lesson.totalPrice : lessonTotalGel

        setConfirmed({
          bookingNumber: data.bookingNumber,
          lessonBookingNumber: null,
          items: [],
          startDate: lessonForm.date,
          endDate: lessonForm.date,
          days: 1,
          numberOfPeople: String(lessonPeopleCount),
          guests: lessonParticipants,
          bookingTotal: 0,
          lessonTotal: serverLessonPrice,
          grandTotal: serverLessonPrice,
          lessonDetails: {
            lessonType: lessonForm.lessonType,
            date: lessonForm.date,
            startTime: lessonForm.startTime,
            duration: Number(lessonForm.duration),
            numberOfPeople: Number(lessonForm.numberOfPeople),
          },
        })
        return
      }

      const payload: Record<string, unknown> = {
        items: cartItems.map((item) => {
          const hasPriceOptions = Boolean(getProductPriceOptions(item.product))
          return {
            productId: item.product.id,
            quantity: item.quantity,
            ...(hasPriceOptions ? { unitPrice: getEffectiveProductPrice(item.product) } : {}),
            ...(sanitizedSpecsMap[item.product.id]
              ? { details: sanitizedSpecsMap[item.product.id] }
              : {}),
          }
        }),
        startDate: isRepairMode ? repairDate : startDate,
        endDate: isRepairMode ? repairDate : endDate,
        startTime: isRepairMode ? repairTime : hasVehicleInCart ? vehicleStartTime : '',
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

      if (lessonsEnabled && includeLesson && lessonForm.date && !isRepairMode) {
        payload.lesson = {
          lessonType: lessonForm.lessonType,
          level: lessonForm.level,
          language: lessonForm.language,
          date: lessonForm.date,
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
        items: cartItems.map((item) => ({
          ...item,
          unitPrice: getEffectiveProductPrice(item.product),
          details: sanitizedSpecsMap[item.product.id],
        })),
        startDate: isRepairMode ? repairDate : startDate,
        endDate: isRepairMode ? repairDate : endDate,
        days: isRepairMode ? 1 : rentalDays,
        startTime: isRepairMode ? repairTime : hasVehicleInCart ? vehicleStartTime : undefined,
        numberOfPeople: String(effectiveGuestCount),
        guests: sanitizedGuests,
        bookingTotal: typeof data.totalPrice === 'number' ? data.totalPrice : equipmentTotalGel,
        lessonTotal: typeof data.lessonTotalPrice === 'number' ? data.lessonTotalPrice : lessonTotalGel,
        grandTotal: typeof data.grandTotal === 'number' ? data.grandTotal : grandTotalGel,
        lessonDetails:
          includeLesson && lessonForm.date && !isRepairMode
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
  const maxEndDate = startDate ? addDaysYmd(startDate, 13) : undefined
  const isStandaloneLessonTabView =
    !lessonFirst && activeTab === 'lessons' && cartItems.length === 0 && includeLesson
  const isRepairView =
    isRepairMode || (activeTab === 'repair' && cartItems.length === 0 && !includeLesson)

  const rentalDatesInputs = isStandaloneLessonTabView ? (
    <div className="max-w-sm">
      <label
        htmlFor="booking-top-lesson-date"
        className="mb-1.5 block text-sm font-medium text-slate-700"
      >
        {tFlow('lessonDate')} *
      </label>
      <MobileDateInput
        id="booking-top-lesson-date"
        min={initialTodayYmd}
        disabledDates={blockedLessonDates}
        value={lessonForm.date}
        onChange={handleLessonDateChange}
        placeholder={tLessons('selectDate')}
        hasError={Boolean(errors.lesson && !lessonForm.date)}
        locale={locale}
        todayYmd={initialTodayYmd}
      />
    </div>
  ) : (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div>
        <label
          htmlFor="booking-start-date"
          className="mb-1.5 block text-sm font-medium text-slate-700"
        >
          {t('startDate')} *
        </label>
        <MobileDateInput
          id="booking-start-date"
          min={initialTodayYmd}
          value={startDate}
          onChange={handleStartDateChange}
          placeholder={t('selectStartDate')}
          hasError={Boolean(errors.dates)}
          locale={locale}
          todayYmd={initialTodayYmd}
          initialMonthYmd={startDate || endDate || initialTodayYmd}
          rangeStart={startDate}
          rangeEnd={endDate}
        />
      </div>

      <div>
        <label
          htmlFor="booking-end-date"
          className="mb-1.5 block text-sm font-medium text-slate-700"
        >
          {t('endDate')} *
        </label>
        <MobileDateInput
          id="booking-end-date"
          min={startDate || initialTodayYmd}
          max={maxEndDate}
          value={endDate}
          onChange={handleEndDateChange}
          placeholder={t('selectEndDate')}
          hasError={Boolean(errors.dates)}
          locale={locale}
          todayYmd={initialTodayYmd}
          initialMonthYmd={endDate || startDate || initialTodayYmd}
          rangeStart={startDate}
          rangeEnd={endDate}
          align="right"
        />
      </div>
    </div>
  )

  const rentalDatesSectionNode = (
    <section
      data-has-error={
        errors.dates || (isStandaloneLessonTabView && errors.lesson && !lessonForm.date)
          ? 'true'
          : undefined
      }
      className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">
          {isStandaloneLessonTabView
            ? `1. ${tFlow('lessonDate')}`
            : tFlow('stepDates')}
        </h2>
        {!isStandaloneLessonTabView && rentalDays > 0 && (
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-[#08964c] tabular-nums">
            {rentalDays} {rentalDays === 1 ? tFlow('daySingular') : tFlow('dayPlural')}
          </span>
        )}
      </div>
      <div className="mt-4">{rentalDatesInputs}</div>
      {errors.dates && (
        <p className="mt-2 text-xs font-medium text-red-600">{errors.dates}</p>
      )}
      {isStandaloneLessonTabView && errors.lesson && !lessonForm.date && (
        <p className="mt-2 text-xs font-medium text-red-600">{errors.lesson}</p>
      )}
    </section>
  )

  const lessonFormBodyNode = (
    <div className="mt-5 space-y-4 border-t border-slate-200/80 pt-5">
      <div className="grid grid-cols-2 gap-3">
        {(['SKI', 'SNOWBOARD'] as const).map((kind) => {
          const selected = lessonForm.lessonType === kind
          return (
            <button
              key={kind}
              type="button"
              onClick={() => setLessonForm({ ...lessonForm, lessonType: kind })}
              className={`min-h-[44px] cursor-pointer touch-manipulation rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${
                selected
                  ? 'border-[#08964c] bg-[#08964c] text-white'
                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              {kind === 'SKI' ? tLessons('ski') : tLessons('snowboard')}
            </button>
          )
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!isStandaloneLessonTabView && (
          <div>
            <label
              htmlFor="booking-lesson-date"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              {tFlow('lessonDate')} *
            </label>
            <MobileDateInput
              id="booking-lesson-date"
              min={initialTodayYmd}
              disabledDates={blockedLessonDates}
              value={lessonForm.date}
              onChange={handleLessonDateChange}
              placeholder={tLessons('selectDate')}
              hasError={Boolean(errors.lesson && !lessonForm.date)}
              locale={locale}
              todayYmd={initialTodayYmd}
              initialMonthYmd={lessonForm.date || startDate || initialTodayYmd}
            />
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            {tLessons('level')}
          </label>
          <select
            value={lessonForm.level}
            onChange={(e) =>
              setLessonForm({ ...lessonForm, level: e.target.value })
            }
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm"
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
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm"
          >
            <option value="ENGLISH">{tLessons('english')}</option>
            <option value="RUSSIAN">{tLessons('russian')}</option>
            <option value="GEORGIAN">{tLessons('georgian')}</option>
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            {tLessons('duration')}
          </label>
          <select
            value={lessonForm.duration}
            onChange={(e) =>
              setLessonForm({ ...lessonForm, duration: e.target.value, startTime: '' })
            }
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm"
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
            onChange={(e) => {
              const nextPeople = e.target.value
              setLessonForm({ ...lessonForm, numberOfPeople: nextPeople })
              if (cartItems.length === 0) {
                setGroupSize(nextPeople)
              }
            }}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm"
          >
            <option value="1">1 {tLessons('person')}</option>
            <option value="2">2 {tLessons('people')}</option>
            <option value="3">3 {tLessons('people')}</option>
            <option value="4">4 {tLessons('people')}</option>
          </select>
        </div>

        <div className="flex items-end">
          <div className="min-h-[44px] w-full rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-sm font-semibold text-[#08964c] tabular-nums">
            {tLessons('totalPrice')}: {formatMoney(lessonTotalGel)}
          </div>
        </div>
      </div>

      <div>
        {lessonForm.date && blockedLessonDateSet.has(lessonForm.date) && (
          <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {tFlow('lessonDateBlocked')}
          </div>
        )}
        <label className="mb-2 block text-xs font-medium text-slate-700">
          {tLessons('startTime')} *
        </label>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {TIME_SLOTS.map((slot) => {
            const info = lessonSlots[slot]
            const disabled = info ? !info.available : false
            const selected = lessonForm.startTime === slot
            return (
              <button
                key={slot}
                type="button"
                disabled={disabled}
                onClick={() => setLessonForm({ ...lessonForm, startTime: slot })}
                className={`min-h-[44px] cursor-pointer touch-manipulation rounded-xl border px-3 py-2 text-center text-sm font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 ${
                  selected
                    ? 'border-[#08964c] bg-[#08964c] text-white'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-[#08964c]/60'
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
        {errors.lesson && (
          <p className="mt-1.5 text-xs font-medium text-red-600">
            {errors.lesson}
          </p>
        )}
      </div>
    </div>
  )

  const equipmentSectionNode = (
    <section
      data-has-error={
        errors.items ||
        (activeTab === 'lessons' && errors.lesson) ||
        (lessonFirst && !isSpecialMode && errors.dates)
          ? 'true'
          : undefined
      }
      className={`rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs sm:p-6 ${
        (isSpecialMode && activeTab !== 'special') || (isRepairMode && activeTab !== 'repair')
          ? 'opacity-75'
          : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">
          {lessonFirst ? tFlow('addEquipmentOptionalTitle') : tFlow('stepEquipment')}
        </h2>
        {cartItems.length > 0 && (
          <button
            type="button"
            onClick={() => setCart({})}
            className="cursor-pointer touch-manipulation text-xs font-semibold text-slate-500 hover:text-red-600"
          >
            {tFlow('clearCart')}
          </button>
        )}
      </div>

      {isSpecialMode && activeTab !== 'special' && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <span>{tFlow('specialBlockedNote')}</span>
          <button
            type="button"
            onClick={() => setCart({})}
            className="shrink-0 cursor-pointer touch-manipulation rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
          >
            {tFlow('clearCart')}
          </button>
        </div>
      )}

      {isRepairMode && activeTab !== 'repair' && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <span>{tFlow('repairBlockedNote')}</span>
          <button
            type="button"
            onClick={() => setCart({})}
            className="shrink-0 cursor-pointer touch-manipulation rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
          >
            {tFlow('clearCart')}
          </button>
        </div>
      )}

      {/* Category Tabs (Skis & Snowboards | Clothing & Accessories | Lessons | Special | Repair | Vehicles) */}
      <div className="mt-4 flex flex-wrap gap-2">
        {(
          [
            { id: 'ski', label: tFlow('tabSki') },
            { id: 'accessories', label: tFlow('tabAccessories') },
            ...(!lessonFirst && lessonsEnabled
              ? [{ id: 'lessons' as const, label: tFlow('tabLessons') }]
              : []),
            { id: 'special', label: tFlow('tabSpecial') },
            { id: 'repair', label: tFlow('tabRepair') },
            { id: 'vehicles', label: tFlow('tabVehicles') },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.id
          const badgeCount = tabSelectedCounts[tab.id]
          const isLessonsTab = tab.id === 'lessons'
          const isRepairTabBtn = tab.id === 'repair'
          return (
            <button
              key={tab.id}
              type="button"
              disabled={isLessonsTab && (isSpecialMode || isRepairMode)}
              onClick={() => {
                if (isLessonsTab) {
                  selectLessonsTab()
                } else if (isRepairTabBtn) {
                  selectRepairTab()
                } else {
                  setActiveTab(tab.id)
                }
              }}
              className={`inline-flex min-h-[40px] cursor-pointer touch-manipulation items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm ${
                isActive
                  ? 'border-slate-900 bg-[#08964c] text-white'
                  : badgeCount > 0 && isLessonsTab
                    ? 'border-[#08964c] bg-emerald-50 text-[#08964c]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{tab.label}</span>
              {badgeCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                    isActive
                      ? 'bg-white text-[#08964c]'
                      : isLessonsTab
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

      {/* Tab Content: Lessons Tab OR Special Tab OR Regular Equipment Grid */}
      {activeTab === 'lessons' ? (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {tFlow('lessonToggleTitle')}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {tFlow('lessonToggleSubtitle')}
              </p>
            </div>
            <button
              type="button"
              disabled={isSpecialMode}
              onClick={() => setIncludeLesson((prev) => !prev)}
              className={`min-h-[40px] shrink-0 cursor-pointer touch-manipulation rounded-xl px-4 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm ${
                includeLesson
                  ? 'border border-red-200 bg-white text-red-600 hover:bg-red-50'
                  : 'bg-[#08964c] text-white hover:bg-[#067a3e]'
              }`}
            >
              {includeLesson ? tFlow('removeLessonBtn') : `+ ${tFlow('addLessonBtn')}`}
            </button>
          </div>
          {includeLesson && lessonFormBodyNode}
        </div>
      ) : loading ? (
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-32 animate-pulse rounded-xl border border-slate-100 bg-slate-50 p-4"
            />
          ))}
        </div>
      ) : activeTab === 'special' ? (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">{tFlow('specialSubtitle')}</p>
            {selectedSpecialItem && (
              <button
                type="button"
                onClick={() => toggleSpecialProduct(selectedSpecialItem.product)}
                className="min-h-[36px] shrink-0 cursor-pointer touch-manipulation rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50"
              >
                {tFlow('selectedSpecialBtn')}
              </button>
            )}
          </div>

          {specialProducts.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">{tFlow('noProductsInCategory')}</p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {specialProducts.map((product) => {
                const isSelected = selectedSpecialItem?.product.id === product.id
                const blockedByOther = Boolean(selectedSpecialItem && !isSelected)
                const stockInfo = availability[product.id]
                const remaining =
                  stockInfo?.remaining !== undefined
                    ? stockInfo.remaining
                    : product.stock ?? null
                const isSoldOut = remaining !== null && remaining <= 0
                const req = getItemSpecRequirement(product.type)
                const requiredTags = [
                  req.footSize ? tFlow('footSizeLabel') : '',
                  req.height ? tFlow('heightLabel') : '',
                  req.weight ? tFlow('weightLabel') : '',
                ].filter(Boolean)

                return (
                  <div
                    key={product.id}
                    className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                      isSelected
                        ? 'border-[#08964c] bg-emerald-50/40 ring-1 ring-[#08964c]/30'
                        : blockedByOther
                          ? 'border-slate-200 bg-slate-50 opacity-50'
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
                            / {tFlow('perFullDay')}
                          </span>
                        </span>
                      </div>

                      {requiredTags.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {requiredTags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                            >
                              {tag}
                            </span>
                          ))}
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
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2">
                      {blockedByOther && (
                        <span className="text-[11px] text-slate-500">
                          {tFlow('specialOtherBlocked')}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={blockedByOther || (isSoldOut && !isSelected)}
                        onClick={() => toggleSpecialProduct(product)}
                        className={`ml-auto min-h-[40px] cursor-pointer touch-manipulation rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 ${
                          isSelected
                            ? 'border border-red-200 bg-white text-red-600 hover:bg-red-50'
                            : 'bg-emerald-50 text-[#08964c] hover:bg-[#08964c] hover:text-white'
                        }`}
                      >
                        {isSoldOut && !isSelected
                          ? tFlow('soldOut')
                          : isSelected
                            ? tFlow('selectedSpecialBtn')
                            : tFlow('selectSpecialBtn')}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Selected Special Item Dates & Exact Measurements */}
          {selectedSpecialItem && (() => {
            const product = selectedSpecialItem.product
            const req = getItemSpecRequirement(product.type)
            const unit = itemSpecs[product.id]?.[0] ?? {}
            const footErr = errors[`specs.${product.id}.0.footSize`]
            const heightErr = errors[`specs.${product.id}.0.height`]
            const weightErr = errors[`specs.${product.id}.0.weight`]

            return (
              <div className="mt-5 rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                    {tEquipment(product.type) || product.type.replace(/_/g, ' ')} — {tFlow('specsSectionTitle')}
                  </h3>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-[#067a3e]">
                    {tFlow('singleGuestLocked')}
                  </span>
                </div>

                {lessonFirst && (
                  <div className="mt-4" data-has-error={errors.dates ? 'true' : undefined}>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{t('dates')}</span>
                      {rentalDays > 0 && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-[#08964c] tabular-nums">
                          {rentalDays}{' '}
                          {rentalDays === 1 ? tFlow('daySingular') : tFlow('dayPlural')}
                        </span>
                      )}
                    </div>
                    {rentalDatesInputs}
                    {errors.dates && (
                      <p className="mt-1.5 text-xs font-medium text-red-600">{errors.dates}</p>
                    )}
                  </div>
                )}

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {req.footSize && (
                    <div data-has-error={footErr ? 'true' : undefined}>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        {tFlow('footSizeLabel')} *
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={20}
                        max={52}
                        step={0.5}
                        placeholder="e.g. 42"
                        value={unit.footSize || ''}
                        onChange={(e) =>
                          updateItemUnitSpec(product.id, 0, 'footSize', e.target.value)
                        }
                        className={`min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                          footErr ? 'border-red-500' : 'border-slate-200'
                        }`}
                      />
                      {footErr && <p className="mt-1 text-xs text-red-600">{footErr}</p>}
                    </div>
                  )}

                  {req.height && (
                    <div data-has-error={heightErr ? 'true' : undefined}>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        {tFlow('heightLabel')} *
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min={70}
                        max={230}
                        placeholder="e.g. 175"
                        value={unit.height || ''}
                        onChange={(e) =>
                          updateItemUnitSpec(product.id, 0, 'height', e.target.value)
                        }
                        className={`min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                          heightErr ? 'border-red-500' : 'border-slate-200'
                        }`}
                      />
                      {heightErr && <p className="mt-1 text-xs text-red-600">{heightErr}</p>}
                    </div>
                  )}

                  {req.weight && (
                    <div data-has-error={weightErr ? 'true' : undefined}>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        {tFlow('weightLabel')} *
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min={10}
                        max={180}
                        placeholder="e.g. 72"
                        value={unit.weight || ''}
                        onChange={(e) =>
                          updateItemUnitSpec(product.id, 0, 'weight', e.target.value)
                        }
                        className={`min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                          weightErr ? 'border-red-500' : 'border-slate-200'
                        }`}
                      />
                      {weightErr && <p className="mt-1 text-xs text-red-600">{weightErr}</p>}
                    </div>
                  )}
                </div>
              </div>
            )
          })()}
        </div>
      ) : activeTab === 'repair' ? (
        <div className="mt-5">
          <p className="text-xs text-slate-500">{tFlow('repairSubtitle')}</p>

          {isRepairBlockedByOther && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <span>{tFlow('repairBlockedNote')}</span>
              <button
                type="button"
                onClick={() => {
                  setCart({})
                  setIncludeLesson(false)
                  setErrors({})
                  setSubmitError(null)
                }}
                className="shrink-0 cursor-pointer touch-manipulation rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
              >
                {tFlow('clearCart')}
              </button>
            </div>
          )}

          {repairProducts.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">{tFlow('noProductsInCategory')}</p>
          ) : (
            <div className="mt-4 space-y-4">
              {repairProducts.map((product) => {
                const isSelected = selectedRepairItem?.product.id === product.id
                const qty = isSelected ? selectedRepairItem.quantity : 0
                return (
                  <div
                    key={product.id}
                    className={`rounded-xl border p-4 transition-colors sm:p-5 ${
                      isSelected
                        ? 'border-[#08964c] bg-emerald-50/40 ring-1 ring-[#08964c]/30'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                          {tEquipment('REPAIR_SERVICE')}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">{tFlow('repairSubtitle')}</p>
                      </div>
                      <span className="shrink-0 text-base font-extrabold text-slate-900 tabular-nums">
                        {formatMoney(product.price)}
                        <span className="text-[11px] font-normal text-slate-400">
                          {' '}
                          / {tFlow('repairPerUnit')}
                        </span>
                      </span>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      {isSelected ? (
                        <div className="flex items-center gap-3">
                          <span className="text-xs font-medium text-slate-700">
                            {tFlow('repairQuantityLabel')}
                          </span>
                          <div className="inline-flex items-center gap-2 rounded-lg border border-[#08964c]/30 bg-white px-2 py-1">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              disabled={qty <= 1}
                              onClick={() => updateRepairQuantity(product, -1)}
                              className="flex h-8 w-8 cursor-pointer touch-manipulation items-center justify-center rounded bg-slate-100 text-sm font-bold text-slate-700 hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              −
                            </button>
                            <span className="min-w-[1.5rem] text-center text-sm font-bold text-slate-900 tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              disabled={qty >= 10}
                              onClick={() => updateRepairQuantity(product, 1)}
                              className="flex h-8 w-8 cursor-pointer touch-manipulation items-center justify-center rounded bg-[#08964c] text-sm font-bold text-white hover:bg-[#067a3e] disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ) : (
                        <span />
                      )}

                      <button
                        type="button"
                        disabled={isRepairBlockedByOther}
                        onClick={() => toggleRepairProduct(product)}
                        className={`min-h-[40px] cursor-pointer touch-manipulation rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 ${
                          isSelected
                            ? 'border border-red-200 bg-white text-red-600 hover:bg-red-50'
                            : 'bg-[#08964c] text-white hover:bg-[#067a3e]'
                        }`}
                      >
                        {isSelected ? tFlow('selectedSpecialBtn') : tFlow('selectSpecialBtn')}
                      </button>
                    </div>
                  </div>
                )
              })}

              {/* Repair Date & Clock Picker */}
              {isRepairMode && (
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-4 sm:p-5">
                  <div className="grid grid-cols-1 gap-4">
                    <div
                      className="max-w-sm"
                      data-has-error={errors.repairDate ? 'true' : undefined}
                    >
                      <label
                        htmlFor="booking-repair-date"
                        className="mb-1.5 block text-xs font-medium text-slate-700"
                      >
                        {tFlow('repairDateLabel')} *
                      </label>
                      <MobileDateInput
                        id="booking-repair-date"
                        min={initialTodayYmd}
                        value={repairDate}
                        onChange={handleRepairDateChange}
                        placeholder={tLessons('selectDate')}
                        hasError={Boolean(errors.repairDate)}
                        locale={locale}
                        todayYmd={initialTodayYmd}
                      />
                      {errors.repairDate && (
                        <p className="mt-1.5 text-xs font-medium text-red-600">
                          {errors.repairDate}
                        </p>
                      )}
                    </div>

                    <div data-has-error={errors.repairTime ? 'true' : undefined}>
                      <label className="mb-2 block text-xs font-medium text-slate-700">
                        {tFlow('repairTimeLabel')} *
                      </label>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                        {REPAIR_TIME_SLOTS.map((slot) => {
                          const slotHour = parseInt(slot.split(':')[0], 10)
                          const isPastSlot =
                            repairDate === initialTodayYmd && slotHour <= getCurrentTbilisiHour()
                          const selected = repairTime === slot
                          return (
                            <button
                              key={slot}
                              type="button"
                              disabled={isPastSlot}
                              onClick={() => {
                                setRepairTime(slot)
                                setErrors((prev) => {
                                  if (!prev.repairTime) return prev
                                  const next = { ...prev }
                                  delete next.repairTime
                                  return next
                                })
                              }}
                              className={`min-h-[44px] cursor-pointer touch-manipulation rounded-xl border px-3 py-2 text-center text-sm font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 ${
                                selected
                                  ? 'border-[#08964c] bg-[#08964c] text-white'
                                  : 'border-slate-200 bg-white text-slate-800 hover:border-[#08964c]/60'
                              }`}
                            >
                              {slot}
                            </button>
                          )
                        })}
                      </div>
                      {errors.repairTime && (
                        <p className="mt-1.5 text-xs font-medium text-red-600">
                          {errors.repairTime}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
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
            const isChildGear =
              product.type === 'CHILD_SKI_SET' || product.type === 'CHILD_SNOWBOARD_SET'
            const isClothingItem =
              product.type === 'ADULT_CLOTH' ||
              product.type === 'CHILD_CLOTH' ||
              product.type === 'CLOTHES'
            const priceOptions = getProductPriceOptions(product)
            const effectivePrice = getEffectiveProductPrice(product)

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
                      {getProductDisplay(product).title}
                    </h3>
                    <span className="shrink-0 text-sm font-extrabold text-slate-900 tabular-nums">
                      {formatMoney(effectivePrice)}
                      <span className="text-[11px] font-normal text-slate-400">
                        {' '}
                        / {tPrices('perDay')}
                      </span>
                    </span>
                  </div>

                  {getProductDisplay(product).subtitle && (
                    <p className="mt-1 text-xs text-slate-500">
                      {getProductDisplay(product).subtitle}
                    </p>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {isChildGear && (
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#08964c]">
                        {tFlow('childAgeBadge')}
                      </span>
                    )}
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
                    {priceOptions && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
                        {priceOptions[0]}–{priceOptions[priceOptions.length - 1]} ₾
                      </span>
                    )}
                    {!isClothingItem && product.size && (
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

                  {priceOptions && (
                    <div className="mt-3">
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">
                        {tFlow('selectPriceTier')}
                      </label>
                      <select
                        value={effectivePrice}
                        onChange={(e) =>
                          setSelectedPrices((prev) => ({
                            ...prev,
                            [product.id]: Number(e.target.value),
                          }))
                        }
                        className="min-h-[40px] w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 tabular-nums focus:border-[#08964c] focus:outline-none"
                      >
                        {priceOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {currency !== 'GEL'
                              ? `${formatMoney(opt)} (${opt} ₾) / ${tPrices('perDay')}`
                              : `${opt} ₾ / ${tPrices('perDay')}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-end">
                  {qty === 0 ? (
                    <button
                      type="button"
                      disabled={isSoldOut || isSpecialMode || isRepairMode}
                      onClick={() => updateCartQuantity(product, 1)}
                      className="min-h-[40px] cursor-pointer touch-manipulation rounded-lg bg-emerald-50 px-4 py-2 text-xs font-semibold text-[#08964c] transition-colors hover:bg-[#08964c] hover:text-white disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      {isSoldOut ? tFlow('soldOut') : `+ ${tFlow('add')}`}
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-2 rounded-lg border border-[#08964c]/30 bg-white px-2 py-1">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => updateCartQuantity(product, -1)}
                        className="flex h-8 w-8 cursor-pointer touch-manipulation items-center justify-center rounded bg-slate-100 text-sm font-bold text-slate-700 hover:bg-slate-200"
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
                        className="flex h-8 w-8 cursor-pointer touch-manipulation items-center justify-center rounded bg-[#08964c] text-sm font-bold text-white hover:bg-[#067a3e] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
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

      {/* Inline Rental Dates in lessonFirst mode whenever non-special gear is added */}
      {lessonFirst && cartItems.length > 0 && !isSpecialMode && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <h3 className="mb-3 text-sm font-bold text-slate-900">{t('dates')}</h3>
          {rentalDatesInputs}
          {errors.dates && (
            <p className="mt-2 text-xs font-medium text-red-600">{errors.dates}</p>
          )}
        </div>
      )}

      {/* Rider Measurements, Child Ages (3–12), & Clothing Sizes (XS–XXXXL) */}
      {itemsNeedingSpecs.length > 0 && (
        <div className="mt-6 rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-4 sm:p-5">
          <h3 className="text-sm font-bold text-slate-900 sm:text-base">
            {tFlow('specsSectionTitle')}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {tFlow('specsSectionSubtitle')}
          </p>

          <div className="mt-4 space-y-4">
            {itemsNeedingSpecs.map(({ product, quantity }) => {
              const req = getItemSpecRequirement(product.type)
              const units = itemSpecs[product.id] ?? Array.from({ length: quantity }, () => ({}))
              return (
                <div
                  key={product.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4"
                >
                  <div className="text-sm font-bold text-slate-900">
                    {getProductDisplay(product).title}
                  </div>

                  <div className="mt-3 space-y-3">
                    {Array.from({ length: quantity }).map((_, unitIdx) => {
                      const unit = units[unitIdx] ?? {}
                      const ageErr = errors[`specs.${product.id}.${unitIdx}.age`]
                      const footErr = errors[`specs.${product.id}.${unitIdx}.footSize`]
                      const heightErr = errors[`specs.${product.id}.${unitIdx}.height`]
                      const weightErr = errors[`specs.${product.id}.${unitIdx}.weight`]
                      const clothErr = errors[`specs.${product.id}.${unitIdx}.clothingSize`]
                      return (
                        <div
                          key={unitIdx}
                          className={
                            quantity > 1
                              ? 'rounded-lg border border-slate-100 bg-slate-50/70 p-3'
                              : ''
                          }
                        >
                          {quantity > 1 && (
                            <div className="mb-2 text-xs font-semibold text-slate-600">
                              {tFlow('unitNumber', { number: unitIdx + 1 })}
                            </div>
                          )}

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {req.childAge && (
                              <div data-has-error={ageErr ? 'true' : undefined}>
                                <label className="mb-1 block text-xs font-medium text-slate-700">
                                  {tFlow('childAgeLabel')} *
                                </label>
                                <select
                                  value={unit.age || ''}
                                  onChange={(e) =>
                                    updateItemUnitSpec(product.id, unitIdx, 'age', e.target.value)
                                  }
                                  className={`min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                                    ageErr ? 'border-red-500' : 'border-slate-200'
                                  }`}
                                >
                                  <option value="">{tFlow('selectOption')}</option>
                                  {CHILD_AGES.map((age) => (
                                    <option key={age} value={String(age)}>
                                      {tFlow('yearsOld', { age })}
                                    </option>
                                  ))}
                                </select>
                                {ageErr && (
                                  <p className="mt-1 text-xs text-red-600">{ageErr}</p>
                                )}
                              </div>
                            )}

                            {req.footSize && (
                              <div data-has-error={footErr ? 'true' : undefined}>
                                <label className="mb-1 block text-xs font-medium text-slate-700">
                                  {tFlow('footSizeLabel')} *
                                </label>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={20}
                                  max={52}
                                  step={0.5}
                                  placeholder="e.g. 42"
                                  value={unit.footSize || ''}
                                  onChange={(e) =>
                                    updateItemUnitSpec(product.id, unitIdx, 'footSize', e.target.value)
                                  }
                                  className={`min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                                    footErr ? 'border-red-500' : 'border-slate-200'
                                  }`}
                                />
                                {footErr && (
                                  <p className="mt-1 text-xs text-red-600">{footErr}</p>
                                )}
                              </div>
                            )}

                            {req.height && (
                              <div data-has-error={heightErr ? 'true' : undefined}>
                                <label className="mb-1 block text-xs font-medium text-slate-700">
                                  {tFlow('heightLabel')} *
                                </label>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="any"
                                  min={70}
                                  max={230}
                                  placeholder="e.g. 175"
                                  value={unit.height || ''}
                                  onChange={(e) =>
                                    updateItemUnitSpec(product.id, unitIdx, 'height', e.target.value)
                                  }
                                  className={`min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                                    heightErr ? 'border-red-500' : 'border-slate-200'
                                  }`}
                                />
                                {heightErr && (
                                  <p className="mt-1 text-xs text-red-600">{heightErr}</p>
                                )}
                              </div>
                            )}

                            {req.weight && (
                              <div data-has-error={weightErr ? 'true' : undefined}>
                                <label className="mb-1 block text-xs font-medium text-slate-700">
                                  {tFlow('weightLabel')} *
                                </label>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="any"
                                  min={10}
                                  max={180}
                                  placeholder="e.g. 72"
                                  value={unit.weight || ''}
                                  onChange={(e) =>
                                    updateItemUnitSpec(product.id, unitIdx, 'weight', e.target.value)
                                  }
                                  className={`min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                                    weightErr ? 'border-red-500' : 'border-slate-200'
                                  }`}
                                />
                                {weightErr && (
                                  <p className="mt-1 text-xs text-red-600">{weightErr}</p>
                                )}
                              </div>
                            )}

                            {req.clothingSize && (
                              <div
                                data-has-error={clothErr ? 'true' : undefined}
                                className="sm:col-span-3"
                              >
                                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                                  {tFlow('clothingSizeLabel')} *
                                </label>
                                <div className="flex flex-wrap gap-1.5">
                                  {CLOTHING_SIZES.map((sz) => {
                                    const active = unit.clothingSize === sz
                                    return (
                                      <button
                                        key={sz}
                                        type="button"
                                        onClick={() =>
                                          updateItemUnitSpec(product.id, unitIdx, 'clothingSize', sz)
                                        }
                                        className={`min-h-[40px] cursor-pointer touch-manipulation rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                                          active
                                            ? 'border-[#08964c] bg-[#08964c] text-white'
                                            : 'border-slate-200 bg-white text-slate-700 hover:border-[#08964c]/60'
                                        }`}
                                      >
                                        {sz}
                                      </button>
                                    )
                                  })}
                                </div>
                                {clothErr && (
                                  <p className="mt-1 text-xs text-red-600">{clothErr}</p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Vehicle Pickup Slot & Passengers (only when cart contains a vehicle) */}
      {hasVehicleInCart && (
        <div
          data-has-error={errors.vehicleStartTime ? 'true' : undefined}
          className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
        >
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
                className={`min-h-[44px] w-full rounded-xl border bg-white px-3 py-2 text-base text-slate-900 sm:text-sm ${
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
                inputMode="numeric"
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
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  )

  const lessonDisabledNoticeNode = (
    <section
      id="lesson-section"
      className="scroll-mt-20 rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-2xs sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-amber-950 sm:text-lg">
            {tFlow('lessonsDisabledTitle')}
          </h2>
          <p className="mt-1 text-xs text-amber-900 sm:text-sm">
            {tFlow('lessonsDisabledDesc')}
          </p>
        </div>
        <a
          href="https://wa.me/995577614151"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-[#08964c] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#067a3e] sm:text-sm"
        >
          {tFlow('whatsappButton')}
        </a>
      </div>
    </section>
  )

  const lessonSectionNode = (
    <section
      id="lesson-section"
      data-has-error={errors.lesson ? 'true' : undefined}
      className={`scroll-mt-20 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs sm:p-6 ${
        isSpecialMode ? 'opacity-70' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
         
          <p className="mt-0.5 text-xs text-slate-500">
            {tFlow('lessonToggleSubtitle')}
          </p>
        </div>
        <button
          type="button"
          disabled={isSpecialMode}
          onClick={() => {
            if (includeLesson) {
              setIncludeLesson(false)
            } else {
              openBundleLessonSection()
            }
          }}
          className={`min-h-[40px] shrink-0 cursor-pointer touch-manipulation rounded-xl px-4 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm ${
            includeLesson
              ? 'border border-red-200 bg-white text-red-600 hover:bg-red-50'
              : 'bg-[#08964c] text-white hover:bg-[#067a3e]'
          }`}
        >
          {includeLesson ? tFlow('removeLessonBtn') : `+ ${tFlow('addLessonBtn')}`}
        </button>
      </div>

      {isSpecialMode && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          {tFlow('specialBlockedNote')}
        </div>
      )}

      {includeLesson && lessonFormBodyNode}
    </section>
  )

  return (
    <div className="min-h-screen bg-slate-50 pt-8 pb-28 sm:pt-12 lg:pb-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Page Heading */}
        <div className="mb-7 text-center sm:mb-8">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {lessonFirst ? tLessons('title') : tFlow('pageTitle')}
          </h1>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm text-slate-500 sm:text-base">
            {lessonFirst ? tFlow('lessonToggleSubtitle') : tFlow('pageSubtitle')}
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
                  className="cursor-pointer touch-manipulation rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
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
                  className="cursor-pointer touch-manipulation rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#08964c] transition-colors hover:bg-emerald-50"
                >
                  {copiedRef ? tFlow('copied') : tFlow('copyReference')}
                </button>
              </div>

              {/* Details Breakdown */}
              <div className="mt-5 space-y-3 border-y border-slate-100 py-4 text-sm">
                {confirmed.items.length > 0 && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">
                      {confirmed.items.some((i) => isRepairProductType(i.product.type))
                        ? tFlow('repairDateLabel')
                        : t('dates')}
                    </span>
                    <span className="text-right font-semibold text-slate-900">
                      {confirmed.startDate}
                      {confirmed.endDate !== confirmed.startDate
                        ? ` – ${confirmed.endDate} (${confirmed.days} ${
                            confirmed.days === 1 ? tFlow('daySingular') : tFlow('dayPlural')
                          })`
                        : ''}
                      {confirmed.startTime ? ` • ${confirmed.startTime}` : ''}
                    </span>
                  </div>
                )}

                {confirmed.items.length > 0 && (
                  <div>
                    <div className="text-slate-500">{t('equipment')}</div>
                    <ul className="mt-1.5 space-y-1.5 text-slate-900">
                      {confirmed.items.map(({ product, quantity, unitPrice, details }) => {
                        const specsText = formatItemSpecsSummary(details)
                        const display = getProductDisplay(product)
                        const effectivePrice = unitPrice ?? product.price
                        const hasPriceOptions = Boolean(getProductPriceOptions(product))
                        return (
                          <li key={product.id} className="flex justify-between gap-3">
                            <div>
                              <span>
                                {quantity}× {display.title}
                                {hasPriceOptions ? ` (${effectivePrice} ₾)` : ''}
                                {!specsText && product.size ? ` — ${product.size}` : ''}
                              </span>
                              {specsText && (
                                <div className="text-xs text-slate-500">{specsText}</div>
                              )}
                            </div>
                            <span className="shrink-0 font-medium tabular-nums">
                              {formatMoney(effectivePrice * quantity * confirmed.days)}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}

                {confirmed.lessonDetails && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">{tFlow('lessonSummaryLabel')}</span>
                    <span className="text-right font-medium text-slate-900">
                      {confirmed.lessonDetails.lessonType === 'SNOWBOARD'
                        ? tLessons('snowboard')
                        : tLessons('ski')}{' '}
                      ({confirmed.lessonDetails.date}{' '}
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
                    {formatMoney(confirmed.grandTotal)}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <a
                  href={`https://wa.me/995577614151?text=${encodeURIComponent(
                    `Hi Ski Rent Fanatic! My booking reference is ${confirmed.bookingNumber} (${confirmed.startDate} to ${confirmed.endDate}).`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#08964c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e]"
                >
                  {tFlow('whatsappButton')}
                </a>

                <button
                  type="button"
                  onClick={() => downloadIcsFile(confirmed)}
                  className="min-h-[44px] cursor-pointer touch-manipulation rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                >
                  {tFlow('addToCalendar')}
                </button>

                <Link
                  href={`/booking/status?ref=${encodeURIComponent(confirmed.bookingNumber)}`}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                >
                  {tFlow('checkStatusButton')}
                </Link>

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

        {/* Main 2-Column Checkout Form */}
        <form
          id="booking-checkout-form"
          noValidate
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start"
        >
          {/* Left Column */}
          <div className="space-y-6 lg:col-span-8">
            {lessonFirst ? (
              <>
                {lessonsEnabled ? lessonSectionNode : lessonDisabledNoticeNode}
                {equipmentSectionNode}
              </>
            ) : (
              <>
                {!lessonsEnabled &&
                  (typeFromUrl === 'LESSONS' ||
                    typeFromUrl === 'LESSON' ||
                    withLessonFromUrl === '1') &&
                  lessonDisabledNoticeNode}
                {!isRepairView && rentalDatesSectionNode}
                {equipmentSectionNode}
                {lessonsEnabled &&
                  activeTab !== 'lessons' &&
                  activeTab !== 'special' &&
                  activeTab !== 'repair' &&
                  !isSpecialMode &&
                  !isRepairMode &&
                  lessonSectionNode}
              </>
            )}

            {/* Contact Details (one form per guest; locked to 1 guest for Special / Repair) */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">
                {lessonFirst ||
                activeTab === 'lessons' ||
                activeTab === 'special' ||
                activeTab === 'repair' ||
                isSpecialMode ||
                isRepairMode
                  ? tFlow('stepContactShort')
                  : tFlow('stepContact')}
              </h2>
              <p className="mt-1 text-xs text-slate-500">{tFlow('oneContactNote')}</p>

              {/* Number of riders / guests selector */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                <label
                  htmlFor="group-size-input"
                  className="text-sm font-medium text-slate-800"
                >
                  {tFlow('groupSizeLabel')}
                </label>
                {isSpecialMode || isRepairMode || isRepairView ? (
                  <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-[#08964c]">
                    {isSpecialMode ? tFlow('singleGuestLocked') : tFlow('repairSingleGuestLocked')}
                  </span>
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease guests"
                      disabled={(parseInt(groupSize, 10) || 1) <= 1}
                      onClick={() => adjustGuestCount(-1)}
                      className="flex h-10 w-10 cursor-pointer touch-manipulation items-center justify-center rounded-lg border border-slate-200 bg-white text-base font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
                    >
                      −
                    </button>
                    <input
                      id="group-size-input"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={isStandaloneLessonActive ? 4 : 10}
                      value={groupSize}
                      onChange={(e) => updateGroupSizeValue(e.target.value)}
                      onBlur={() => {
                        const maxAllowed = isStandaloneLessonActive ? 4 : 10
                        const parsed = parseInt(groupSize, 10)
                        const clamped = Number.isInteger(parsed)
                          ? Math.min(maxAllowed, Math.max(1, parsed))
                          : 1
                        updateGroupSizeValue(String(clamped))
                      }}
                      className="min-h-[44px] w-16 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-base font-bold text-slate-900 tabular-nums focus:border-[#08964c] focus:outline-none sm:min-h-[36px] sm:text-sm"
                    />
                    <button
                      type="button"
                      aria-label="Increase guests"
                      disabled={(parseInt(groupSize, 10) || 1) >= (isStandaloneLessonActive ? 4 : 10)}
                      onClick={() => adjustGuestCount(1)}
                      className="flex h-10 w-10 cursor-pointer touch-manipulation items-center justify-center rounded-lg bg-[#08964c] text-base font-bold text-white hover:bg-[#067a3e] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
                    >
                      +
                    </button>
                  </div>
                )}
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
                {guests
                  .slice(
                    0,
                    isSpecialMode || isRepairMode || isRepairView
                      ? 1
                      : Math.min(
                          isStandaloneLessonActive ? 4 : 10,
                          Math.max(1, parseInt(groupSize, 10) || 1),
                        ),
                  )
                  .map((guest, index, visibleGuests) => {
                  const fErr = errors[`guests.${index}.firstName`]
                  const lErr = errors[`guests.${index}.lastName`]
                  const eErr = errors[`guests.${index}.email`]
                  const pErr = errors[`guests.${index}.phoneNumber`]
                  const idErr = errors[`guests.${index}.personalId`]
                  return (
                    <div
                      key={index}
                      className={
                        visibleGuests.length > 1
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
                        <div data-has-error={fErr ? 'true' : undefined}>
                          <label className="mb-1.5 block text-sm font-medium text-slate-700">
                            {t('firstName')} *
                          </label>
                          <input
                            type="text"
                            autoComplete={index === 0 ? 'given-name' : 'off'}
                            value={guest.firstName}
                            onChange={(e) => updateGuest(index, 'firstName', e.target.value)}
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
                            value={guest.lastName}
                            onChange={(e) => updateGuest(index, 'lastName', e.target.value)}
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
                            value={guest.email}
                            onChange={(e) => updateGuest(index, 'email', e.target.value)}
                            className={`min-h-[44px] w-full rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${
                              eErr ? 'border-red-500' : 'border-slate-200'
                            }`}
                          />
                          {eErr && <p className="mt-1 text-xs text-red-600">{eErr}</p>}
                        </div>

                        <div data-has-error={pErr ? 'true' : undefined}>
                          <label className="mb-1.5 block text-sm font-medium text-slate-700">
                            {t('phone')} *
                          </label>
                          <MobilePhoneInput
                            name={`phone-${index}`}
                            value={guest.phoneNumber}
                            onChange={(val) => updateGuest(index, 'phoneNumber', val)}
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
                            value={guest.personalId}
                            onChange={(e) => updateGuest(index, 'personalId', e.target.value)}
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

              {exchangeData && (
                <p className="mt-2 text-[11px] text-slate-400">
                  {tPrices('nbgRateLabel')}
                  {formattedNbgDate ? ` (${formattedNbgDate})` : ''}
                </p>
              )}

              <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm">
                {cartItems.length === 0 && !includeLesson ? (
                  <p className="text-slate-500">{tFlow('emptyCart')}</p>
                ) : (
                  cartItems.map(({ product, quantity }) => {
                    const specsText = formatItemSpecsSummary(itemSpecs[product.id])
                    const isClothingItem =
                      product.type === 'ADULT_CLOTH' ||
                      product.type === 'CHILD_CLOTH' ||
                      product.type === 'CLOTHES'
                    const isRepairItem = isRepairProductType(product.type)
                    const priceOptions = getProductPriceOptions(product)
                    const effectivePrice = getEffectiveProductPrice(product)
                    const display = getProductDisplay(product)
                    return (
                      <div key={product.id} className="flex items-start justify-between gap-3">
                        <div className="text-slate-700">
                          <span className="font-semibold text-slate-900">{quantity}×</span>{' '}
                          {display.title}
                          {priceOptions ? ` (${effectivePrice} ₾)` : ''}
                          {!isClothingItem && !specsText && product.size ? ` (${product.size})` : ''}
                          {specsText && (
                            <div className="text-xs text-slate-500">{specsText}</div>
                          )}
                          {isRepairItem && (repairDate || repairTime) && (
                            <div className="text-xs text-slate-500">
                              {[repairDate, repairTime].filter(Boolean).join(' • ')}
                            </div>
                          )}
                          {!isRepairItem && rentalDays > 0 && (
                            <div className="text-xs text-slate-400">
                              {formatMoney(effectivePrice)} × {rentalDays}{' '}
                              {rentalDays === 1 ? tFlow('daySingular') : tFlow('dayPlural')}
                            </div>
                          )}
                        </div>
                        <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                          {isRepairItem
                            ? formatMoney(effectivePrice * quantity)
                            : rentalDays > 0
                              ? formatMoney(effectivePrice * quantity * rentalDays)
                              : `${formatMoney(effectivePrice * quantity)}/${tPrices('perDay')}`}
                        </span>
                      </div>
                    )
                  })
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
                className="mt-5 min-h-[48px] w-full cursor-pointer touch-manipulation rounded-xl bg-[#08964c] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#067a3e] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? tFlow('submittingBooking') : tFlow('submitBooking')}
              </button>
            </div>
          </aside>
        </form>
      </div>

      {/* Mobile Sticky Bottom Checkout Bar */}
      {!confirmed && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur-xs lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-slate-500">
                {equipmentQty > 0 && includeLesson
                  ? tFlow('mobileGearAndLesson', { count: equipmentQty })
                  : includeLesson
                    ? `${tFlow('mobileLessonOnly')} · ${
                        lessonForm.lessonType === 'SNOWBOARD'
                          ? tLessons('snowboard')
                          : tLessons('ski')
                      } (${lessonForm.numberOfPeople}p, ${lessonForm.duration}h)`
                    : tFlow('mobileSelectedCount', { count: equipmentQty })}
              </div>
              <div className="text-lg font-extrabold text-[#08964c] tabular-nums">
                {formatMoney(grandTotalGel)}
              </div>
            </div>
            <button
              type="submit"
              form="booking-checkout-form"
              disabled={submitting}
              className="min-h-[44px] shrink-0 cursor-pointer touch-manipulation rounded-xl bg-[#08964c] px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#067a3e] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? tFlow('submittingBooking') : tFlow('submitBooking')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
