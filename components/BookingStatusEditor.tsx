'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import MobileDateInput from '@/components/MobileDateInput'
import BookingItemSpecsEditor, {
  type EditableBookingProductSpec,
} from '@/components/admin/BookingItemSpecsEditor'
import {
  addDaysYmd,
  getTodayTbilisiYmd,
  inclusiveDaysYmd,
} from '@/lib/date-range'
import {
  REPAIR_TIME_SLOTS,
  getItemSpecRequirement,
  getProductPriceOptions,
  isRepairProductType,
  isSpecialProductType,
  needsAnySpec,
  sanitizeUnitSpec,
  validateUnitSpec,
  type ItemUnitSpec,
} from '@/lib/item-specs'
import { ALLOWED_TIME_SLOTS } from '@/lib/lesson-clashes'

export interface StatusParticipant {
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
}

export interface StatusBookingItem {
  id: string
  type: string
  size?: string | null
  description?: string | null
  standard?: boolean
  professional?: boolean
  price: number
  quantity: number
  details?: unknown
}

export interface StatusLookupResult {
  kind: 'booking' | 'lesson'
  bookingNumber: string
  status: string
  canEdit?: boolean
  canCancel?: boolean
  customerName: string
  guests?: string[]
  firstName?: string
  lastName?: string
  email?: string
  phoneNumber?: string
  personalId?: string
  participants?: StatusParticipant[]
  startDate: string
  endDate: string
  startTime?: string | null
  duration?: number | null
  numberOfPeople?: string | null
  totalPrice: number
  lessonType?: string
  level?: string
  language?: string
  teacherName?: string | null
  blockedLessonDates?: string[]
  items: StatusBookingItem[]
}

interface CatalogProduct {
  id: string
  type: string
  price: number
  size: string | null
  standard: boolean
  professional: boolean
  stock: number | null
  description: string | null
}

type EditableItemWithPrice = EditableBookingProductSpec & {
  price: number
}

const VEHICLE_TYPES = new Set(['QUAD_BIKE', 'BAG', 'BURAN', 'WRANGLER_JEEP'])
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const DEFAULT_LESSON_PRICING: Record<number, Record<number, number>> = {
  1: { 1: 120, 2: 200, 3: 270 },
  2: { 1: 200, 2: 360, 3: 480 },
  3: { 1: 270, 2: 480, 3: 720 },
  4: { 1: 400, 2: 640, 3: 960 },
}

function emptyParticipant(): StatusParticipant {
  return {
    firstName: '',
    lastName: '',
    email: '',
    phoneNumber: '',
    personalId: '',
  }
}

function buildInitialParticipants(
  booking: StatusLookupResult,
  targetCount: number,
): StatusParticipant[] {
  const base: StatusParticipant[] =
    Array.isArray(booking.participants) && booking.participants.length > 0
      ? booking.participants.map((p) => ({
          firstName: p.firstName || '',
          lastName: p.lastName || '',
          email: p.email || '',
          phoneNumber: p.phoneNumber || '',
          personalId: p.personalId || '',
        }))
      : [
          {
            firstName: booking.firstName || '',
            lastName: booking.lastName || '',
            email: booking.email || '',
            phoneNumber: booking.phoneNumber || '',
            personalId: booking.personalId || '',
          },
        ]

  return Array.from({ length: targetCount }, (_, idx) => ({
    ...(base[idx] || emptyParticipant()),
  }))
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '')
}

function contactMatchesResult(
  contactInput: string,
  updated: StatusLookupResult,
): boolean {
  const clean = contactInput.trim().toLowerCase()
  if (!clean) return false

  const candidates: Array<{ email?: string; phoneNumber?: string }> = [
    { email: updated.email, phoneNumber: updated.phoneNumber },
    ...(updated.participants || []),
  ]

  for (const person of candidates) {
    const email = (person.email || '').trim().toLowerCase()
    if (email && email === clean) return true
    if (clean.includes('@')) continue

    const inputDigits = digitsOnly(contactInput)
    const storedDigits = digitsOnly(person.phoneNumber || '')
    if (!inputDigits || !storedDigits) continue
    if (storedDigits === inputDigits && inputDigits.length >= 6) return true
    if (
      inputDigits.length >= 8 &&
      storedDigits.length >= 8 &&
      (storedDigits.endsWith(inputDigits) || inputDigits.endsWith(storedDigits))
    ) {
      return true
    }
  }
  return false
}

type Props = {
  booking: StatusLookupResult
  verifiedContact: string
  locale: string
  onSaved: (updated: StatusLookupResult, nextContact: string) => void
  onLocked: (message: string) => void
  onCancel: () => void
}

export default function BookingStatusEditor({
  booking,
  verifiedContact,
  locale,
  onSaved,
  onLocked,
  onCancel,
}: Props) {
  const tStatus = useTranslations('bookingFlow.statusPage')
  const tFlow = useTranslations('bookingFlow')
  const tEquipment = useTranslations('admin.equipment.types')
  const tLessons = useTranslations('lessons')

  const todayYmd = useMemo(() => getTodayTbilisiYmd(), [])

  const initialPeopleCount = useMemo(() => {
    const parsed = parseInt(booking.numberOfPeople || '1', 10)
    if (booking.kind === 'lesson') {
      return Number.isFinite(parsed) ? Math.min(4, Math.max(1, parsed)) : 1
    }
    return Number.isFinite(parsed) ? Math.min(10, Math.max(1, parsed)) : 1
  }, [booking.kind, booking.numberOfPeople])

  // Rental state
  const [startDate, setStartDate] = useState(booking.startDate)
  const [endDate, setEndDate] = useState(booking.endDate)
  const [startTime, setStartTime] = useState(booking.startTime || '10:00')
  const [items, setItems] = useState<EditableItemWithPrice[]>(() =>
    booking.items.map((item) => ({
      productId: item.id,
      productType: item.type,
      quantity: item.quantity,
      size: item.size ?? null,
      standard: item.standard,
      professional: item.professional,
      description: item.description ?? null,
      price: item.price,
      details: Array.isArray(item.details)
        ? (item.details as ItemUnitSpec[])
        : [],
    })),
  )
  const [catalog, setCatalog] = useState<CatalogProduct[]>([])
  const [loadingCatalog, setLoadingCatalog] = useState(false)
  const [selectedAddProductId, setSelectedAddProductId] = useState('')

  // Lesson state
  const [lessonType, setLessonType] = useState(booking.lessonType || 'SKI')
  const [level, setLevel] = useState(booking.level || 'BEGINNER')
  const [language, setLanguage] = useState(booking.language || 'ENGLISH')
  const [lessonDate, setLessonDate] = useState(booking.startDate)
  const disabledLessonDates = useMemo(
    () => (booking.blockedLessonDates ?? []).filter((d) => d !== booking.startDate),
    [booking.blockedLessonDates, booking.startDate],
  )
  const [lessonStartTime, setLessonStartTime] = useState(booking.startTime || '10:00')
  const [lessonDuration, setLessonDuration] = useState<number>(
    booking.duration && [1, 2, 3].includes(booking.duration) ? booking.duration : 1,
  )
  const [lessonPricing, setLessonPricing] = useState<Record<number, Record<number, number>>>(
    DEFAULT_LESSON_PRICING,
  )

  // Shared guest/participant state
  const [guestCount, setGuestCount] = useState<number>(initialPeopleCount)
  const [participants, setParticipants] = useState<StatusParticipant[]>(() =>
    buildInitialParticipants(booking, initialPeopleCount),
  )

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    if (booking.kind === 'booking') {
      setLoadingCatalog(true)
      fetch('/api/products?limit=200', { cache: 'no-store' })
        .then((res) => res.json())
        .then((data) => {
          if (!active) return
          if (Array.isArray(data?.products)) {
            setCatalog(data.products as CatalogProduct[])
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingCatalog(false)
        })
    } else {
      fetch('/api/lessons', { cache: 'no-store' })
        .then((res) => res.json())
        .then((data) => {
          if (!active) return
          if (data?.pricing && typeof data.pricing === 'object') {
            setLessonPricing(data.pricing as Record<number, Record<number, number>>)
          }
        })
        .catch(() => {})
    }
    return () => {
      active = false
    }
  }, [booking.kind])

  const hasSpecial = useMemo(
    () => items.some((i) => isSpecialProductType(i.productType)),
    [items],
  )
  const hasRepair = useMemo(
    () => items.some((i) => isRepairProductType(i.productType)),
    [items],
  )
  const hasVehicle = useMemo(
    () => items.some((i) => VEHICLE_TYPES.has(i.productType)),
    [items],
  )

  useEffect(() => {
    if (booking.kind === 'booking' && (hasSpecial || hasRepair) && guestCount !== 1) {
      setGuestCount(1)
      setParticipants((prev) => prev.slice(0, 1))
    }
  }, [booking.kind, guestCount, hasSpecial, hasRepair])

  const rentalDays = useMemo(() => {
    if (hasRepair) return 1
    if (!startDate || !endDate) return 0
    return inclusiveDaysYmd(startDate, endDate)
  }, [startDate, endDate, hasRepair])

  const computedRentalTotal = useMemo(() => {
    if (hasRepair) {
      const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
      return Math.round(total * 100) / 100
    }
    if (rentalDays <= 0) return 0
    const dailyTotal = items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    )
    return Math.round(dailyTotal * rentalDays * 100) / 100
  }, [items, rentalDays, hasRepair])

  const computedLessonTotal = useMemo(() => {
    return (
      lessonPricing[guestCount]?.[lessonDuration] ??
      DEFAULT_LESSON_PRICING[guestCount]?.[lessonDuration] ??
      booking.totalPrice
    )
  }, [booking.totalPrice, guestCount, lessonDuration, lessonPricing])

  const handleStartDateChange = (nextStart: string) => {
    setStartDate(nextStart)
    if (!nextStart) return
    if (hasRepair) {
      setEndDate(nextStart)
      return
    }
    if (!endDate || endDate < nextStart) {
      setEndDate(nextStart)
      return
    }
    if (inclusiveDaysYmd(nextStart, endDate) > 14) {
      setEndDate(addDaysYmd(nextStart, 13))
    }
  }

  const handleGuestCountChange = (nextCount: number) => {
    const maxAllowed = booking.kind === 'lesson' ? 4 : hasSpecial || hasRepair ? 1 : 10
    const clamped = Math.min(maxAllowed, Math.max(1, nextCount))
    setGuestCount(clamped)
    setParticipants((prev) =>
      Array.from({ length: clamped }, (_, idx) => ({
        ...(prev[idx] || emptyParticipant()),
      })),
    )
  }

  const updateParticipantField = (
    index: number,
    field: keyof StatusParticipant,
    value: string,
  ) => {
    setParticipants((prev) =>
      prev.map((person, idx) =>
        idx === index ? { ...person, [field]: value } : person,
      ),
    )
  }

  const updateItemQuantity = (index: number, delta: number) => {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item
        if (isSpecialProductType(item.productType)) return item
        const maxQty = isRepairProductType(item.productType) ? 10 : 20
        const nextQty = Math.min(maxQty, Math.max(1, item.quantity + delta))
        const nextDetails =
          nextQty < item.details.length
            ? item.details.slice(0, nextQty)
            : item.details
        return { ...item, quantity: nextQty, details: nextDetails }
      }),
    )
  }

  const updateItemUnitPrice = (index: number, nextPrice: number) => {
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, price: nextPrice } : item)),
    )
  }

  const removeItem = (index: number) => {
    if (items.length <= 1) return
    setItems((prev) => prev.filter((_, idx) => idx !== index))
  }

  const addCatalogItem = () => {
    if (!selectedAddProductId || hasSpecial || hasRepair) return
    const product = catalog.find((p) => p.id === selectedAddProductId)
    if (!product) return
    if ((isSpecialProductType(product.type) || isRepairProductType(product.type)) && items.length > 0) return
    const priceOptions = getProductPriceOptions(product)
    const initialPrice = priceOptions ? priceOptions[0] : product.price

    setItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.productId === product.id)
      if (existingIdx >= 0) {
        return prev.map((entry, idx) =>
          idx === existingIdx
            ? { ...entry, quantity: Math.min(20, entry.quantity + 1) }
            : entry,
        )
      }
      return [
        ...prev,
        {
          productId: product.id,
          productType: product.type,
          quantity: 1,
          size: product.size,
          standard: product.standard,
          professional: product.professional,
          description: product.description,
          price: initialPrice,
          details: [],
        },
      ]
    })
    setSelectedAddProductId('')
  }

  const handleSpecsChange = (nextSpecs: EditableBookingProductSpec[]) => {
    setItems((prev) =>
      nextSpecs.map((specItem, idx) => ({
        ...specItem,
        price: prev[idx]?.price ?? 0,
      })),
    )
  }

  const formatProductOptionLabel = (product: CatalogProduct) => {
    const typeLabel = tEquipment(product.type) || product.type.replace(/_/g, ' ')
    const meta = [
      product.standard ? 'Standard' : product.professional ? 'Professional' : '',
      product.size || '',
      product.description || '',
    ]
      .filter(Boolean)
      .join(' · ')
    return `${typeLabel}${meta ? ` (${meta})` : ''} — ${product.price} ₾/${tStatus('perDay')}`
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (booking.kind === 'booking') {
      if (!startDate || !endDate) {
        setError(tFlow('errors.selectDates'))
        return
      }
      if (endDate < startDate) {
        setError(tFlow('errors.endBeforeStart'))
        return
      }
      if (rentalDays < 1 || rentalDays > 14) {
        setError(tFlow('errors.maxTwoWeeks'))
        return
      }
      if (items.length === 0) {
        setError(tFlow('errors.selectItems'))
        return
      }
      if (hasSpecial && (items.length !== 1 || items[0].quantity !== 1 || guestCount !== 1)) {
        setError(tFlow('specialBlockedNote'))
        return
      }
      if (hasVehicle && !startTime) {
        setError(tFlow('errors.selectVehicleTime'))
        return
      }
      if (hasRepair && !startTime) {
        setError(tFlow('errors.selectRepairTime'))
        return
      }

      for (const item of items) {
        const req = getItemSpecRequirement(item.productType)
        if (!needsAnySpec(req)) continue
        for (let idx = 0; idx < item.quantity; idx++) {
          const sanitized = sanitizeUnitSpec(item.details[idx], req)
          const specErr = validateUnitSpec(sanitized, req)
          if (specErr) {
            const label = tEquipment(item.productType) || item.productType.replace(/_/g, ' ')
            setError(`${label}${item.quantity > 1 ? ` (#${idx + 1})` : ''}: ${specErr}`)
            return
          }
        }
      }

      const guestsToSend = participants.slice(0, guestCount)
      for (const guest of guestsToSend) {
        if (
          !guest.firstName.trim() ||
          !guest.lastName.trim() ||
          !EMAIL_RE.test(guest.email.trim()) ||
          guest.phoneNumber.replace(/\D/g, '').length < 6 ||
          !guest.personalId.trim()
        ) {
          setError(tFlow('errors.fixErrors'))
          return
        }
      }

      setSaving(true)
      try {
        const primary = guestsToSend[0]
        const res = await fetch('/api/bookings/status', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ref: booking.bookingNumber,
            contact: verifiedContact,
            startDate,
            endDate: hasRepair ? startDate : endDate,
            startTime: hasVehicle || hasRepair ? startTime : undefined,
            numberOfPeople: String(guestCount),
            firstName: primary.firstName.trim(),
            lastName: primary.lastName.trim(),
            email: primary.email.trim(),
            phoneNumber: primary.phoneNumber.trim(),
            personalId: primary.personalId.trim(),
            participants: guestsToSend.map((g) => ({
              firstName: g.firstName.trim(),
              lastName: g.lastName.trim(),
              email: g.email.trim(),
              phoneNumber: g.phoneNumber.trim(),
              personalId: g.personalId.trim(),
            })),
            items: items.map((item) => {
              const hasPriceOptions = Boolean(
                getProductPriceOptions({
                  type: item.productType,
                  professional: item.professional,
                }),
              )
              return {
                productId: item.productId,
                quantity: item.quantity,
                ...(hasPriceOptions ? { unitPrice: item.price } : {}),
                details: item.details.slice(0, item.quantity),
              }
            }),
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (res.status === 409 && data?.code === 'BOOKING_LOCKED') {
          onLocked(data.message || tStatus('editLockedError'))
          return
        }
        if (!res.ok) {
          throw new Error(data?.message || tFlow('errors.submitFailed'))
        }
        const updated = data as StatusLookupResult
        const nextContact = contactMatchesResult(verifiedContact, updated)
          ? verifiedContact
          : updated.email || updated.phoneNumber || verifiedContact
        onSaved(updated, nextContact)
      } catch (err) {
        setError(err instanceof Error ? err.message : tFlow('errors.submitFailed'))
      } finally {
        setSaving(false)
      }
      return
    }

    // Lesson validation & submit
    if (!lessonDate || !lessonStartTime || !lessonDuration) {
      setError(tFlow('errors.selectLessonDetails'))
      return
    }

    const primary = participants[0] || emptyParticipant()
    if (
      !primary.firstName.trim() ||
      !primary.lastName.trim() ||
      !EMAIL_RE.test(primary.email.trim()) ||
      primary.phoneNumber.replace(/\D/g, '').length < 6 ||
      !primary.personalId.trim()
    ) {
      setError(tFlow('errors.fixErrors'))
      return
    }

    setSaving(true)
    try {
      const res = await fetch('/api/bookings/status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ref: booking.bookingNumber,
          contact: verifiedContact,
          lessonType,
          level,
          language,
          date: lessonDate,
          startTime: lessonStartTime,
          duration: lessonDuration,
          numberOfPeople: guestCount,
          firstName: primary.firstName.trim(),
          lastName: primary.lastName.trim(),
          email: primary.email.trim(),
          phoneNumber: primary.phoneNumber.trim(),
          personalId: primary.personalId.trim(),
          participants: participants.slice(0, guestCount).map((p) => ({
            firstName: p.firstName.trim(),
            lastName: p.lastName.trim(),
            email: p.email.trim(),
            phoneNumber: p.phoneNumber.trim(),
            personalId: p.personalId.trim(),
          })),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 409 && data?.code === 'BOOKING_LOCKED') {
        onLocked(data.message || tStatus('editLockedError'))
        return
      }
      if (!res.ok) {
        throw new Error(data?.message || tFlow('errors.submitFailed'))
      }
      const updated = data as StatusLookupResult
      const nextContact = contactMatchesResult(verifiedContact, updated)
        ? verifiedContact
        : updated.email || updated.phoneNumber || verifiedContact
      onSaved(updated, nextContact)
    } catch (err) {
      setError(err instanceof Error ? err.message : tFlow('errors.submitFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-6 border-t border-slate-100 pt-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-slate-900">{tStatus('editingTitle')}</h2>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50"
        >
          {tStatus('cancelEdit')}
        </button>
      </div>

      {booking.kind === 'booking' ? (
        <>
          {/* Dates & optional vehicle / repair time */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                {hasRepair ? tStatus('repairDateLabel') : tFlow('rentalDuration')}
              </span>
              {!hasRepair && rentalDays > 0 && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-[#067a3e]">
                  {rentalDays} {rentalDays === 1 ? tFlow('daySingular') : tFlow('dayPlural')}
                </span>
              )}
            </div>

            {hasRepair ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tStatus('repairDateLabel')} *
                  </label>
                  <MobileDateInput
                    value={startDate}
                    min={todayYmd}
                    onChange={handleStartDateChange}
                    locale={locale}
                    todayYmd={todayYmd}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tStatus('repairTimeLabel')} *
                  </label>
                  <select
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
                  >
                    {REPAIR_TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tStatus('dateFrom')} *
                  </label>
                  <MobileDateInput
                    value={startDate}
                    min={todayYmd}
                    onChange={handleStartDateChange}
                    locale={locale}
                    todayYmd={todayYmd}
                    rangeStart={startDate}
                    rangeEnd={endDate}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {tStatus('dateTo')} *
                  </label>
                  <MobileDateInput
                    value={endDate}
                    min={startDate || todayYmd}
                    max={startDate ? addDaysYmd(startDate, 13) : undefined}
                    onChange={setEndDate}
                    locale={locale}
                    todayYmd={todayYmd}
                    rangeStart={startDate}
                    rangeEnd={endDate}
                    align="right"
                  />
                </div>
              </div>
            )}

            {hasVehicle && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  {tStatus('vehicleStartTime')} *
                </label>
                <select
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
                >
                  {ALLOWED_TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Equipment items */}
          <div className="space-y-3">
            <div className="text-sm font-semibold text-slate-900">
              {tStatus('itemsTitle')}
            </div>

            <div className="space-y-2.5">
              {items.map((item, idx) => {
                const isSpecial = isSpecialProductType(item.productType)
                const isRepairItem = isRepairProductType(item.productType)
                const priceOptions = getProductPriceOptions({
                  type: item.productType,
                  professional: item.professional,
                })
                const maxQty = isRepairItem ? 10 : 20
                const tierLabel = item.standard
                  ? 'Standard'
                  : item.professional
                    ? 'Professional'
                    : ''
                const metaParts = [tierLabel, item.size || '', item.description || ''].filter(
                  Boolean,
                )

                return (
                  <div
                    key={`${item.productId}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900">
                        {tEquipment(item.productType) || item.productType.replace(/_/g, ' ')}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {metaParts.length > 0 ? `${metaParts.join(' · ')} • ` : ''}
                        <span className="font-semibold text-[#08964c] tabular-nums">
                          {item.price} ₾/{isRepairItem ? tFlow('repairPerUnit') : tStatus('perDay')}
                        </span>
                      </div>
                      {priceOptions && (
                        <div className="mt-2 max-w-[180px]">
                          <select
                            value={item.price}
                            onChange={(e) => updateItemUnitPrice(idx, Number(e.target.value))}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-[#08964c] focus:outline-none"
                          >
                            {priceOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt} ₾ / {tStatus('perDay')}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50">
                        <button
                          type="button"
                          disabled={isSpecial || item.quantity <= 1}
                          onClick={() => updateItemQuantity(idx, -1)}
                          className="h-8 w-8 cursor-pointer text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                          aria-label="Decrease quantity"
                        >
                          −
                        </button>
                        <span className="min-w-[2rem] text-center text-sm font-semibold text-slate-900 tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={isSpecial || item.quantity >= maxQty}
                          onClick={() => updateItemQuantity(idx, 1)}
                          className="h-8 w-8 cursor-pointer text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={items.length <= 1}
                        onClick={() => removeItem(idx)}
                        className="cursor-pointer rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {tStatus('removeItem')}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {!hasSpecial && !hasRepair && (
              <div className="flex flex-col gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 sm:flex-row">
                <select
                  value={selectedAddProductId}
                  onChange={(e) => setSelectedAddProductId(e.target.value)}
                  disabled={loadingCatalog}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm"
                >
                  <option value="">
                    {loadingCatalog
                      ? tStatus('loadingCatalog')
                      : tStatus('selectEquipmentPlaceholder')}
                  </option>
                  {catalog
                    .filter((p) => !isSpecialProductType(p.type) && !isRepairProductType(p.type))
                    .map((product) => (
                      <option key={product.id} value={product.id}>
                        {formatProductOptionLabel(product)}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedAddProductId}
                  onClick={addCatalogItem}
                  className="cursor-pointer rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
                >
                  + {tStatus('addEquipment')}
                </button>
              </div>
            )}

            <BookingItemSpecsEditor items={items} onChange={handleSpecsChange} />
          </div>
        </>
      ) : (
        /* Lesson editing controls */
        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {tLessons('lessonType')} *
              </label>
              <select
                value={lessonType}
                onChange={(e) => setLessonType(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
              >
                <option value="SKI">{tLessons('ski')}</option>
                <option value="SNOWBOARD">{tLessons('snowboard')}</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {tLessons('level')} *
              </label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
              >
                <option value="BEGINNER">{tLessons('beginner')}</option>
                <option value="INTERMEDIATE">{tLessons('intermediate')}</option>
                <option value="EXPERT">{tLessons('expert')}</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {tLessons('language')} *
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
              >
                <option value="GEORGIAN">{tLessons('georgian')}</option>
                <option value="ENGLISH">{tLessons('english')}</option>
                <option value="RUSSIAN">{tLessons('russian')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {tLessons('date')} *
              </label>
              <MobileDateInput
                value={lessonDate}
                min={todayYmd}
                disabledDates={disabledLessonDates}
                onChange={setLessonDate}
                locale={locale}
                todayYmd={todayYmd}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {tLessons('startTime')} *
              </label>
              <select
                value={lessonStartTime}
                onChange={(e) => setLessonStartTime(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
              >
                {ALLOWED_TIME_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {tLessons('duration')} *
              </label>
              <select
                value={lessonDuration}
                onChange={(e) => setLessonDuration(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
              >
                {[1, 2, 3].map((h) => (
                  <option key={h} value={h}>
                    {h} {h === 1 ? tLessons('hour') : tLessons('hours')}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Guests / Participants */}
      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="text-sm font-semibold text-slate-900">
            {booking.kind === 'lesson'
              ? tLessons('numberOfPeople')
              : tFlow('groupSizeLabel')}
          </label>
          <select
            value={guestCount}
            disabled={booking.kind === 'booking' && hasSpecial}
            onChange={(e) => handleGuestCountChange(Number(e.target.value))}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-[#08964c] focus:outline-none disabled:bg-slate-100 disabled:opacity-60"
          >
            {Array.from(
              { length: booking.kind === 'lesson' ? 4 : hasSpecial ? 1 : 10 },
              (_, idx) => idx + 1,
            ).map((num) => (
              <option key={num} value={num}>
                {num}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-3">
          {participants.slice(0, guestCount).map((person, idx) => {
            const required = booking.kind === 'booking' || idx === 0
            return (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    {tFlow('guestHeading', { number: idx + 1 })}
                  </span>
                  {idx === 0 && (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#08964c]">
                      {tFlow('primaryContactBadge')}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {tLessons('firstName')} {required ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      value={person.firstName}
                      onChange={(e) =>
                        updateParticipantField(idx, 'firstName', e.target.value)
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {tLessons('lastName')} {required ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      value={person.lastName}
                      onChange={(e) =>
                        updateParticipantField(idx, 'lastName', e.target.value)
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {tLessons('email')} {required ? '*' : ''}
                    </label>
                    <input
                      type="email"
                      value={person.email}
                      onChange={(e) =>
                        updateParticipantField(idx, 'email', e.target.value)
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {tLessons('phoneNumber')} {required ? '*' : ''}
                    </label>
                    <input
                      type="tel"
                      value={person.phoneNumber}
                      onChange={(e) =>
                        updateParticipantField(idx, 'phoneNumber', e.target.value)
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
                    />
                  </div>
                  {required && (
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        {tLessons('personalId')} *
                      </label>
                      <input
                        type="text"
                        value={person.personalId}
                        onChange={(e) =>
                          updateParticipantField(idx, 'personalId', e.target.value)
                        }
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Updated total & actions */}
      <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
        <span className="text-sm font-semibold text-slate-800">
          {tStatus('updatedTotal')}
        </span>
        <span className="text-lg font-bold text-[#08964c] tabular-nums">
          {booking.kind === 'booking' ? computedRentalTotal : computedLessonTotal} ₾
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="flex-1 cursor-pointer rounded-xl bg-[#08964c] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#067a3e] disabled:opacity-50"
        >
          {saving ? tStatus('savingChanges') : tStatus('saveChanges')}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="cursor-pointer rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          {tStatus('cancelEdit')}
        </button>
      </div>
    </form>
  )
}
