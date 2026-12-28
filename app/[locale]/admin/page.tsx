'use client'

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { Link, useRouter } from '@/i18n/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { BookingStatus, PaymentStatus, ProductSize, LessonStatus, LessonLevel, LessonLanguage, LessonType } from '@/app/generated/prisma/enums'
import { ProductType } from '@/app/generated/prisma/enums'
import { z } from 'zod'
import type { AdminSortOption } from '@/lib/date-range'
import {
  computeLessonClashesAndBusyTeachers,
  formatEndTime,
  type LessonClashInfo,
  type LessonTimeCandidate,
} from '@/lib/lesson-clashes'
import { CLOTHING_SIZES, type ItemUnitSpec } from '@/lib/item-specs'
import DirectVisitorsTab from '@/components/admin/DirectVisitorsTab'
import SpecialsTab from '@/components/admin/SpecialsTab'
import VisitorSourceStatsCard from '@/components/admin/VisitorSourceStatsCard'
import BookingItemSpecsEditor, {
  type EditableBookingProductSpec,
} from '@/components/admin/BookingItemSpecsEditor'
import BookingPhotosManager, {
  type BookingPhotoCounts,
} from '@/components/admin/BookingPhotosManager'
import BookingAgreementManager from '@/components/admin/BookingAgreementManager'
import InstructorTimelineCard from '@/components/admin/InstructorTimelineCard'
import GlobalAdminSearch from '@/components/admin/GlobalAdminSearch'
import { arePhotoCountsEqual } from '@/lib/booking-photos'
import { formatGelCurrency } from '@/lib/direct-visitors'
import { type BasicTeacher, formatTeacherNames } from '@/lib/lesson-teachers'
import LessonInstructorsSelector from '@/components/admin/LessonInstructorsSelector'
import LessonBlockedDatesCard from '@/components/admin/LessonBlockedDatesCard'
import { type AgreementSummary, areAgreementSummariesEqual } from '@/lib/rental-agreement'
import {
  buildLessonReminderMessage,
  buildPickupReminderMessage,
  buildWhatsAppUrl,
  normalizeWhatsAppDigits,
  normalizeWhatsAppLocale,
} from '@/lib/whatsapp'

// Types
type AdminStats = {
  totalBookings: number
  activeRentals: number
  totalRevenue: number
  totalProducts: number
  todayGuests?: number
  tomorrowGuests?: number
  todayPickupsCount?: number
  tomorrowPickupsCount?: number
  todayReturnsCount?: number
  todayLessonsCount?: number
  tomorrowLessonsCount?: number
  todayRevenue?: number
  weekRevenue?: number
}

type AdminAlerts = {
  pendingBookings: number
  pendingLessons: number
  overdueReturns: number
  unassignedLessons: number
  unpaidTodayPickups?: number
}

type TodayPickupItem = {
  id: string
  bookingNumber: string
  customer: string
  phoneNumber: string
  equipment: string
  startDate: string
  endDate: string
  startTime?: string | null
  status: string
  paymentStatus?: 'PAID' | 'UNPAID' | null
  totalPrice: number
  locale?: string | null
  whatsappReminderSentAt?: string | null
  photoCounts?: BookingPhotoCounts
  agreement?: AgreementSummary
}

type TodayReturnItem = {
  id: string
  bookingNumber: string
  customer: string
  phoneNumber: string
  equipment: string
  startDate: string
  endDate: string
  status: string
  paymentStatus?: 'PAID' | 'UNPAID' | null
  totalPrice: number
  locale?: string | null
  isOverdue: boolean
  photoCounts?: BookingPhotoCounts
  agreement?: AgreementSummary
}

type TodayLessonItem = {
  id: string
  bookingNumber: string
  customer: string
  phoneNumber: string
  lessonType: string
  level: string
  language: string
  numberOfPeople: number
  duration: number
  startTime: string
  endTime: string
  teacherIds?: string[]
  teachers?: BasicTeacher[]
  teacherId?: string | null
  teacherName?: string | null
  status: string
  totalPrice: number
  whatsappReminderSentAt?: string | null
  clashes?: LessonClashInfo[]
  busyTeachers?: Record<string, LessonClashInfo[]>
}

type GearPrepSummaryItem = {
  productType: string
  totalQuantity: number
  specs: string[]
}

type AdminBooking = {
  id: string
  bookingNumber?: string
  type?: string
  customer: string
  email?: string
  phoneNumber?: string
  equipment: string
  startDate: string
  endDate: string
  totalPrice?: number
  status: string
}

type AdminOverview = {
  stats: AdminStats
  alerts?: AdminAlerts
  todayWork?: {
    date: string
    pickups: TodayPickupItem[]
    prepSummary?: GearPrepSummaryItem[]
    returns: TodayReturnItem[]
    lessons: TodayLessonItem[]
  }
  tomorrowWork?: {
    date: string
    pickups?: TodayPickupItem[]
    prepSummary?: GearPrepSummaryItem[]
    lessons: TodayLessonItem[]
  }
  bookings: AdminBooking[]
}

type AdminNotificationData = {
  pendingBookings: number
  pendingSpecials?: number
  pendingLessons: number
  pendingTotal: number
  overdueReturns: number
  unassignedLessons: number
  latestPending: {
    id: string
    bookingNumber: string
    type: 'booking' | 'lesson'
    isSpecial?: boolean
    customer: string
    createdAt: string
  } | null
}

type Booking = {
  id: string
  bookingNumber?: string
  customer: string
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
  participants?: Array<{
    firstName?: string
    lastName?: string
    email?: string
    phoneNumber?: string
    personalId?: string
  }> | null
  equipment: string
  productId?: string
  productIds?: string[]
  bookingProducts?: Array<{
    productId: string
    productType: string
    size?: string | null
    standard?: boolean
    professional?: boolean
    description?: string | null
    price?: number
    quantity: number
    details?: ItemUnitSpec[]
  }>
  numberOfPeople?: string | null
  startTime?: string | null
  duration?: number | null
  teacherName?: string | null
  lessonType?: string | null
  level?: string | null
  language?: string | null
  startDate: string
  endDate: string
  status: string
  paymentStatus?: 'PAID' | 'UNPAID' | null
  totalPrice: number
  createdAt: string
  updatedAt: string
  type?: string
  photoCounts?: BookingPhotoCounts
  agreement?: AgreementSummary
}

type Product = {
  id: string
  type: string
  price: number
  size?: string | null
  standard?: boolean
  professional?: boolean
  stock?: number | null
  description?: string | null
  bookingsCount: number
  createdAt: string
  updatedAt: string
}

type Customer = {
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
  bookingsCount: number
  totalSpent: number
  lastBooking: string | null
}

type Teacher = {
  id: string
  firstname: string
  lastname: string
  lessonsCount?: number
  scheduleToken?: string
  createdAt?: string
  updatedAt?: string
}

type Lesson = {
  id: string
  bookingNumber?: string
  customer: string
  teacherIds?: string[]
  teachers?: BasicTeacher[]
  teacherId?: string | null
  teacher?: BasicTeacher | null
  teacherName?: string | null
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
  numberOfPeople: number
  duration: number
  level: string
  lessonType: string
  date: string | null
  startTime: string
  language: string
  status: string
  totalPrice: number
  participants?: Array<{
    firstName?: string
    lastName?: string
    email?: string
    phoneNumber?: string
    personalId?: string
  }> | null
  whatsappReminderSentAt?: string | null
  clashes?: LessonClashInfo[]
  busyTeachers?: Record<string, LessonClashInfo[]>
  createdAt: string
  updatedAt: string
}

type ReportData = {
  revenue: { total: number; confirmed: number }
  bookings: {
    total: number
    byStatus: Array<{ status: string; count: number }>
    byMonth: Array<{ month: string; count: number }>
  }
  topProducts: Array<{
    id: string
    type: string
    price: number
    size?: string | null
    bookingsCount: number
  }>
}

type BookingFormData = {
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
  productId: string
  numberOfPeople: string
  startTime: string
  duration: string
  startDate: string
  endDate: string
  totalPrice: string
  status: BookingStatus
  paymentStatus: PaymentStatus
}

type EditableGuest = {
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
}

type EquipmentFormData = {
  type: ProductType
  price: string
  size?: ProductSize | null
  standard?: boolean
  professional?: boolean
  stock?: string
  description?: string
}

// Constants
const INITIAL_BOOKING_FORM: BookingFormData = {
  firstName: '',
  lastName: '',
  email: '',
  phoneNumber: '',
  personalId: '',
  productId: '',
  numberOfPeople: '',
  startTime: '',
  duration: '',
  startDate: '',
  endDate: '',
  totalPrice: '',
  status: BookingStatus.PENDING,
  paymentStatus: PaymentStatus.UNPAID,
}

const INITIAL_EQUIPMENT_FORM: EquipmentFormData = {
  type: ProductType.SKI,
  price: '',
  size: null,
  standard: false,
  professional: false,
  stock: '',
  description: '',
}

// Zod schemas
const bookingSchema = z.object({
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  email: z.string().email('Invalid email address'),
  phoneNumber: z.string().min(1, 'Phone number is required'),
  personalId: z.string().min(1, 'Personal ID is required'),
  productId: z.string().optional(),
  numberOfPeople: z.string().optional(),
  startTime: z.string().optional(),
  duration: z.string().optional(),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
  totalPrice: z.string().min(1, 'Price is required').refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) > 0, 'Price must be a positive number'),
  status: z.nativeEnum(BookingStatus),
  paymentStatus: z.nativeEnum(PaymentStatus),
}).refine((data) => !data.startDate || !data.endDate || data.endDate >= data.startDate, {
  message: 'End date must be on or after start date',
  path: ['endDate'],
})

const equipmentSchema = z.object({
  type: z.nativeEnum(ProductType),
  price: z.string().min(1, 'Price is required').refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) > 0, 'Price must be a positive number'),
  size: z.nativeEnum(ProductSize).nullable().optional(),
  standard: z.boolean().optional(),
  professional: z.boolean().optional(),
  stock: z.string().optional(),
  description: z.string().optional(),
}).refine((data) => {
  const sizeRequiringTypes: ProductType[] = [ProductType.ADULT_CLOTH]
  if (sizeRequiringTypes.includes(data.type) && !data.size) {
    return false
  }
  return true
}, {
  message: 'Size is required for this product type',
  path: ['size'],
})

const BOOKINGS_PAGE_SIZE = 20
const LESSONS_PAGE_SIZE = 20

function getVisiblePageNumbers(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  const pages: Array<number | 'ellipsis'> = [1]
  const start = Math.max(2, currentPage - 1)
  const end = Math.min(totalPages - 1, currentPage + 1)
  if (start > 2) pages.push('ellipsis')
  for (let p = start; p <= end; p++) pages.push(p)
  if (end < totalPages - 1) pages.push('ellipsis')
  pages.push(totalPages)
  return pages
}

function isValidFilterYmd(value: string): boolean {
  return /^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value)
}

function getTbilisiDateYmd(dayOffset = 0): string {
  const d = new Date(Date.now() + dayOffset * 24 * 60 * 60 * 1000)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

function formatIsoToTbilisiYmd(value: string): string {
  if (isValidFilterYmd(value)) return value
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

function normalizeFilterDateRange(
  rawFrom: string,
  rawTo: string,
): { dateFrom: string; dateTo: string } {
  let dateFrom = isValidFilterYmd(rawFrom) ? rawFrom : ''
  let dateTo = isValidFilterYmd(rawTo) ? rawTo : ''
  if (dateFrom && dateTo && dateFrom > dateTo) {
    ;[dateFrom, dateTo] = [dateTo, dateFrom]
  }
  return { dateFrom, dateTo }
}

type BookingsFilterState = {
  status: string
  paymentStatus: string
  dateFrom: string
  dateTo: string
  sort: AdminSortOption
  search: string
}

const DEFAULT_BOOKINGS_FILTERS: BookingsFilterState = {
  status: 'all',
  paymentStatus: 'all',
  dateFrom: '',
  dateTo: '',
  sort: 'upcoming',
  search: '',
}

function areBookingsFiltersEqual(a: BookingsFilterState, b: BookingsFilterState): boolean {
  return (
    a.status === b.status &&
    a.paymentStatus === b.paymentStatus &&
    a.dateFrom === b.dateFrom &&
    a.dateTo === b.dateTo &&
    a.sort === b.sort &&
    a.search === b.search
  )
}

type LessonsFilterState = {
  status: string
  unassignedOnly: boolean
  dateFrom: string
  dateTo: string
  sort: AdminSortOption
  search: string
}

const DEFAULT_LESSONS_FILTERS: LessonsFilterState = {
  status: 'all',
  unassignedOnly: false,
  dateFrom: '',
  dateTo: '',
  sort: 'upcoming',
  search: '',
}

function areLessonsFiltersEqual(a: LessonsFilterState, b: LessonsFilterState): boolean {
  return (
    a.status === b.status &&
    a.unassignedOnly === b.unassignedOnly &&
    a.dateFrom === b.dateFrom &&
    a.dateTo === b.dateTo &&
    a.sort === b.sort &&
    a.search === b.search
  )
}

type GuestsCalendarFilterState = {
  year: number
  month: number
  dateFrom: string
  dateTo: string
}

function areGuestsCalendarFiltersEqual(
  a: GuestsCalendarFilterState,
  b: GuestsCalendarFilterState,
): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.dateFrom === b.dateFrom &&
    a.dateTo === b.dateTo
  )
}

const FilterSearchIcon = ({ className = 'w-4 h-4 shrink-0' }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z" />
  </svg>
)

const FilterClearIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
  </svg>
)

const AdminPage = () => {
  const t = useTranslations('admin')
  const locale = useLocale()
  const router = useRouter()
  const [loggingOut, setLoggingOut] = useState(false)
  const [activeTab, setActiveTab] = useState('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  // Site settings state (e.g. lessons booking toggle, auto WhatsApp reminders)
  const [lessonsEnabled, setLessonsEnabled] = useState(true)
  const [lessonsSettingLoading, setLessonsSettingLoading] = useState(false)
  const [lessonsSettingSaving, setLessonsSettingSaving] = useState(false)
  const [lessonsSettingError, setLessonsSettingError] = useState<string | null>(null)
  const [lessonBlockedDates, setLessonBlockedDates] = useState<string[]>([])
  const [lessonBlockedDatesSaving, setLessonBlockedDatesSaving] = useState(false)
  const [lessonBlockedDatesError, setLessonBlockedDatesError] = useState<string | null>(null)
  const [whatsappAutoRemindersEnabled, setWhatsappAutoRemindersEnabled] = useState(true)
  const [whatsappConfigured, setWhatsappConfigured] = useState(false)
  const [whatsappSettingSaving, setWhatsappSettingSaving] = useState(false)
  const [whatsappSettingError, setWhatsappSettingError] = useState<string | null>(null)
  const [whatsappRunLoading, setWhatsappRunLoading] = useState<'dryRun' | 'live' | null>(null)
  const [whatsappRunResult, setWhatsappRunResult] = useState<{
    ok: boolean
    dryRun: boolean
    skippedReason?: string
    counts?: { matched: number; sent: number; dryRun: number; skipped: number; failed: number }
    items?: Array<{
      kind: 'pickup' | 'lesson'
      bookingNumber: string
      customer: string
      phone: string
      locale: string
      status: string
      error?: string
    }>
  } | null>(null)

  // Dashboard state
  const [dashboardData, setDashboardData] = useState<AdminOverview | null>(null)
  const [dashboardLoading, setDashboardLoading] = useState(true)
  const [pickupsDayTab, setPickupsDayTab] = useState<'today' | 'tomorrow'>('today')
  const [showPrepSummary, setShowPrepSummary] = useState(false)
  const [copiedSchedule, setCopiedSchedule] = useState<'today' | 'tomorrow' | null>(null)
  const [copiedPrepList, setCopiedPrepList] = useState(false)
  const [directVisitorAutoOpenAdd, setDirectVisitorAutoOpenAdd] = useState(false)
  const [directVisitorInitialSearch, setDirectVisitorInitialSearch] = useState('')
  const [specialInitialSearch, setSpecialInitialSearch] = useState('')

  // Bookings state
  const [bookings, setBookings] = useState<Booking[]>([])
  const [bookingsLoading, setBookingsLoading] = useState(false)
  const [bookingsDraft, setBookingsDraft] = useState<BookingsFilterState>(DEFAULT_BOOKINGS_FILTERS)
  const [bookingsApplied, setBookingsApplied] = useState<BookingsFilterState>(DEFAULT_BOOKINGS_FILTERS)
  const [bookingsApplyVersion, setBookingsApplyVersion] = useState(0)
  const [bookingsPage, setBookingsPage] = useState(1)
  const [bookingsPagination, setBookingsPagination] = useState({
    total: 0,
    page: 1,
    limit: BOOKINGS_PAGE_SIZE,
    totalPages: 1,
  })
  const [showBookingForm, setShowBookingForm] = useState(false)
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null)
  const [viewingBooking, setViewingBooking] = useState<Booking | null>(null)
  const [submittingBooking, setSubmittingBooking] = useState(false)
  const [resendingEmail, setResendingEmail] = useState(false)
  const [additionalGuests, setAdditionalGuests] = useState<EditableGuest[]>([])
  const [editableProductSpecs, setEditableProductSpecs] = useState<EditableBookingProductSpec[]>([])
  const [photosModalBooking, setPhotosModalBooking] = useState<{
    id: string
    bookingNumber?: string
    customer: string
    defaultPhase: 'PICKUP' | 'RETURN'
  } | null>(null)
  const [agreementModalBooking, setAgreementModalBooking] = useState<{
    id: string
    bookingNumber?: string
    customer: string
    phoneNumber?: string
  } | null>(null)

  // Equipment state
  const [equipment, setEquipment] = useState<Product[]>([])
  const [equipmentLoading, setEquipmentLoading] = useState(false)
  const [equipmentFilterDraft, setEquipmentFilterDraft] = useState<string>('all')
  const [equipmentFilter, setEquipmentFilter] = useState<string>('all')
  const [equipmentApplyVersion, setEquipmentApplyVersion] = useState(0)
  const [equipmentPage, setEquipmentPage] = useState(1)
  const [equipmentPagination, setEquipmentPagination] = useState({
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1,
  })
  const [showEquipmentForm, setShowEquipmentForm] = useState(false)
  const [editingEquipment, setEditingEquipment] = useState<Product | null>(null)
  const [submittingEquipment, setSubmittingEquipment] = useState(false)

  // Customers state
  const [customers, setCustomers] = useState<Customer[]>([])
  const [customersLoading, setCustomersLoading] = useState(false)
  const [customersSearchInput, setCustomersSearchInput] = useState('')
  const [customersSearch, setCustomersSearch] = useState('')
  const [customersApplyVersion, setCustomersApplyVersion] = useState(0)
  const [customersPage, setCustomersPage] = useState(1)
  const [customersPagination, setCustomersPagination] = useState({
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1,
  })

  // Form state
  const [bookingFormData, setBookingFormData] = useState<BookingFormData>(INITIAL_BOOKING_FORM)
  const [bookingFormErrors, setBookingFormErrors] = useState<Record<string, string>>({})
  const [equipmentFormData, setEquipmentFormData] = useState<EquipmentFormData>(INITIAL_EQUIPMENT_FORM)
  const [equipmentFormErrors, setEquipmentFormErrors] = useState<Record<string, string>>({})
  const [availableProducts, setAvailableProducts] = useState<Product[]>([])

  // Reports state
  const [reports, setReports] = useState<ReportData | null>(null)
  const [reportsLoading, setReportsLoading] = useState(false)

  // Guests calendar state (stumrების რაოდენობა კალენდრის მიხედვით)
  const [guestsCalendarDates, setGuestsCalendarDates] = useState<Record<string, number> | null>(null)
  const [guestsCalendarLoading, setGuestsCalendarLoading] = useState(false)
  const [guestsCalendarDraft, setGuestsCalendarDraft] = useState<GuestsCalendarFilterState>(() => {
    const [y, m] = getTbilisiDateYmd().split('-').map(Number)
    return { year: y, month: m, dateFrom: '', dateTo: '' }
  })
  const [guestsCalendarApplied, setGuestsCalendarApplied] = useState<GuestsCalendarFilterState>(() => {
    const [y, m] = getTbilisiDateYmd().split('-').map(Number)
    return { year: y, month: m, dateFrom: '', dateTo: '' }
  })
  const [guestsCalendarApplyVersion, setGuestsCalendarApplyVersion] = useState(0)
  const [guestsCalendarSelectedDate, setGuestsCalendarSelectedDate] = useState<string | null>(null)
  const [guestsCalendarDayDetails, setGuestsCalendarDayDetails] = useState<{
    date: string
    summary: {
      totalGuests: number
      bookingGuests: number
      lessonGuests: number
      bookingsCount: number
      lessonsCount: number
    }
    bookings: Array<{
      id: string
      bookingNumber?: string
      type: 'booking'
      customer: string
      firstName: string
      lastName: string
      email: string
      phoneNumber: string
      personalId: string
      numberOfPeople: number | null
      equipment: string
      startDate: string
      endDate: string
      status: string
      totalPrice: number
    }>
    lessons: Array<{
      id: string
      bookingNumber?: string
      type: 'lesson'
      customer: string
      firstName: string
      lastName: string
      email: string
      phoneNumber: string
      personalId: string
      numberOfPeople: number
      duration: number
      lessonType: string
      level: string
      language: string
      teacherId?: string | null
      teacherName?: string | null
      description: string
      date: string
      startTime: string
      status: string
      totalPrice: number
    }>
  } | null>(null)
  const [guestsCalendarDayLoading, setGuestsCalendarDayLoading] = useState(false)

  // Live notifications & sound alerts state
  const [notifications, setNotifications] = useState<AdminNotificationData | null>(null)
  const [newBookingBanner, setNewBookingBanner] = useState<{
    bookingNumber: string
    customer: string
    type: 'booking' | 'lesson'
    isSpecial?: boolean
  } | null>(null)
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true
    const stored = window.localStorage.getItem('admin_alert_sound')
    return stored === null ? true : stored === 'true'
  })
  const lastSeenPendingRef = useRef<{ id: string | null; count: number; initialized: boolean }>({
    id: null,
    count: 0,
    initialized: false,
  })
  const soundEnabledRef = useRef(soundEnabled)
  useEffect(() => {
    soundEnabledRef.current = soundEnabled
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('admin_alert_sound', String(soundEnabled))
    }
  }, [soundEnabled])

  // Bulk actions & instructor clash modal state
  const [bulkLoading, setBulkLoading] = useState(false)
  const [selectedBookingTypes, setSelectedBookingTypes] = useState<Record<string, 'booking' | 'lesson'>>({})
  const [teacherClashModal, setTeacherClashModal] = useState<{
    lessonId: string
    pendingTeacherIds: string[]
    teacherName: string
    clashes: LessonClashInfo[]
  } | null>(null)

  // Lesson Pricing state
  const [lessonPricing, setLessonPricing] = useState<Array<{ id: string; numberOfPeople: number; duration: number; price: number }>>([])
  const [lessonPricingLoading, setLessonPricingLoading] = useState(false)
  const [showLessonPricingForm, setShowLessonPricingForm] = useState(false)
  const [editingLessonPricing, setEditingLessonPricing] = useState<{ id: string; numberOfPeople: number; duration: number; price: number } | null>(null)
  const [lessonPricingFormData, setLessonPricingFormData] = useState({ numberOfPeople: '', duration: '', price: '' })
  const [lessonPricingFormErrors, setLessonPricingFormErrors] = useState<Record<string, string>>({})

  // Prices state
  const [prices, setPrices] = useState<Array<{ id: string; itemKey: string; type: string; includes: string; price: string }>>([])
  const [pricesLoading, setPricesLoading] = useState(false)
  const [submittingPrices, setSubmittingPrices] = useState(false)
  const [editingPrices, setEditingPrices] = useState<Record<string, { type: string; includes: string; price: string }>>({})

  // Selection state (მონიშვნა)
  const [selectedBookingIds, setSelectedBookingIds] = useState<Set<string>>(new Set())
  const [selectedLessonIds, setSelectedLessonIds] = useState<Set<string>>(new Set())

  // Lessons state
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [lessonsLoading, setLessonsLoading] = useState(false)
  const [updatingLessonTeacherIds, setUpdatingLessonTeacherIds] = useState<Set<string>>(new Set())
  const [lessonsDraft, setLessonsDraft] = useState<LessonsFilterState>(DEFAULT_LESSONS_FILTERS)
  const [lessonsApplied, setLessonsApplied] = useState<LessonsFilterState>(DEFAULT_LESSONS_FILTERS)
  const [lessonsApplyVersion, setLessonsApplyVersion] = useState(0)
  const [lessonsPage, setLessonsPage] = useState(1)
  const [lessonsPagination, setLessonsPagination] = useState({
    total: 0,
    page: 1,
    limit: LESSONS_PAGE_SIZE,
    totalPages: 1,
  })
  const [copiedLessonId, setCopiedLessonId] = useState<string | null>(null)
  const [copiedSelectedLessons, setCopiedSelectedLessons] = useState(false)

  // Teachers state
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [teachersLoading, setTeachersLoading] = useState(false)
  const [showTeacherForm, setShowTeacherForm] = useState(false)
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null)
  const [teacherFormData, setTeacherFormData] = useState({ firstname: '', lastname: '' })
  const [teacherFormErrors, setTeacherFormErrors] = useState<Record<string, string>>({})
  const [copiedTeacherLinkId, setCopiedTeacherLinkId] = useState<string | null>(null)
  const [rotatingTeacherLinkId, setRotatingTeacherLinkId] = useState<string | null>(null)

  const applyBookingsFilterValues = useCallback((next: BookingsFilterState) => {
    const { dateFrom, dateTo } = normalizeFilterDateRange(next.dateFrom, next.dateTo)
    const normalized: BookingsFilterState = {
      status: next.status,
      paymentStatus: next.paymentStatus,
      dateFrom,
      dateTo,
      sort: next.sort,
      search: next.search.trim(),
    }
    setBookingsDraft(normalized)
    setBookingsApplied(normalized)
    setBookingsPage(1)
    setBookingsApplyVersion((v) => v + 1)
  }, [])

  const handleApplyBookingsFilters = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault()
      applyBookingsFilterValues(bookingsDraft)
    },
    [applyBookingsFilterValues, bookingsDraft],
  )

  const handleResetBookingsFilters = useCallback(() => {
    applyBookingsFilterValues(DEFAULT_BOOKINGS_FILTERS)
  }, [applyBookingsFilterValues])

  const handleBookingsSearchChange = useCallback(
    (nextValue: string) => {
      setBookingsDraft((prev) => ({ ...prev, search: nextValue }))
      if (nextValue.trim() === '' && bookingsApplied.search !== '') {
        setBookingsApplied((prev) => ({ ...prev, search: '' }))
        setBookingsPage(1)
        setBookingsApplyVersion((v) => v + 1)
      }
    },
    [bookingsApplied.search],
  )

  const applyLessonsFilterValues = useCallback((next: LessonsFilterState) => {
    const { dateFrom, dateTo } = normalizeFilterDateRange(next.dateFrom, next.dateTo)
    const normalized: LessonsFilterState = {
      status: next.status,
      unassignedOnly: next.unassignedOnly,
      dateFrom,
      dateTo,
      sort: next.sort,
      search: next.search.trim(),
    }
    setLessonsDraft(normalized)
    setLessonsApplied(normalized)
    setLessonsPage(1)
    setLessonsApplyVersion((v) => v + 1)
  }, [])

  const handleApplyLessonsFilters = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault()
      applyLessonsFilterValues(lessonsDraft)
    },
    [applyLessonsFilterValues, lessonsDraft],
  )

  const handleResetLessonsFilters = useCallback(() => {
    applyLessonsFilterValues(DEFAULT_LESSONS_FILTERS)
  }, [applyLessonsFilterValues])

  const handleLessonsSearchChange = useCallback(
    (nextValue: string) => {
      setLessonsDraft((prev) => ({ ...prev, search: nextValue }))
      if (nextValue.trim() === '' && lessonsApplied.search !== '') {
        setLessonsApplied((prev) => ({ ...prev, search: '' }))
        setLessonsPage(1)
        setLessonsApplyVersion((v) => v + 1)
      }
    },
    [lessonsApplied.search],
  )

  const handleApplyCustomersSearch = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault()
      const normalized = customersSearchInput.trim()
      setCustomersSearchInput(normalized)
      setCustomersSearch(normalized)
      setCustomersPage(1)
      setCustomersApplyVersion((v) => v + 1)
    },
    [customersSearchInput],
  )

  const handleResetCustomersSearch = useCallback(() => {
    setCustomersSearchInput('')
    setCustomersSearch('')
    setCustomersPage(1)
    setCustomersApplyVersion((v) => v + 1)
  }, [])

  const handleCustomersSearchChange = useCallback(
    (nextValue: string) => {
      setCustomersSearchInput(nextValue)
      if (nextValue.trim() === '' && customersSearch !== '') {
        setCustomersSearch('')
        setCustomersPage(1)
        setCustomersApplyVersion((v) => v + 1)
      }
    },
    [customersSearch],
  )

  const handleApplyEquipmentFilter = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault()
      setEquipmentFilter(equipmentFilterDraft)
      setEquipmentPage(1)
      setEquipmentApplyVersion((v) => v + 1)
    },
    [equipmentFilterDraft],
  )

  const handleResetEquipmentFilter = useCallback(() => {
    setEquipmentFilterDraft('all')
    setEquipmentFilter('all')
    setEquipmentPage(1)
    setEquipmentApplyVersion((v) => v + 1)
  }, [])

  const handleApplyGuestsCalendarFilters = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault()
      const rawFrom = isValidFilterYmd(guestsCalendarDraft.dateFrom) ? guestsCalendarDraft.dateFrom : ''
      const rawTo = isValidFilterYmd(guestsCalendarDraft.dateTo) ? guestsCalendarDraft.dateTo : ''
      const normalizedRange =
        rawFrom || rawTo ? normalizeFilterDateRange(rawFrom || rawTo, rawTo || rawFrom) : { dateFrom: '', dateTo: '' }
      const next: GuestsCalendarFilterState = {
        year: guestsCalendarDraft.year,
        month: guestsCalendarDraft.month,
        dateFrom: normalizedRange.dateFrom,
        dateTo: normalizedRange.dateTo,
      }
      setGuestsCalendarDraft(next)
      setGuestsCalendarApplied(next)
      setGuestsCalendarSelectedDate(null)
      setGuestsCalendarDayDetails(null)
      setGuestsCalendarApplyVersion((v) => v + 1)
    },
    [guestsCalendarDraft],
  )

  const handleResetGuestsCalendarDates = useCallback(() => {
    const next: GuestsCalendarFilterState = {
      year: guestsCalendarDraft.year,
      month: guestsCalendarDraft.month,
      dateFrom: '',
      dateTo: '',
    }
    setGuestsCalendarDraft(next)
    setGuestsCalendarApplied(next)
    setGuestsCalendarSelectedDate(null)
    setGuestsCalendarDayDetails(null)
    setGuestsCalendarApplyVersion((v) => v + 1)
  }, [guestsCalendarDraft.year, guestsCalendarDraft.month])

  const openLessonInLessonsTab = useCallback(
    (bookingNumber: string) => {
      applyLessonsFilterValues({
        ...DEFAULT_LESSONS_FILTERS,
        search: bookingNumber,
      })
      setActiveTab('lessons')
    },
    [applyLessonsFilterValues],
  )

  // Helper functions
  const showError = useCallback((message: string) => {
    setError(message)
    setTimeout(() => setError(null), 5000)
  }, [])

  const showSuccess = useCallback((message: string) => {
    setSuccess(message)
    setTimeout(() => setSuccess(null), 3000)
  }, [])

  const copyTextToClipboard = useCallback(async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text)
        return true
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.focus()
      textarea.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(textarea)
      return ok
    } catch {
      return false
    }
  }, [])

  const handleCopyTeacherScheduleLink = useCallback(
    async (teacher: Teacher) => {
      if (!teacher.scheduleToken) return
      const fullUrl = `${window.location.origin}/${locale}/instructor/${teacher.scheduleToken}`
      try {
        await navigator.clipboard.writeText(fullUrl)
        setCopiedTeacherLinkId(teacher.id)
        showSuccess(t('teachers.linkCopied'))
        window.setTimeout(() => {
          setCopiedTeacherLinkId((prev) => (prev === teacher.id ? null : prev))
        }, 2000)
      } catch {
        showError('Failed to copy link')
      }
    },
    [locale, showError, showSuccess, t],
  )

  const handleResetTeacherScheduleLink = useCallback(
    async (teacher: Teacher) => {
      if (!confirm(t('teachers.resetLinkConfirm'))) return
      setRotatingTeacherLinkId(teacher.id)
      try {
        const res = await fetch(`/api/admin/teachers/${teacher.id}/schedule-link`, {
          method: 'POST',
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok || !json.scheduleToken) {
          throw new Error(json.message || 'Failed to reset schedule link')
        }
        setTeachers((prev) =>
          prev.map((item) =>
            item.id === teacher.id ? { ...item, scheduleToken: json.scheduleToken } : item,
          ),
        )
        showSuccess(t('teachers.resetLinkSuccess'))
      } catch (err) {
        showError(err instanceof Error ? err.message : 'Failed to reset schedule link')
      } finally {
        setRotatingTeacherLinkId(null)
      }
    },
    [showError, showSuccess, t],
  )

  const resetBookingForm = useCallback(() => {
    setBookingFormData(INITIAL_BOOKING_FORM)
    setBookingFormErrors({})
    setEditingBooking(null)
    setAdditionalGuests([])
    setEditableProductSpecs([])
  }, [])

  const handleBookingPhotoCountsChange = useCallback(
    (bookingId: string, counts: BookingPhotoCounts) => {
      setBookings((prev) => {
        const target = prev.find((b) => b.id === bookingId)
        if (!target || arePhotoCountsEqual(target.photoCounts, counts)) {
          return prev
        }
        return prev.map((b) => (b.id === bookingId ? { ...b, photoCounts: counts } : b))
      })
      setViewingBooking((prev) =>
        prev && prev.id === bookingId && !arePhotoCountsEqual(prev.photoCounts, counts)
          ? { ...prev, photoCounts: counts }
          : prev,
      )
      setDashboardData((prev) => {
        if (!prev?.todayWork && !prev?.tomorrowWork?.pickups) return prev
        const pickupMatch = prev.todayWork?.pickups.find((p) => p.id === bookingId)
        const returnMatch = prev.todayWork?.returns.find((r) => r.id === bookingId)
        const tomorrowPickupMatch = prev.tomorrowWork?.pickups?.find((p) => p.id === bookingId)
        const pickupChanged = Boolean(pickupMatch && !arePhotoCountsEqual(pickupMatch.photoCounts, counts))
        const returnChanged = Boolean(returnMatch && !arePhotoCountsEqual(returnMatch.photoCounts, counts))
        const tomorrowPickupChanged = Boolean(
          tomorrowPickupMatch && !arePhotoCountsEqual(tomorrowPickupMatch.photoCounts, counts),
        )
        if (!pickupChanged && !returnChanged && !tomorrowPickupChanged) {
          return prev
        }
        return {
          ...prev,
          todayWork: prev.todayWork
            ? {
                ...prev.todayWork,
                pickups: pickupChanged
                  ? prev.todayWork.pickups.map((p) =>
                      p.id === bookingId ? { ...p, photoCounts: counts } : p,
                    )
                  : prev.todayWork.pickups,
                returns: returnChanged
                  ? prev.todayWork.returns.map((r) =>
                      r.id === bookingId ? { ...r, photoCounts: counts } : r,
                    )
                  : prev.todayWork.returns,
              }
            : prev.todayWork,
          tomorrowWork:
            prev.tomorrowWork && tomorrowPickupChanged && prev.tomorrowWork.pickups
              ? {
                  ...prev.tomorrowWork,
                  pickups: prev.tomorrowWork.pickups.map((p) =>
                    p.id === bookingId ? { ...p, photoCounts: counts } : p,
                  ),
                }
              : prev.tomorrowWork,
        }
      })
    },
    [],
  )

  const handleBookingAgreementChange = useCallback(
    (bookingId: string, summary: AgreementSummary) => {
      setBookings((prev) => {
        const target = prev.find((b) => b.id === bookingId)
        if (!target || areAgreementSummariesEqual(target.agreement, summary)) {
          return prev
        }
        return prev.map((b) => (b.id === bookingId ? { ...b, agreement: summary } : b))
      })
      setViewingBooking((prev) =>
        prev && prev.id === bookingId && !areAgreementSummariesEqual(prev.agreement, summary)
          ? { ...prev, agreement: summary }
          : prev,
      )
      setDashboardData((prev) => {
        if (!prev?.todayWork && !prev?.tomorrowWork?.pickups) return prev
        const pickupMatch = prev.todayWork?.pickups.find((p) => p.id === bookingId)
        const returnMatch = prev.todayWork?.returns.find((r) => r.id === bookingId)
        const tomorrowPickupMatch = prev.tomorrowWork?.pickups?.find((p) => p.id === bookingId)
        const pickupChanged = Boolean(
          pickupMatch && !areAgreementSummariesEqual(pickupMatch.agreement, summary),
        )
        const returnChanged = Boolean(
          returnMatch && !areAgreementSummariesEqual(returnMatch.agreement, summary),
        )
        const tomorrowPickupChanged = Boolean(
          tomorrowPickupMatch && !areAgreementSummariesEqual(tomorrowPickupMatch.agreement, summary),
        )
        if (!pickupChanged && !returnChanged && !tomorrowPickupChanged) {
          return prev
        }
        return {
          ...prev,
          todayWork: prev.todayWork
            ? {
                ...prev.todayWork,
                pickups: pickupChanged
                  ? prev.todayWork.pickups.map((p) =>
                      p.id === bookingId ? { ...p, agreement: summary } : p,
                    )
                  : prev.todayWork.pickups,
                returns: returnChanged
                  ? prev.todayWork.returns.map((r) =>
                      r.id === bookingId ? { ...r, agreement: summary } : r,
                    )
                  : prev.todayWork.returns,
              }
            : prev.todayWork,
          tomorrowWork:
            prev.tomorrowWork && tomorrowPickupChanged && prev.tomorrowWork.pickups
              ? {
                  ...prev.tomorrowWork,
                  pickups: prev.tomorrowWork.pickups.map((p) =>
                    p.id === bookingId ? { ...p, agreement: summary } : p,
                  ),
                }
              : prev.tomorrowWork,
        }
      })
    },
    [],
  )

  const resetEquipmentForm = useCallback(() => {
    setEquipmentFormData(INITIAL_EQUIPMENT_FORM)
    setEquipmentFormErrors({})
    setEditingEquipment(null)
  }, [])

  // Auto-calculate price when product and dates change (create mode only)
  useEffect(() => {
    if (editingBooking) return
    if (bookingFormData.productId && bookingFormData.startDate && bookingFormData.endDate) {
      const product = availableProducts.find((p) => p.id === bookingFormData.productId)
      if (product) {
        const start = new Date(bookingFormData.startDate)
        const end = new Date(bookingFormData.endDate)
        if (end >= start) {
          const days = Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1
          const calculatedPrice = (product.price * days).toFixed(2)
          setBookingFormData((prev) => ({ ...prev, totalPrice: calculatedPrice }))
        }
      }
    }
  }, [editingBooking, bookingFormData.productId, bookingFormData.startDate, bookingFormData.endDate, availableProducts])

  // Fetch dashboard data
  const fetchOverview = useCallback(async (silent = false) => {
    try {
      if (!silent) setDashboardLoading(true)
      const response = await fetch('/api/admin/overview', { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load admin data')
      const json = await response.json()
      setDashboardData(json)
    } catch (err) {
      console.error(err)
      if (!silent) showError(err instanceof Error ? err.message : 'Failed to load dashboard data')
    } finally {
      if (!silent) setDashboardLoading(false)
    }
  }, [showError])

  useEffect(() => {
    if (activeTab === 'dashboard') {
      fetchOverview()
    }
  }, [activeTab, fetchOverview])

  // Fetch available products for booking form
  useEffect(() => {
    if (showBookingForm) {
      const fetchProducts = async () => {
        try {
          const response = await fetch('/api/admin/equipment?limit=200', { cache: 'no-store' })
          if (response.ok) {
            const json = await response.json()
            setAvailableProducts(json.products || [])
          }
        } catch (err) {
          console.error(err)
        }
      }
      fetchProducts()
    }
  }, [showBookingForm])

  // Fetch bookings
  // Each request gets an id so that a slow, outdated response (e.g. from before the
  // filter was re-applied) can never overwrite the results of a newer request.
  const bookingsRequestIdRef = useRef(0)

  const fetchBookings = useCallback(async () => {
    const requestId = ++bookingsRequestIdRef.current
    setBookingsLoading(true)
    try {
      const params = new URLSearchParams()
      params.set('special', 'exclude')
      if (bookingsApplied.status !== 'all') params.set('status', bookingsApplied.status)
      if (bookingsApplied.paymentStatus !== 'all') params.set('paymentStatus', bookingsApplied.paymentStatus)
      if (bookingsApplied.dateFrom && isValidFilterYmd(bookingsApplied.dateFrom)) {
        params.set('dateFrom', bookingsApplied.dateFrom)
      }
      if (bookingsApplied.dateTo && isValidFilterYmd(bookingsApplied.dateTo)) {
        params.set('dateTo', bookingsApplied.dateTo)
      }
      if (bookingsApplied.search.trim()) params.set('search', bookingsApplied.search.trim())
      params.set('sort', bookingsApplied.sort)
      params.set('page', String(bookingsPage))
      params.set('limit', String(BOOKINGS_PAGE_SIZE))
      const qs = params.toString()
      const url = `/api/admin/bookings${qs ? `?${qs}` : ''}`
      const response = await fetch(url, { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load bookings')
      const json = await response.json()
      if (requestId !== bookingsRequestIdRef.current) return
      setBookings(json.bookings || [])
      if (json.pagination) {
        setBookingsPagination(json.pagination)
        if (typeof json.pagination.page === 'number' && json.pagination.page !== bookingsPage) {
          setBookingsPage(json.pagination.page)
        }
      }
    } catch (err) {
      if (requestId !== bookingsRequestIdRef.current) return
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to load bookings')
    } finally {
      if (requestId === bookingsRequestIdRef.current) {
        setBookingsLoading(false)
      }
    }
  }, [bookingsApplied, bookingsPage, showError])

  useEffect(() => {
    if (activeTab === 'bookings') {
      fetchBookings()
    }
  }, [activeTab, fetchBookings, bookingsApplyVersion])

  // Fetch equipment
  const equipmentRequestIdRef = useRef(0)

  const fetchEquipment = useCallback(async () => {
    const requestId = ++equipmentRequestIdRef.current
    setEquipmentLoading(true)
    try {
      const params = new URLSearchParams()
      if (equipmentFilter !== 'all') params.set('type', equipmentFilter)
      params.set('page', String(equipmentPage))
      params.set('limit', '20')
      const response = await fetch(`/api/admin/equipment?${params.toString()}`, { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load equipment')
      const json = await response.json()
      if (requestId !== equipmentRequestIdRef.current) return
      setEquipment(json.products || [])
      if (json.pagination) {
        setEquipmentPagination(json.pagination)
        if (typeof json.pagination.page === 'number' && json.pagination.page !== equipmentPage) {
          setEquipmentPage(json.pagination.page)
        }
      }
    } catch (err) {
      if (requestId !== equipmentRequestIdRef.current) return
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to load equipment')
    } finally {
      if (requestId === equipmentRequestIdRef.current) {
        setEquipmentLoading(false)
      }
    }
  }, [equipmentFilter, equipmentPage, showError])

  useEffect(() => {
    if (activeTab === 'equipment') {
      fetchEquipment()
    }
  }, [activeTab, fetchEquipment, equipmentApplyVersion])

  // Fetch customers
  const customersRequestIdRef = useRef(0)

  const fetchCustomers = useCallback(async () => {
    const requestId = ++customersRequestIdRef.current
    setCustomersLoading(true)
    try {
      const params = new URLSearchParams()
      if (customersSearch.trim()) params.set('search', customersSearch.trim())
      params.set('page', String(customersPage))
      params.set('limit', '20')
      const qs = params.toString()
      const response = await fetch(`/api/admin/customers${qs ? `?${qs}` : ''}`, { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load customers')
      const json = await response.json()
      if (requestId !== customersRequestIdRef.current) return
      setCustomers(json.customers || [])
      if (json.pagination) {
        setCustomersPagination(json.pagination)
        if (typeof json.pagination.page === 'number' && json.pagination.page !== customersPage) {
          setCustomersPage(json.pagination.page)
        }
      }
    } catch (err) {
      if (requestId !== customersRequestIdRef.current) return
      console.error(err)
    } finally {
      if (requestId === customersRequestIdRef.current) {
        setCustomersLoading(false)
      }
    }
  }, [customersSearch, customersPage])

  useEffect(() => {
    if (activeTab === 'customers') {
      fetchCustomers()
    }
  }, [activeTab, fetchCustomers, customersApplyVersion])

  // Fetch reports
  useEffect(() => {
    if (activeTab === 'reports') {
      fetchReports()
    }
  }, [activeTab])

  // Fetch lessons
  const lessonsRequestIdRef = useRef(0)

  const fetchLessons = useCallback(async (silent = false) => {
    const requestId = ++lessonsRequestIdRef.current
    if (!silent) setLessonsLoading(true)
    try {
      const params = new URLSearchParams()
      if (lessonsApplied.status !== 'all') params.set('status', lessonsApplied.status)
      if (lessonsApplied.unassignedOnly) params.set('unassigned', 'true')
      if (lessonsApplied.dateFrom && isValidFilterYmd(lessonsApplied.dateFrom)) {
        params.set('dateFrom', lessonsApplied.dateFrom)
      }
      if (lessonsApplied.dateTo && isValidFilterYmd(lessonsApplied.dateTo)) {
        params.set('dateTo', lessonsApplied.dateTo)
      }
      if (lessonsApplied.search.trim()) params.set('search', lessonsApplied.search.trim())
      params.set('sort', lessonsApplied.sort)
      params.set('page', String(lessonsPage))
      params.set('limit', String(LESSONS_PAGE_SIZE))
      const qs = params.toString()
      const url = `/api/admin/lessons${qs ? `?${qs}` : ''}`
      const response = await fetch(url, { cache: 'no-store' })
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: 'Failed to load lessons' }))
        throw new Error(errorData.message || 'Failed to load lessons')
      }
      const json = await response.json()
      if (requestId !== lessonsRequestIdRef.current) return
      setLessons(json.lessons || [])
      if (json.pagination) {
        setLessonsPagination(json.pagination)
        if (typeof json.pagination.page === 'number' && json.pagination.page !== lessonsPage) {
          setLessonsPage(json.pagination.page)
        }
      }
    } catch (err) {
      if (requestId !== lessonsRequestIdRef.current) return
      console.error('Error fetching lessons:', err)
      showError(err instanceof Error ? err.message : 'Failed to load lessons')
    } finally {
      if (requestId === lessonsRequestIdRef.current) {
        setLessonsLoading(false)
      }
    }
  }, [lessonsApplied, lessonsPage, showError])

  const applyLessonPatchInPlace = useCallback(
    (
      lessonId: string,
      patch: Partial<Pick<Lesson, 'teacherIds' | 'teachers' | 'teacherId' | 'teacher' | 'teacherName' | 'status'>>,
      updatedDate?: string,
      sameDateCandidates?: LessonTimeCandidate[],
    ) => {
      setLessons((prev) =>
        prev.map((lesson) => {
          const updated = lesson.id === lessonId ? { ...lesson, ...patch } : lesson
          if (updatedDate && Array.isArray(sameDateCandidates) && updated.date === updatedDate) {
            const updatedTeacherIds =
              Array.isArray(updated.teacherIds)
                ? updated.teacherIds
                : Array.isArray(updated.teachers)
                  ? updated.teachers.map((item) => item.id)
                  : updated.teacherId
                    ? [updated.teacherId]
                    : []
            const { clashes, busyTeachers } = computeLessonClashesAndBusyTeachers(
              {
                ...updated,
                teacherIds: updatedTeacherIds,
                date: updatedDate,
              },
              sameDateCandidates,
            )
            return { ...updated, clashes, busyTeachers }
          }
          return updated
        }),
      )
    },
    [],
  )

  useEffect(() => {
    if (activeTab === 'lessons') {
      fetchLessons()
    }
  }, [activeTab, fetchLessons, lessonsApplyVersion])

  // Preserve the exact paginated sort order returned by the API
  const sortedBookings = bookings
  const sortedLessons = lessons

  const fetchTeachers = useCallback(async () => {
    setTeachersLoading(true)
    try {
      const response = await fetch('/api/admin/teachers', { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load teachers')
      const json = await response.json()
      setTeachers(json.teachers || [])
    } catch (err) {
      console.error('Error fetching teachers:', err)
      showError(err instanceof Error ? err.message : 'Failed to load teachers')
    } finally {
      setTeachersLoading(false)
    }
  }, [showError])

  useEffect(() => {
    if (activeTab === 'dashboard' || activeTab === 'teachers' || activeTab === 'lessons') {
      fetchTeachers()
    }
  }, [activeTab, fetchTeachers])

  // Fetch guests calendar (by month or by applied dateFrom/dateTo)
  const guestsCalendarRequestIdRef = useRef(0)

  const fetchGuestsCalendar = useCallback(async () => {
    const requestId = ++guestsCalendarRequestIdRef.current
    setGuestsCalendarLoading(true)
    try {
      const hasRange = Boolean(guestsCalendarApplied.dateFrom || guestsCalendarApplied.dateTo)
      const range = hasRange
        ? normalizeFilterDateRange(
            guestsCalendarApplied.dateFrom || guestsCalendarApplied.dateTo,
            guestsCalendarApplied.dateTo || guestsCalendarApplied.dateFrom,
          )
        : null
      const url = range && range.dateFrom && range.dateTo
        ? `/api/admin/guests-calendar?dateFrom=${range.dateFrom}&dateTo=${range.dateTo}`
        : `/api/admin/guests-calendar?year=${guestsCalendarApplied.year}&month=${guestsCalendarApplied.month}`
      const res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}))
        throw new Error(errJson.message || 'Failed to load guests calendar')
      }
      const json = await res.json()
      if (requestId !== guestsCalendarRequestIdRef.current) return
      setGuestsCalendarDates(json.dates || {})
    } catch (err) {
      if (requestId !== guestsCalendarRequestIdRef.current) return
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to load guests calendar')
      setGuestsCalendarDates({})
    } finally {
      if (requestId === guestsCalendarRequestIdRef.current) {
        setGuestsCalendarLoading(false)
      }
    }
  }, [showError, guestsCalendarApplied])

  const fetchGuestsCalendarDayDetails = useCallback(
    async (dateKey: string) => {
      setGuestsCalendarDayLoading(true)
      setGuestsCalendarSelectedDate(dateKey)
      try {
        const res = await fetch(`/api/admin/guests-calendar-day?date=${dateKey}`, { cache: 'no-store' })
        if (!res.ok) throw new Error('Failed to load guests details for day')
        const json = await res.json()
        setGuestsCalendarDayDetails({
          date: json.date,
          summary: json.summary,
          bookings: (json.bookings || []).map((b: any) => ({
            id: b.id,
            bookingNumber: b.bookingNumber,
            type: 'booking' as const,
            customer: b.customer,
            firstName: b.firstName,
            lastName: b.lastName,
            email: b.email,
            phoneNumber: b.phoneNumber,
            personalId: b.personalId,
            numberOfPeople: b.numberOfPeople ?? null,
            equipment: b.equipment,
            startDate: typeof b.startDate === 'string' ? b.startDate : new Date(b.startDate).toISOString(),
            endDate: typeof b.endDate === 'string' ? b.endDate : new Date(b.endDate).toISOString(),
            status: b.status,
            totalPrice: b.totalPrice,
          })),
          lessons: (json.lessons || []).map((l: any) => ({
            id: l.id,
            bookingNumber: l.bookingNumber,
            type: 'lesson' as const,
            customer: l.customer,
            firstName: l.firstName,
            lastName: l.lastName,
            email: l.email,
            phoneNumber: l.phoneNumber,
            personalId: l.personalId,
            numberOfPeople: l.numberOfPeople,
            duration: l.duration,
            lessonType: l.lessonType,
            level: l.level,
            language: l.language,
            teacherId: l.teacherId ?? null,
            teacherName: l.teacherName ?? null,
            description: l.description,
            date: typeof l.date === 'string' ? l.date : new Date(l.date).toISOString(),
            startTime: l.startTime,
            status: l.status,
            totalPrice: l.totalPrice,
          })),
        })
      } catch (err) {
        console.error(err)
        showError(err instanceof Error ? err.message : 'Failed to load guests details for day')
        setGuestsCalendarDayDetails(null)
      } finally {
        setGuestsCalendarDayLoading(false)
      }
    },
    [showError],
  )

  useEffect(() => {
    if (activeTab === 'guestsCalendar') {
      fetchGuestsCalendar()
    }
  }, [activeTab, fetchGuestsCalendar, guestsCalendarApplyVersion])

  const fetchAdminSettings = useCallback(async () => {
    setLessonsSettingLoading(true)
    setLessonsSettingError(null)
    try {
      const response = await fetch('/api/admin/settings', { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load settings')
      const json = await response.json()
      if (typeof json?.lessonsEnabled === 'boolean') {
        setLessonsEnabled(json.lessonsEnabled)
      }
      if (Array.isArray(json?.lessonBlockedDates)) {
        setLessonBlockedDates(json.lessonBlockedDates)
      }
      if (typeof json?.whatsappAutoRemindersEnabled === 'boolean') {
        setWhatsappAutoRemindersEnabled(json.whatsappAutoRemindersEnabled)
      }
      if (typeof json?.whatsappConfigured === 'boolean') {
        setWhatsappConfigured(json.whatsappConfigured)
      }
    } catch (err) {
      console.error('Failed to load admin settings', err)
      setLessonsSettingError(t('lessons.bookingToggle.updateError'))
    } finally {
      setLessonsSettingLoading(false)
    }
  }, [t])

  const handleToggleLessonsEnabled = async (nextEnabled: boolean) => {
    setLessonsSettingSaving(true)
    setLessonsSettingError(null)
    try {
      const response = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lessonsEnabled: nextEnabled }),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(json?.message || t('lessons.bookingToggle.updateError'))
      }
      if (typeof json?.lessonsEnabled === 'boolean') {
        setLessonsEnabled(json.lessonsEnabled)
      } else {
        setLessonsEnabled(nextEnabled)
      }
    } catch (err) {
      console.error('Failed to update lessonsEnabled setting', err)
      setLessonsSettingError(
        err instanceof Error ? err.message : t('lessons.bookingToggle.updateError'),
      )
    } finally {
      setLessonsSettingSaving(false)
    }
  }

  const handleUpdateLessonBlockedDates = async (nextDates: string[]) => {
    setLessonBlockedDatesSaving(true)
    setLessonBlockedDatesError(null)
    try {
      const response = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lessonBlockedDates: nextDates }),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(json?.message || t('lessons.blockedDates.saveError'))
      }
      setLessonBlockedDates(Array.isArray(json?.lessonBlockedDates) ? json.lessonBlockedDates : nextDates)
      showSuccess(t('lessons.blockedDates.saved'))
    } catch (err) {
      console.error('Failed to update lessonBlockedDates setting', err)
      setLessonBlockedDatesError(
        err instanceof Error ? err.message : t('lessons.blockedDates.saveError'),
      )
    } finally {
      setLessonBlockedDatesSaving(false)
    }
  }

  const handleToggleWhatsappReminders = async (nextEnabled: boolean) => {
    setWhatsappSettingSaving(true)
    setWhatsappSettingError(null)
    try {
      const response = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ whatsappAutoRemindersEnabled: nextEnabled }),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(json?.message || t('settings.whatsappReminders.updateError'))
      }
      if (typeof json?.whatsappAutoRemindersEnabled === 'boolean') {
        setWhatsappAutoRemindersEnabled(json.whatsappAutoRemindersEnabled)
      } else {
        setWhatsappAutoRemindersEnabled(nextEnabled)
      }
      if (typeof json?.whatsappConfigured === 'boolean') {
        setWhatsappConfigured(json.whatsappConfigured)
      }
    } catch (err) {
      console.error('Failed to update whatsappAutoRemindersEnabled setting', err)
      setWhatsappSettingError(
        err instanceof Error ? err.message : t('settings.whatsappReminders.updateError'),
      )
    } finally {
      setWhatsappSettingSaving(false)
    }
  }

  const handleRunWhatsappReminders = async (dryRun: boolean) => {
    setWhatsappRunLoading(dryRun ? 'dryRun' : 'live')
    setWhatsappSettingError(null)
    setWhatsappRunResult(null)
    try {
      const response = await fetch('/api/admin/whatsapp-reminders/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun }),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok && !json?.skippedReason) {
        throw new Error(json?.message || t('settings.whatsappReminders.runError'))
      }
      setWhatsappRunResult(json)
      if (!dryRun && (json?.counts?.sent ?? 0) > 0) {
        fetchOverview(true)
      }
    } catch (err) {
      console.error('Failed to run WhatsApp reminders', err)
      setWhatsappSettingError(
        err instanceof Error ? err.message : t('settings.whatsappReminders.runError'),
      )
    } finally {
      setWhatsappRunLoading(null)
    }
  }

  // Fetch lesson pricing & settings
  useEffect(() => {
    if (activeTab === 'lessonPricing') {
      fetchLessonPricing()
    }
    if (activeTab === 'prices') {
      fetchPrices()
    }
    if (activeTab === 'lessons' || activeTab === 'settings') {
      fetchAdminSettings()
    }
  }, [activeTab, fetchAdminSettings])

  const fetchLessonPricing = async () => {
    setLessonPricingLoading(true)
    try {
      const response = await fetch('/api/admin/lesson-pricing', { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load lesson pricing')
      const json = await response.json()
      setLessonPricing(json.items || [])
    } catch (err) {
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to load lesson pricing')
    } finally {
      setLessonPricingLoading(false)
    }
  }

  const fetchPrices = async () => {
    setPricesLoading(true)
    try {
      const response = await fetch('/api/admin/prices', { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load prices')
      const json = await response.json()
      setPrices(json.prices || [])
    } catch (err) {
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to load prices')
    } finally {
      setPricesLoading(false)
    }
  }

  const fetchReports = async () => {
    setReportsLoading(true)
    try {
      const response = await fetch('/api/admin/reports', { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load reports')
      const json = await response.json()
      setReports(json)
    } catch (err) {
      console.error(err)
    } finally {
      setReportsLoading(false)
    }
  }

  const playNotificationChime = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const playTone = (freq: number, startOffset: number, duration: number) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset)
        gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset)
        gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + startOffset + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(ctx.currentTime + startOffset)
        osc.stop(ctx.currentTime + startOffset + duration)
      }
      playTone(587.33, 0, 0.16)
      playTone(880, 0.14, 0.24)
      setTimeout(() => {
        ctx.close().catch(() => {})
      }, 600)
    } catch {
      // Autoplay or audio context may be blocked by browser policy
    }
  }, [])

  const fetchNotifications = useCallback(
    async (isPoll = false) => {
      try {
        const response = await fetch('/api/admin/notifications', { cache: 'no-store' })
        if (!response.ok) return
        const data = (await response.json()) as AdminNotificationData
        setNotifications(data)

        const latestId = data.latestPending?.id ?? null
        const prev = lastSeenPendingRef.current
        if (isPoll && prev.initialized) {
          const hasNewLatest = Boolean(latestId && latestId !== prev.id)
          const hasMorePending = data.pendingTotal > prev.count
          if ((hasNewLatest || hasMorePending) && data.latestPending) {
            setNewBookingBanner({
              bookingNumber: data.latestPending.bookingNumber,
              customer: data.latestPending.customer,
              type: data.latestPending.type,
              isSpecial: data.latestPending.isSpecial,
            })
            if (soundEnabledRef.current) {
              playNotificationChime()
            }
            if (activeTab === 'dashboard') {
              fetchOverview(true)
            } else if (activeTab === 'bookings') {
              fetchBookings()
            } else if (activeTab === 'lessons') {
              fetchLessons(true)
            }
          }
        }
        lastSeenPendingRef.current = {
          id: latestId,
          count: data.pendingTotal,
          initialized: true,
        }
      } catch (err) {
        console.error('Failed to poll notifications', err)
      }
    },
    [activeTab, fetchBookings, fetchLessons, fetchOverview, playNotificationChime],
  )

  useEffect(() => {
    fetchNotifications(false)
    const timer = setInterval(() => {
      fetchNotifications(true)
    }, 30000)
    return () => clearInterval(timer)
  }, [fetchNotifications])

  // Clear selection when filter/page changes
  useEffect(() => {
    setSelectedBookingIds(new Set())
    setSelectedBookingTypes({})
  }, [bookingsApplied, bookingsPage, bookingsApplyVersion])

  useEffect(() => {
    setSelectedLessonIds(new Set())
  }, [lessonsApplied, lessonsPage, lessonsApplyVersion])

  // Booking handlers
  const handleBookingStatusChange = async (id: string, newStatus: string, type?: string) => {
    try {
      const endpoint = type === 'lesson' ? `/api/admin/lessons/${id}` : `/api/admin/bookings/${id}`
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(json.message || 'Failed to update booking')
      if (json.emailSent === false && json.emailError) {
        showError(t('bookings.emailSendFailed', { reason: json.emailError }))
      } else if (json.emailSent === true) {
        showSuccess(`${t('bookings.updateSuccess')} — ${t('bookings.emailSentSuccess')}`)
      } else {
        showSuccess(t('bookings.updateSuccess'))
      }
      if (activeTab === 'bookings') fetchBookings()
      if (activeTab === 'dashboard') fetchOverview(true)
      fetchNotifications(false)
    } catch (err) {
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to update booking status')
    }
  }

  const handleBookingPaymentStatusChange = async (id: string, paymentStatus: 'PAID' | 'UNPAID') => {
    try {
      const response = await fetch(`/api/admin/bookings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentStatus }),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(json.message || 'Failed to update payment status')
      setBookings((prev) =>
        prev.map((b) => (b.id === id ? { ...b, paymentStatus } : b)),
      )
      setViewingBooking((prev) =>
        prev && prev.id === id ? { ...prev, paymentStatus } : prev,
      )
      setDashboardData((prev) => {
        if (!prev?.todayWork && !prev?.tomorrowWork?.pickups) return prev
        return {
          ...prev,
          todayWork: prev.todayWork
            ? {
                ...prev.todayWork,
                pickups: prev.todayWork.pickups.map((p) =>
                  p.id === id ? { ...p, paymentStatus } : p,
                ),
                returns: prev.todayWork.returns.map((r) =>
                  r.id === id ? { ...r, paymentStatus } : r,
                ),
              }
            : prev.todayWork,
          tomorrowWork:
            prev.tomorrowWork && prev.tomorrowWork.pickups
              ? {
                  ...prev.tomorrowWork,
                  pickups: prev.tomorrowWork.pickups.map((p) =>
                    p.id === id ? { ...p, paymentStatus } : p,
                  ),
                }
              : prev.tomorrowWork,
        }
      })
      showSuccess(t('bookings.paymentStatus.updateSuccess'))
    } catch (err) {
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to update payment status')
    }
  }

  const handleResendBookingEmail = async (booking: Booking) => {
    if (resendingEmail) return
    setResendingEmail(true)
    try {
      const endpoint =
        booking.type === 'lesson'
          ? `/api/admin/lessons/${booking.id}`
          : `/api/admin/bookings/${booking.id}`
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resendEmail: true }),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(json.message || 'Failed to send email')
      if (json.emailSent) {
        showSuccess(t('bookings.emailSentSuccess'))
      } else {
        showError(
          t('bookings.emailSendFailed', {
            reason: json.emailError || 'Email could not be delivered',
          }),
        )
      }
    } catch (err) {
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to send email')
    } finally {
      setResendingEmail(false)
    }
  }

  const handleDeleteBooking = async (id: string, type?: string) => {
    if (!confirm('Are you sure you want to delete this booking?')) return
    try {
      const endpoint = type === 'lesson' ? `/api/admin/lessons/${id}` : `/api/admin/bookings/${id}`
      const response = await fetch(endpoint, { method: 'DELETE' })
      if (!response.ok) throw new Error('Failed to delete booking')
      setSelectedBookingIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
      if (activeTab === 'bookings') fetchBookings()
      if (activeTab === 'dashboard') fetchOverview(true)
      fetchNotifications(false)
    } catch (err) {
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to delete booking')
    }
  }

  const handleBulkBookingsAction = async (
    action: 'status' | 'paymentStatus' | 'delete',
    statusOrPayment?: string,
  ) => {
    if (selectedBookingIds.size === 0 || bulkLoading) return
    if (
      action === 'delete' &&
      !confirm(t('bulk.deleteConfirmBookings', { count: selectedBookingIds.size }))
    ) {
      return
    }
    setBulkLoading(true)
    try {
      const items = Array.from(selectedBookingIds).map((id) => ({
        id,
        type:
          selectedBookingTypes[id] ||
          (bookings.find((b) => b.id === id)?.type === 'lesson' ? 'lesson' : 'booking'),
      }))
      const response = await fetch('/api/admin/bookings/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          action === 'paymentStatus'
            ? { action, paymentStatus: statusOrPayment, items }
            : { action, status: statusOrPayment, items },
        ),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(json.message || 'Bulk action failed')

      setSelectedBookingIds(new Set())
      setSelectedBookingTypes({})
      if (action === 'delete') {
        showSuccess(t('bulk.deletedSuccess', { count: json.deletedCount ?? items.length }))
      } else if ((statusOrPayment === 'CONFIRMED' || statusOrPayment === 'CANCELLED') && json.emailError) {
        showError(t('bookings.emailSendFailed', { reason: json.emailError }))
      } else {
        const baseMsg = t('bulk.updatedSuccess', { count: json.updatedCount ?? 0 })
        const skippedMsg =
          json.skippedCount && json.skippedCount > 0
            ? t('bulk.skippedLessons', { skipped: json.skippedCount })
            : ''
        showSuccess(`${baseMsg}${skippedMsg}`)
      }
      fetchBookings()
      if (activeTab === 'dashboard') fetchOverview(true)
      fetchNotifications(false)
    } catch (err) {
      console.error(err)
      showError(err instanceof Error ? err.message : 'Bulk action failed')
    } finally {
      setBulkLoading(false)
    }
  }

  // Lesson handlers
  const handleLessonStatusChange = async (id: string, newStatus: string) => {
    try {
      const response = await fetch(`/api/admin/lessons/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(json.message || 'Failed to update lesson')
      if (json.emailSent === false && json.emailError) {
        showError(t('bookings.emailSendFailed', { reason: json.emailError }))
      } else if (json.emailSent === true) {
        showSuccess(`${t('bookings.updateSuccess')} — ${t('bookings.emailSentSuccess')}`)
      } else {
        showSuccess(t('bookings.updateSuccess'))
      }
      if (lessonsApplied.status !== 'all' && lessonsApplied.status !== newStatus) {
        fetchLessons(true)
      } else {
        applyLessonPatchInPlace(
          id,
          { status: json.status ?? newStatus },
          json.date,
          json.sameDateCandidates,
        )
      }
      if (activeTab === 'dashboard') fetchOverview(true)
      fetchNotifications(false)
    } catch (err) {
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to update lesson status')
    }
  }

  const handleDeleteLesson = async (id: string) => {
    if (!confirm(t('lessons.deleteConfirm') || 'Are you sure you want to delete this lesson?')) return
    try {
      const response = await fetch(`/api/admin/lessons/${id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('Failed to delete lesson')
      setSelectedLessonIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
      fetchLessons()
      if (activeTab === 'dashboard') fetchOverview(true)
      fetchNotifications(false)
      showSuccess(t('lessons.deleteSuccess') || 'Lesson deleted successfully')
    } catch (err) {
      console.error(err)
      showError(err instanceof Error ? err.message : 'Failed to delete lesson')
    }
  }

  const handleBulkLessonsAction = async (action: 'status' | 'delete', status?: string) => {
    if (selectedLessonIds.size === 0 || bulkLoading) return
    if (
      action === 'delete' &&
      !confirm(t('bulk.deleteConfirmLessons', { count: selectedLessonIds.size }))
    ) {
      return
    }
    setBulkLoading(true)
    try {
      const ids = Array.from(selectedLessonIds)
      const response = await fetch('/api/admin/lessons/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, status, ids }),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(json.message || 'Bulk action failed')

      setSelectedLessonIds(new Set())
      if (action === 'delete') {
        showSuccess(t('bulk.deletedSuccess', { count: json.deletedCount ?? ids.length }))
      } else if ((status === 'CONFIRMED' || status === 'CANCELLED') && json.emailError) {
        showError(t('bookings.emailSendFailed', { reason: json.emailError }))
      } else {
        showSuccess(t('bulk.updatedSuccess', { count: json.updatedCount ?? ids.length }))
      }
      fetchLessons()
      if (activeTab === 'dashboard') fetchOverview(true)
      fetchNotifications(false)
    } catch (err) {
      console.error(err)
      showError(err instanceof Error ? err.message : 'Bulk action failed')
    } finally {
      setBulkLoading(false)
    }
  }

  // Equipment handlers
  const handleDeleteEquipment = async (id: string) => {
    if (!confirm('Are you sure you want to delete this equipment?')) return
    try {
      const response = await fetch(`/api/admin/equipment/${id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('Failed to delete equipment')
      fetchEquipment()
    } catch (err) {
      console.error(err)
      alert('Failed to delete equipment')
    }
  }

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await fetch('/api/admin/logout', { method: 'POST' })
      router.replace('/admin/login')
      router.refresh()
    } catch (err) {
      console.error('Failed to logout', err)
      showError(err instanceof Error ? err.message : 'Failed to logout')
    } finally {
      setLoggingOut(false)
    }
  }

  const handleEditBooking = (booking: Booking) => {
    setEditingBooking(booking)
    setBookingFormErrors({})
    setBookingFormData({
      firstName: booking.firstName || '',
      lastName: booking.lastName || '',
      email: booking.email || '',
      phoneNumber: booking.phoneNumber || '',
      personalId: booking.personalId || '',
      productId: booking.productIds?.[0] || booking.productId || '',
      numberOfPeople: booking.numberOfPeople || '',
      startTime: booking.startTime || '',
      duration: booking.duration != null ? String(booking.duration) : '',
      startDate: formatIsoToTbilisiYmd(booking.startDate),
      endDate: formatIsoToTbilisiYmd(booking.endDate),
      totalPrice: String(booking.totalPrice ?? ''),
      status: (Object.values(BookingStatus).includes(booking.status as BookingStatus)
        ? booking.status
        : BookingStatus.PENDING) as BookingStatus,
      paymentStatus: (booking.paymentStatus === PaymentStatus.PAID
        ? PaymentStatus.PAID
        : PaymentStatus.UNPAID) as PaymentStatus,
    })
    if (Array.isArray(booking.participants) && booking.participants.length > 1) {
      setAdditionalGuests(
        booking.participants.slice(1).map((g) => ({
          firstName: g.firstName || '',
          lastName: g.lastName || '',
          email: g.email || '',
          phoneNumber: g.phoneNumber || '',
          personalId: g.personalId || '',
        })),
      )
    } else {
      setAdditionalGuests([])
    }
    if (Array.isArray(booking.bookingProducts) && booking.bookingProducts.length > 0) {
      setEditableProductSpecs(
        booking.bookingProducts.map((bp) => {
          const qty = Math.max(1, bp.quantity || 1)
          return {
            productId: bp.productId,
            productType: bp.productType,
            quantity: qty,
            size: bp.size,
            standard: bp.standard,
            professional: bp.professional,
            description: bp.description,
            details: Array.from({ length: qty }, (_, idx) => ({ ...(bp.details?.[idx] || {}) })),
          }
        }),
      )
    } else {
      const ids = booking.productIds?.length ? booking.productIds : booking.productId ? [booking.productId] : []
      setEditableProductSpecs(
        ids
          .map((pid) => availableProducts.find((p) => p.id === pid))
          .filter((p): p is Product => Boolean(p))
          .map((p) => ({
            productId: p.id,
            productType: p.type,
            quantity: 1,
            size: p.size,
            standard: p.standard,
            professional: p.professional,
            description: p.description,
            details: [{}],
          })),
      )
    }
    setShowBookingForm(true)
  }

  // Form handlers
  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBookingFormErrors({})

    try {
      const validated = bookingSchema.parse(bookingFormData)
      if (!editingBooking && !validated.productId) {
        setBookingFormErrors({ productId: 'Equipment is required' })
        return
      }
      setSubmittingBooking(true)

      const fullParticipants: EditableGuest[] = [
        {
          firstName: validated.firstName.trim(),
          lastName: validated.lastName.trim(),
          email: validated.email.trim(),
          phoneNumber: validated.phoneNumber.trim(),
          personalId: validated.personalId.trim(),
        },
        ...additionalGuests
          .map((g) => ({
            firstName: g.firstName.trim(),
            lastName: g.lastName.trim(),
            email: g.email.trim(),
            phoneNumber: g.phoneNumber.trim(),
            personalId: g.personalId.trim(),
          }))
          .filter((g) => g.firstName || g.lastName || g.email || g.phoneNumber || g.personalId),
      ]

      if (editingBooking) {
        const existingFirstProductId = editingBooking.productIds?.[0] || editingBooking.productId || ''
        const payload: Record<string, unknown> = {
          firstName: validated.firstName,
          lastName: validated.lastName,
          email: validated.email,
          phoneNumber: validated.phoneNumber,
          personalId: validated.personalId,
          participants: fullParticipants,
          startDate: validated.startDate,
          endDate: validated.endDate,
          totalPrice: parseFloat(validated.totalPrice),
          status: validated.status,
          paymentStatus: validated.paymentStatus,
          numberOfPeople: validated.numberOfPeople || null,
          startTime: validated.startTime || null,
          duration: validated.duration ? parseInt(validated.duration, 10) || null : null,
        }
        if (
          validated.productId &&
          (editingBooking.productIds?.length ?? 0) <= 1 &&
          validated.productId !== existingFirstProductId
        ) {
          payload.productIds = [validated.productId]
        }
        if (editableProductSpecs.length > 0) {
          payload.productDetails = editableProductSpecs.map((item) => ({
            productId: item.productId,
            details: item.details,
          }))
        }

        const response = await fetch(`/api/admin/bookings/${editingBooking.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const json = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(json.message || 'Failed to update booking')
        }
        if (json.emailSent === false && json.emailError) {
          showError(t('bookings.emailSendFailed', { reason: json.emailError }))
        } else {
          showSuccess(t('bookings.updateSuccess'))
        }
      } else {
        const response = await fetch('/api/admin/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            firstName: validated.firstName,
            lastName: validated.lastName,
            email: validated.email,
            phoneNumber: validated.phoneNumber,
            personalId: validated.personalId,
            ...(fullParticipants.length > 1 ? { participants: fullParticipants } : {}),
            productIds: [validated.productId],
            ...(editableProductSpecs.length > 0
              ? {
                  productDetails: editableProductSpecs.map((item) => ({
                    productId: item.productId,
                    details: item.details,
                  })),
                }
              : {}),
            startDate: validated.startDate,
            endDate: validated.endDate,
            totalPrice: parseFloat(validated.totalPrice),
            status: validated.status,
            paymentStatus: validated.paymentStatus,
            numberOfPeople: validated.numberOfPeople || null,
            startTime: validated.startTime || null,
            duration: validated.duration ? parseInt(validated.duration, 10) || null : null,
            locale,
          }),
        })
        const createdJson = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(createdJson.message || 'Failed to create booking')
        }
        if (createdJson.emailSent === false && createdJson.emailError) {
          showError(t('bookings.emailSendFailed', { reason: createdJson.emailError }))
        } else {
          showSuccess(t('bookings.createSuccess'))
        }
      }

      setShowBookingForm(false)
      resetBookingForm()
      fetchBookings()
      if (activeTab === 'dashboard') {
        fetchOverview(true)
      }
      fetchNotifications(false)
    } catch (err) {
      if (err instanceof z.ZodError) {
        const errors: Record<string, string> = {}
        err.issues.forEach((issue) => {
          if (issue.path[0]) {
            errors[issue.path[0].toString()] = issue.message
          }
        })
        setBookingFormErrors(errors)
      } else {
        showError(err instanceof Error ? err.message : 'Failed to save booking')
      }
    } finally {
      setSubmittingBooking(false)
    }
  }

  const handleEquipmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setEquipmentFormErrors({})

    try {
      const validated = equipmentSchema.parse(equipmentFormData)
      setSubmittingEquipment(true)

      const url = editingEquipment 
        ? `/api/admin/equipment/${editingEquipment.id}`
        : '/api/admin/equipment'
      
      const method = editingEquipment ? 'PATCH' : 'POST'
      
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...validated,
          price: parseFloat(validated.price),
          stock:
            validated.stock && validated.stock.trim() !== ''
              ? Math.max(0, parseInt(validated.stock, 10))
              : null,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.message || `Failed to ${editingEquipment ? 'update' : 'create'} equipment`)
      }

      setShowEquipmentForm(false)
      setEditingEquipment(null)
      setEquipmentFormData(INITIAL_EQUIPMENT_FORM)
      fetchEquipment()
    } catch (err) {
      if (err instanceof z.ZodError) {
        const errors: Record<string, string> = {}
        err.issues.forEach((issue) => {
          if (issue.path[0]) {
            errors[issue.path[0].toString()] = issue.message
          }
        })
        setEquipmentFormErrors(errors)
      } else {
        showError(err instanceof Error ? err.message : `Failed to ${editingEquipment ? 'update' : 'create'} equipment`)
      }
    } finally {
      setSubmittingEquipment(false)
    }
  }

  const handleEditEquipment = (item: Product) => {
    setEditingEquipment(item)
    setEquipmentFormData({
      type: item.type as ProductType,
      price: item.price.toString(),
      size: item.size ? (item.size as ProductSize) : null,
      standard: item.standard || false,
      professional: item.professional || false,
      stock: item.stock !== null && item.stock !== undefined ? String(item.stock) : '',
      description: item.description || '',
    })
    setShowEquipmentForm(true)
  }

  // Lesson Pricing handlers
  const handleLessonPricingSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLessonPricingFormErrors({})

    try {
      const numberOfPeople = parseInt(lessonPricingFormData.numberOfPeople)
      const duration = parseInt(lessonPricingFormData.duration)
      const price = parseFloat(lessonPricingFormData.price)

      if (!numberOfPeople || numberOfPeople < 1 || numberOfPeople > 4) {
        setLessonPricingFormErrors({ numberOfPeople: 'Number of people must be between 1 and 4' })
        return
      }

      if (!duration || ![1, 2, 3].includes(duration)) {
        setLessonPricingFormErrors({ duration: 'Duration must be 1, 2, or 3 hours' })
        return
      }

      if (!price || price <= 0) {
        setLessonPricingFormErrors({ price: 'Price must be greater than 0' })
        return
      }

      const response = await fetch('/api/admin/lesson-pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numberOfPeople,
          duration,
          price,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.message || 'Failed to save lesson pricing')
      }

      setShowLessonPricingForm(false)
      setLessonPricingFormData({ numberOfPeople: '', duration: '', price: '' })
      setEditingLessonPricing(null)
      fetchLessonPricing()
      showSuccess('Lesson pricing saved successfully')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save lesson pricing')
    }
  }

  const handleEditLessonPricing = (item: { id: string; numberOfPeople: number; duration: number; price: number }) => {
    setEditingLessonPricing(item)
    setLessonPricingFormData({
      numberOfPeople: item.numberOfPeople.toString(),
      duration: item.duration.toString(),
      price: item.price.toString(),
    })
    setShowLessonPricingForm(true)
  }

  const handleDeleteLessonPricing = async (id: string) => {
    if (!confirm('Are you sure you want to delete this pricing?')) return
    try {
      const response = await fetch(`/api/admin/lesson-pricing/${id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('Failed to delete lesson pricing')
      fetchLessonPricing()
      showSuccess('Lesson pricing deleted successfully')
    } catch (err) {
      console.error(err)
      showError('Failed to delete lesson pricing')
    }
  }

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTeacherFormErrors({})
    const firstname = teacherFormData.firstname.trim()
    const lastname = teacherFormData.lastname.trim()
    if (!firstname || !lastname) {
      setTeacherFormErrors({
        firstname: !firstname ? (t('teachers.firstnameRequired') || 'First name is required') : '',
        lastname: !lastname ? (t('teachers.lastnameRequired') || 'Last name is required') : '',
      })
      return
    }
    try {
      if (editingTeacher) {
        const response = await fetch(`/api/admin/teachers/${editingTeacher.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ firstname, lastname }),
        })
        if (!response.ok) {
          const err = await response.json()
          throw new Error(err.message || 'Failed to update teacher')
        }
        showSuccess(t('teachers.updateSuccess') || 'Teacher updated successfully')
      } else {
        const response = await fetch('/api/admin/teachers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ firstname, lastname }),
        })
        if (!response.ok) {
          const err = await response.json()
          throw new Error(err.message || 'Failed to create teacher')
        }
        showSuccess(t('teachers.addSuccess') || 'Teacher added successfully')
      }
      setShowTeacherForm(false)
      setTeacherFormData({ firstname: '', lastname: '' })
      setEditingTeacher(null)
      fetchTeachers()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save teacher')
    }
  }

  const handleEditTeacher = (teacher: Teacher) => {
    setEditingTeacher(teacher)
    setTeacherFormData({ firstname: teacher.firstname, lastname: teacher.lastname })
    setShowTeacherForm(true)
  }

  const handleDeleteTeacher = async (id: string) => {
    if (!confirm(t('teachers.deleteConfirm') || 'Are you sure? Lessons linked to this teacher will have no instructor.')) return
    try {
      const response = await fetch(`/api/admin/teachers/${id}`, { method: 'DELETE' })
      if (!response.ok) {
        const err = await response.json()
        throw new Error(err.message || 'Failed to delete teacher')
      }
      showSuccess(t('teachers.deleteSuccess') || 'Teacher deleted')
      fetchTeachers()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to delete teacher')
    }
  }

  const getAssignedTeachersForLesson = (lesson: {
    teachers?: BasicTeacher[]
    teacherIds?: string[]
    teacher?: BasicTeacher | null
    teacherId?: string | null
  }): BasicTeacher[] => {
    if (Array.isArray(lesson.teachers)) {
      return lesson.teachers
    }
    if (Array.isArray(lesson.teacherIds)) {
      return lesson.teacherIds
        .map((id) => teachers.find((item) => item.id === id))
        .filter((item): item is BasicTeacher => Boolean(item))
        .map((item) => ({ id: item.id, firstname: item.firstname, lastname: item.lastname }))
    }
    if (lesson.teacher) {
      return [lesson.teacher]
    }
    if (lesson.teacherId) {
      const found = teachers.find((item) => item.id === lesson.teacherId)
      return found
        ? [{ id: found.id, firstname: found.firstname, lastname: found.lastname }]
        : []
    }
    return []
  }

  const handleLessonTeachersChange = async (
    lessonId: string,
    teacherIds: string[],
    forceAssign = false,
  ) => {
    setUpdatingLessonTeacherIds((prev) => {
      const next = new Set(prev)
      next.add(lessonId)
      return next
    })
    try {
      const response = await fetch(`/api/admin/lessons/${lessonId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teacherIds, forceAssign }),
      })
      const json = await response.json().catch(() => ({}))
      if (response.status === 409 && json.code === 'TEACHER_CLASH') {
        const namesFromApi = Array.isArray(json.clashingTeacherNames)
          ? json.clashingTeacherNames.filter(Boolean).join(', ')
          : ''
        const idsFromApi = Array.isArray(json.clashingTeacherIds)
          ? json.clashingTeacherIds
          : []
        const resolvedNames =
          namesFromApi ||
          idsFromApi
            .map((tid: string) => {
              const teacherObj = teachers.find((item) => item.id === tid)
              return teacherObj ? `${teacherObj.firstname} ${teacherObj.lastname}`.trim() : ''
            })
            .filter(Boolean)
            .join(', ')
        setTeacherClashModal({
          lessonId,
          pendingTeacherIds: teacherIds,
          teacherName: resolvedNames,
          clashes: Array.isArray(json.clashes) ? json.clashes : [],
        })
        return
      }
      if (!response.ok) {
        throw new Error(json.message || 'Failed to update instructor')
      }
      setTeacherClashModal(null)
      applyLessonPatchInPlace(
        lessonId,
        {
          teacherIds: Array.isArray(json.teacherIds) ? json.teacherIds : [],
          teachers: Array.isArray(json.teachers) ? json.teachers : [],
          teacherId: json.teacherId ?? null,
          teacher: json.teacher ?? null,
          teacherName: json.teacherName ?? null,
        },
        json.date,
        json.sameDateCandidates,
      )
      showSuccess(t('lessons.instructorUpdated') || 'Instructor updated')
      if (lessonsApplied.unassignedOnly && teacherIds.length > 0 && activeTab === 'lessons') {
        fetchLessons(true)
      }
      if (activeTab === 'dashboard') fetchOverview(true)
      fetchNotifications(false)
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update instructor')
    } finally {
      setUpdatingLessonTeacherIds((prev) => {
        const next = new Set(prev)
        next.delete(lessonId)
        return next
      })
    }
  }

  const handlePricesSubmit = async (updatedPrices: Array<{ itemKey: string; type: string; includes: string; price: string }>) => {
    setSubmittingPrices(true)
    try {
      const response = await fetch('/api/admin/prices', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prices: updatedPrices }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.message || 'Failed to save prices')
      }

      setEditingPrices({})
      fetchPrices()
      showSuccess('Prices saved successfully')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save prices')
    } finally {
      setSubmittingPrices(false)
    }
  }

  const formatCurrency = (amount: number) => formatGelCurrency(amount)

  const formatDate = (value: string | null) => {
    if (!value) return '—'

    // If we get a date-only string (YYYY-MM-DD) from the API, format it using UTC Date to avoid timezone shifts.
    // The API returns dates as YYYY-MM-DD (from toISOString().split('T')[0]), which represents
    // a pure calendar date. We create a UTC Date and format it with UTC timezone to preserve the date.
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [year, month, day] = value.split('-').map(Number)
      // Create Date using UTC components to avoid timezone conversion
      const date = new Date(Date.UTC(year, month - 1, day))
      // Format with UTC timezone to preserve the date exactly
      return new Intl.DateTimeFormat(locale || undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(date)
    }

    // For rental timestamps, format in Asia/Tbilisi so displayed dates match the server filter
    const date = new Date(value)
    return new Intl.DateTimeFormat(locale || undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'Asia/Tbilisi',
    }).format(date)
  }

  const statusBadgeClass = (status: string) => {
    if (status === 'CONFIRMED') return 'bg-[#08964c] text-white'
    if (status === 'PICKED_UP') return 'bg-sky-600 text-white'
    if (status === 'RETURNED') return 'bg-teal-600 text-white'
    if (status === 'COMPLETED') return 'bg-emerald-100 text-emerald-900'
    if (status === 'PENDING') return 'bg-amber-500 text-white'
    if (status === 'NO_SHOW') return 'bg-slate-200 text-slate-800'
    if (status === 'CANCELLED') return 'bg-red-100 text-red-800'
    return 'bg-gray-100 text-gray-800'
  }

  const paymentStatusBadgeClass = (paymentStatus?: string | null) => {
    if (paymentStatus === 'PAID') return 'bg-[#08964c] text-white text-[16px] font-semibold'
    return 'bg-red-600 text-white text-[16px] font-semibold'
  }

  const menuItems = [
    { id: 'dashboard', labelKey: 'menu.dashboard' },
    { id: 'bookings', labelKey: 'menu.bookings' },
    { id: 'directVisitors', labelKey: 'menu.directVisitors' },
    { id: 'guestsCalendar', labelKey: 'menu.guestsCalendar' },
    { id: 'lessons', labelKey: 'menu.lessons' },
    { id: 'specials', labelKey: 'menu.specials' },
    { id: 'teachers', labelKey: 'menu.teachers' },
    { id: 'equipment', labelKey: 'menu.equipment' },
    { id: 'customers', labelKey: 'menu.customers' },
    { id: 'lessonPricing', labelKey: 'menu.lessonPricing' },
    { id: 'prices', labelKey: 'menu.prices' },
    { id: 'settings', labelKey: 'menu.settings' },
  ]

  const renderDashboard = () => {
    const allTimeStats = [
      { labelKey: 'stats.totalBookings', value: dashboardData?.stats.totalBookings ?? 0 },
      { labelKey: 'stats.activeRentals', value: dashboardData?.stats.activeRentals ?? 0 },
      {
        labelKey: 'stats.revenue',
        value:
          dashboardData?.stats.totalRevenue !== undefined
            ? formatCurrency(dashboardData.stats.totalRevenue)
            : formatCurrency(0),
      },
      { labelKey: 'stats.equipment', value: dashboardData?.stats.totalProducts ?? 0 },
    ]

    const alerts = dashboardData?.alerts ?? {
      pendingBookings: notifications?.pendingBookings ?? 0,
      pendingLessons: notifications?.pendingLessons ?? 0,
      overdueReturns: notifications?.overdueReturns ?? 0,
      unassignedLessons: notifications?.unassignedLessons ?? 0,
      unpaidTodayPickups: 0,
    }
    const hasAlerts =
      alerts.pendingBookings > 0 ||
      alerts.pendingLessons > 0 ||
      alerts.overdueReturns > 0 ||
      alerts.unassignedLessons > 0 ||
      (alerts.unpaidTodayPickups ?? 0) > 0

    const pickups = dashboardData?.todayWork?.pickups ?? []
    const tomorrowPickups = dashboardData?.tomorrowWork?.pickups ?? []
    const activePickups = pickupsDayTab === 'today' ? pickups : tomorrowPickups
    const activePrepSummary =
      pickupsDayTab === 'today'
        ? (dashboardData?.todayWork?.prepSummary ?? [])
        : (dashboardData?.tomorrowWork?.prepSummary ?? [])
    const activePickupsDate =
      pickupsDayTab === 'today' ? dashboardData?.todayWork?.date : dashboardData?.tomorrowWork?.date
    const totalPrepCount = activePrepSummary.reduce((sum, item) => sum + item.totalQuantity, 0)
    const returns = dashboardData?.todayWork?.returns ?? []
    const todayLessons = dashboardData?.todayWork?.lessons ?? []
    const tomorrowLessons = dashboardData?.tomorrowWork?.lessons ?? []
    const recentBookings = dashboardData?.bookings ?? []

    const formatProductTypeLabel = (productType: string): string => {
      const key = `equipment.types.${productType}`
      if (t.has(key)) return t(key)
      return productType.replace(/_/g, ' ')
    }

    const handleCopyLessonsSchedule = async (
      dayKey: 'today' | 'tomorrow',
      title: string,
      dateYmd: string | undefined,
      items: TodayLessonItem[],
    ) => {
      const unassignedLabel = t('dashboard.unassigned')
      const groups = new Map<string, TodayLessonItem[]>()
      for (const item of items) {
        const assigned = getAssignedTeachersForLesson(item)
        const groupNames =
          assigned.length > 0
            ? assigned.map((teacher) => `${teacher.firstname} ${teacher.lastname}`.trim()).filter(Boolean)
            : item.teacherName
              ? item.teacherName.split(',').map((name) => name.trim()).filter(Boolean)
              : [unassignedLabel]
        const uniqueGroups = groupNames.length > 0 ? Array.from(new Set(groupNames)) : [unassignedLabel]
        for (const groupName of uniqueGroups) {
          const list = groups.get(groupName) ?? []
          list.push(item)
          groups.set(groupName, list)
        }
      }
      const sortedGroupNames = Array.from(groups.keys()).sort((a, b) => {
        if (a === unassignedLabel) return 1
        if (b === unassignedLabel) return -1
        return a.localeCompare(b)
      })
      const lines: string[] = [`📅 ${title}${dateYmd ? ` (${dateYmd})` : ''} — ${items.length}`]
      for (const groupName of sortedGroupNames) {
        const groupItems = groups.get(groupName) ?? []
        lines.push('')
        lines.push(`*${groupName}*`)
        for (const item of groupItems) {
          const typeLabel = item.lessonType === 'SKI' ? t('lessons.type.ski') : t('lessons.type.snowboard')
          const levelLabel = t(`lessons.level.${item.level.toLowerCase()}`)
          const langLabel = t(`lessons.language.${item.language.toLowerCase()}`)
          const peopleLabel = item.numberOfPeople === 1 ? t('lessons.person') : t('lessons.people')
          const phonePart = item.phoneNumber ? ` (${item.phoneNumber})` : ''
          lines.push(
            `• ${item.startTime}–${item.endTime} | ${typeLabel} · ${levelLabel} · ${langLabel} · ${item.numberOfPeople} ${peopleLabel} | ${item.customer}${phonePart} [${item.bookingNumber}]`,
          )
        }
      }
      const ok = await copyTextToClipboard(lines.join('\n'))
      if (ok) {
        setCopiedSchedule(dayKey)
        showSuccess(t('dashboard.copied'))
        setTimeout(() => {
          setCopiedSchedule((prev) => (prev === dayKey ? null : prev))
        }, 2000)
      } else {
        showError('Failed to copy schedule')
      }
    }

    const handleCopyPrepList = async (
      title: string,
      dateYmd: string | undefined,
      prepItems: GearPrepSummaryItem[],
    ) => {
      const lines: string[] = [`🎿 ${title}${dateYmd ? ` (${dateYmd})` : ''}`]
      for (const item of prepItems) {
        const specsPart = item.specs.length > 0 ? `: ${item.specs.join(', ')}` : ''
        lines.push(`• ${formatProductTypeLabel(item.productType)} ×${item.totalQuantity}${specsPart}`)
      }
      const ok = await copyTextToClipboard(lines.join('\n'))
      if (ok) {
        setCopiedPrepList(true)
        showSuccess(t('dashboard.copied'))
        setTimeout(() => setCopiedPrepList(false), 2000)
      } else {
        showError('Failed to copy prep list')
      }
    }

    const renderLessonsCard = (
      dayKey: 'today' | 'tomorrow',
      title: string,
      dateYmd: string | undefined,
      items: TodayLessonItem[],
      emptyText: string,
    ) => (
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-5 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-gray-100">
          <h2 className="text-sm md:text-base font-bold text-black">{title}</h2>
          <div className="flex items-center gap-1.5">
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => handleCopyLessonsSchedule(dayKey, title, dateYmd, items)}
                className="px-2 py-0.5 rounded-md text-[11px] font-semibold border border-gray-300 bg-white text-gray-700 hover:bg-gray-100 transition-colors whitespace-nowrap"
              >
                {copiedSchedule === dayKey ? `✓ ${t('dashboard.copied')}` : t('dashboard.copySchedule')}
              </button>
            )}
            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-[#08964c]">
              {items.length}
            </span>
          </div>
        </div>
        {dashboardLoading ? (
          <div className="text-sm text-gray-500 py-4">{t('lessons.loading')}</div>
        ) : items.length === 0 ? (
          <div className="text-sm text-gray-500 py-4">{emptyText}</div>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
            {items.map((item) => {
              const hasClashes = Boolean(item.clashes && item.clashes.length > 0)
              const assignedTeachers = getAssignedTeachersForLesson(item)
              const isUnassigned = assignedTeachers.length === 0
              const waHref = buildWhatsAppUrl(
                item.phoneNumber,
                buildLessonReminderMessage({
                  locale: normalizeWhatsAppLocale(item.language),
                  customerName: item.customer,
                  dateYmd,
                  startTime: item.startTime,
                  endTime: item.endTime,
                  lessonType: item.lessonType,
                  teacherName: formatTeacherNames(assignedTeachers) ?? item.teacherName,
                  bookingNumber: item.bookingNumber,
                }),
              )
              return (
                <div
                  key={item.id}
                  className={`border rounded-lg p-3 ${
                    hasClashes
                      ? 'border-red-300 bg-red-50/50'
                      : 'border-gray-200 bg-gray-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openLessonInLessonsTab(item.bookingNumber)}
                        className="inline-block font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200 hover:underline"
                      >
                        {item.bookingNumber}
                      </button>
                      <span className="text-xs font-semibold text-gray-800">
                        {item.startTime}–{item.endTime}
                      </span>
                    </div>
                    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${statusBadgeClass(item.status)}`}>
                      {t(`lessons.status.${item.status.toLowerCase()}`)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-sm text-black">{item.customer}</div>
                    <span className="text-xs font-bold text-black">{formatCurrency(item.totalPrice)}</span>
                  </div>
                  {item.phoneNumber && (
                    <div className="flex items-center flex-wrap gap-2 mt-0.5">
                      <a href={`tel:${item.phoneNumber}`} className="text-xs text-[#08964c] hover:underline">
                        {item.phoneNumber}
                      </a>
                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-[#08964c] border border-emerald-200 hover:bg-emerald-100 transition-colors"
                        >
                          {t('dashboard.whatsapp')}
                        </a>
                      )}
                      {item.whatsappReminderSentAt && (
                        <span
                          title={new Date(item.whatsappReminderSentAt).toLocaleString()}
                          className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-[#08964c]"
                        >
                          ✓ {t('dashboard.reminded')}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="text-xs text-gray-600 mt-1">
                    {item.lessonType === 'SKI' ? t('lessons.type.ski') : t('lessons.type.snowboard')} ·{' '}
                    {t(`lessons.level.${item.level.toLowerCase()}`)} ·{' '}
                    {t(`lessons.language.${item.language.toLowerCase()}`)} ·{' '}
                    {item.numberOfPeople} {item.numberOfPeople === 1 ? t('lessons.person') : t('lessons.people')}
                  </div>
                  <div className="mt-2">
                    <LessonInstructorsSelector
                      assignedTeachers={assignedTeachers}
                      allTeachers={teachers}
                      busyTeachers={item.busyTeachers}
                      clashes={item.clashes}
                      isUnassigned={isUnassigned}
                      disabled={updatingLessonTeacherIds.has(item.id)}
                      onChange={(nextTeacherIds) =>
                        handleLessonTeachersChange(item.id, nextTeacherIds)
                      }
                    />
                    {hasClashes && (
                      <div className="mt-1.5 px-2 py-1 rounded bg-red-50 border border-red-200 text-[11px] font-medium text-red-700">
                        ⚠{' '}
                        {t('lessons.clash.warningBanner', {
                          items: item.clashes!
                            .map((c) => `${c.bookingNumber || c.customer} (${c.startTime}–${c.endTime})`)
                            .join(', '),
                        })}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-end gap-1.5 mt-2 pt-2 border-t border-gray-200">
                    {item.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => handleLessonStatusChange(item.id, 'CONFIRMED')}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] transition-colors"
                      >
                        {t('dashboard.confirm')}
                      </button>
                    )}
                    {item.status === 'CONFIRMED' && (
                      <button
                        type="button"
                        onClick={() => handleLessonStatusChange(item.id, 'COMPLETED')}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 transition-colors"
                      >
                        {t('dashboard.markCompleted')}
                      </button>
                    )}
                    {item.status === 'COMPLETED' && (
                      <span className="text-xs font-medium text-[#08964c]">✓ {t('dashboard.completedDone')}</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )

    return (
      <>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6 md:mb-8">
          <div>
            <h1 className="text-xl md:text-2xl lg:text-3xl font-bold text-gray-900 mb-1">{t('dashboard.title')}</h1>
            <p className="text-sm md:text-base text-gray-600">{t('dashboard.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDirectVisitorAutoOpenAdd(true)
                setActiveTab('directVisitors')
              }}
              className="px-3.5 py-2 rounded-lg text-xs md:text-sm font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] transition-colors whitespace-nowrap"
            >
              {t('dashboard.quickAddDirectVisitor')}
            </button>
            <button
              type="button"
              onClick={() => {
                resetBookingForm()
                setActiveTab('bookings')
                setShowBookingForm(true)
              }}
              className="px-3.5 py-2 rounded-lg text-xs md:text-sm font-semibold bg-white border border-[#08964c] text-[#08964c] hover:bg-emerald-50 transition-colors whitespace-nowrap"
            >
              {t('dashboard.quickAddBooking')}
            </button>
            <a
              href={`/${locale}/lessons`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-lg text-xs md:text-sm font-semibold bg-white border border-gray-300 text-gray-800 hover:bg-gray-100 transition-colors whitespace-nowrap"
            >
              {t('dashboard.quickAddLesson')}
            </a>
          </div>
        </div>

        {/* Attention Needed Strip */}
        {hasAlerts && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 md:p-4 mb-6 flex flex-wrap items-center gap-2 md:gap-3">
            <span className="text-xs md:text-sm font-semibold text-amber-900 mr-1">
              {t('alerts.attentionNeeded')}:
            </span>
            {alerts.pendingBookings > 0 && (
              <button
                type="button"
                onClick={() => {
                  applyBookingsFilterValues({
                    ...DEFAULT_BOOKINGS_FILTERS,
                    status: 'PENDING',
                  })
                  setActiveTab('bookings')
                }}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-500 text-white hover:bg-amber-600 transition-colors"
              >
                {t('alerts.pendingBookings', { count: alerts.pendingBookings })}
              </button>
            )}
            {alerts.pendingLessons > 0 && (
              <button
                type="button"
                onClick={() => {
                  applyLessonsFilterValues({
                    ...DEFAULT_LESSONS_FILTERS,
                    status: 'PENDING',
                  })
                  setActiveTab('lessons')
                }}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-500 text-white hover:bg-amber-600 transition-colors"
              >
                {t('alerts.pendingLessons', { count: alerts.pendingLessons })}
              </button>
            )}
            {alerts.overdueReturns > 0 && (
              <button
                type="button"
                onClick={() => {
                  applyBookingsFilterValues({
                    ...DEFAULT_BOOKINGS_FILTERS,
                    status: 'PICKED_UP',
                  })
                  setActiveTab('bookings')
                }}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors"
              >
                {t('alerts.overdueReturns', { count: alerts.overdueReturns })}
              </button>
            )}
            {(alerts.unpaidTodayPickups ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => {
                  applyBookingsFilterValues({
                    ...DEFAULT_BOOKINGS_FILTERS,
                    paymentStatus: 'UNPAID',
                    dateFrom: getTbilisiDateYmd(0),
                    dateTo: getTbilisiDateYmd(0),
                  })
                  setActiveTab('bookings')
                }}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-orange-500 text-white hover:bg-orange-600 transition-colors"
              >
                {t('alerts.unpaidTodayPickups', { count: alerts.unpaidTodayPickups ?? 0 })}
              </button>
            )}
            {alerts.unassignedLessons > 0 && (
              <button
                type="button"
                onClick={() => {
                  applyLessonsFilterValues({
                    ...DEFAULT_LESSONS_FILTERS,
                    unassignedOnly: true,
                    dateFrom: getTbilisiDateYmd(0),
                  })
                  setActiveTab('lessons')
                }}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-white border border-amber-400 text-amber-900 hover:bg-amber-100 transition-colors"
              >
                {t('alerts.unassignedLessons', { count: alerts.unassignedLessons })}
              </button>
            )}
          </div>
        )}

        {/* Today's Primary KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 mb-6">
          <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-100 hover:shadow-md transition-shadow">
            <div className="text-sm text-gray-600 mb-2">{t('stats.todayGuests')}</div>
            <div className="text-2xl font-bold text-black">
              {dashboardLoading ? '—' : (dashboardData?.stats.todayGuests ?? 0)}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              {t('dashboard.tomorrowLabel')}:{' '}
              <span className="font-semibold text-black">
                {dashboardLoading ? '—' : (dashboardData?.stats.tomorrowGuests ?? 0)}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-100 hover:shadow-md transition-shadow">
            <div className="text-sm text-gray-600 mb-2">{t('dashboard.todayPickups')}</div>
            <div className="text-2xl font-bold text-[#08964c]">
              {dashboardLoading ? '—' : (dashboardData?.stats.todayPickupsCount ?? 0)}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              {t('dashboard.todayLessons')}:{' '}
              <span className="font-semibold text-black">
                {dashboardLoading ? '—' : (dashboardData?.stats.todayLessonsCount ?? 0)}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-100 hover:shadow-md transition-shadow">
            <div className="text-sm text-gray-600 mb-2">{t('dashboard.todayReturns')}</div>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-bold text-black">
                {dashboardLoading ? '—' : (dashboardData?.stats.todayReturnsCount ?? 0)}
              </span>
              {!dashboardLoading && alerts.overdueReturns > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                  {alerts.overdueReturns} {t('dashboard.overdue')}
                </span>
              )}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              {t('stats.activeRentals')}:{' '}
              <span className="font-semibold text-black">
                {dashboardLoading ? '—' : (dashboardData?.stats.activeRentals ?? 0)}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-100 hover:shadow-md transition-shadow">
            <div className="text-sm text-gray-600 mb-2">{t('dashboard.todayRevenue')}</div>
            <div className="text-2xl font-bold text-[#08964c]">
              {dashboardLoading ? '—' : formatCurrency(dashboardData?.stats.todayRevenue ?? 0)}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              {t('dashboard.weekRevenue')}:{' '}
              <span className="font-semibold text-black">
                {dashboardLoading ? '—' : formatCurrency(dashboardData?.stats.weekRevenue ?? 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Website vs Direct Visitors Statistics */}
        <div className="mb-6">
          <VisitorSourceStatsCard
            defaultRange="month"
            onOpenDirectVisitors={() => setActiveTab('directVisitors')}
          />
        </div>

        {/* Today's Operational Queues */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 md:gap-6 mb-6">
          {/* Today's & Tomorrow's Pickups */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100">
              <h2 className="text-sm md:text-base font-bold text-black">
                {pickupsDayTab === 'today' ? t('dashboard.todayPickups') : t('dashboard.tomorrowPickups')}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-[#08964c]">
                {activePickups.length}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
              <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setPickupsDayTab('today')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    pickupsDayTab === 'today'
                      ? 'bg-white text-[#08964c] shadow-sm'
                      : 'text-gray-600 hover:text-black'
                  }`}
                >
                  {t('dashboard.todayTab')} ({pickups.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPickupsDayTab('tomorrow')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    pickupsDayTab === 'tomorrow'
                      ? 'bg-white text-[#08964c] shadow-sm'
                      : 'text-gray-600 hover:text-black'
                  }`}
                >
                  {t('dashboard.tomorrowTab')} ({tomorrowPickups.length})
                </button>
              </div>
              {activePrepSummary.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPrepSummary((prev) => !prev)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap ${
                    showPrepSummary
                      ? 'border-[#08964c] bg-emerald-50 text-[#08964c]'
                      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  🎿 {t('dashboard.gearPrep')} ({totalPrepCount})
                </button>
              )}
            </div>
            {showPrepSummary && activePrepSummary.length > 0 && (
              <div className="mb-3 p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-emerald-950">{t('dashboard.gearPrepTitle')}</div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyPrepList(
                        pickupsDayTab === 'today' ? t('dashboard.todayPickups') : t('dashboard.tomorrowPickups'),
                        activePickupsDate,
                        activePrepSummary,
                      )
                    }
                    className="px-2 py-0.5 rounded text-[11px] font-semibold bg-white border border-emerald-300 text-[#08964c] hover:bg-emerald-100 transition-colors"
                  >
                    {copiedPrepList ? `✓ ${t('dashboard.copied')}` : t('dashboard.copyPrepList')}
                  </button>
                </div>
                <div className="space-y-1.5">
                  {activePrepSummary.map((row) => (
                    <div key={row.productType} className="text-xs text-gray-800">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold">{formatProductTypeLabel(row.productType)}</span>
                        <span className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 text-[11px] font-bold text-[#08964c]">
                          ×{row.totalQuantity}
                        </span>
                      </div>
                      {row.specs.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {row.specs.map((spec, idx) => (
                            <span
                              key={idx}
                              className="px-1.5 py-0.5 rounded bg-white/90 border border-emerald-100 text-[11px] text-gray-700"
                            >
                              {spec}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {dashboardLoading ? (
              <div className="text-sm text-gray-500 py-4">{t('bookings.loading')}</div>
            ) : activePickups.length === 0 ? (
              <div className="text-sm text-gray-500 py-4">
                {pickupsDayTab === 'today' ? t('dashboard.noPickups') : t('dashboard.noTomorrowPickups')}
              </div>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {activePickups.map((item) => (
                  <div key={item.id} className="border border-gray-200 rounded-lg p-3 bg-gray-50/60">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="inline-block font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                        {item.bookingNumber}
                      </span>
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${statusBadgeClass(item.status)}`}>
                        {t(`bookings.status.${item.status.toLowerCase()}`)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-sm text-black">{item.customer}</div>
                      <button
                        type="button"
                        onClick={() =>
                          handleBookingPaymentStatusChange(
                            item.id,
                            item.paymentStatus === 'PAID' ? 'UNPAID' : 'PAID',
                          )
                        }
                        className={`px-2.5 py-0.5 rounded-full ${paymentStatusBadgeClass(item.paymentStatus)}`}
                      >
                        {item.paymentStatus === 'PAID'
                          ? t('bookings.paymentStatus.paid')
                          : t('bookings.paymentStatus.unpaid')}
                      </button>
                    </div>
                    {item.phoneNumber && (
                      <div className="flex items-center flex-wrap gap-2 mt-0.5">
                        <a href={`tel:${item.phoneNumber}`} className="text-xs text-[#08964c] hover:underline">
                          {item.phoneNumber}
                        </a>
                        {normalizeWhatsAppDigits(item.phoneNumber) && (
                          <button
                            type="button"
                            onClick={() => {
                              const waLocale = normalizeWhatsAppLocale(item.locale || locale)
                              const text = buildPickupReminderMessage({
                                locale: waLocale,
                                customerName: item.customer,
                                bookingNumber: item.bookingNumber,
                                isTomorrow: pickupsDayTab === 'tomorrow',
                              })
                              const url = buildWhatsAppUrl(item.phoneNumber, text)
                              if (url) window.open(url, '_blank', 'noopener,noreferrer')
                            }}
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-[#08964c] border border-emerald-200 hover:bg-emerald-100 transition-colors"
                          >
                            {t('dashboard.whatsapp')}
                          </button>
                        )}
                        {item.whatsappReminderSentAt && (
                          <span
                            title={new Date(item.whatsappReminderSentAt).toLocaleString()}
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-[#08964c]"
                          >
                            ✓ {t('dashboard.reminded')}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="text-xs text-gray-600 mt-1 line-clamp-2">{item.equipment}</div>
                    {/* 3-Step Pickup Checklist */}
                    <div className="flex items-center flex-wrap gap-1.5 mt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setAgreementModalBooking({
                            id: item.id,
                            bookingNumber: item.bookingNumber,
                            customer: item.customer,
                            phoneNumber: item.phoneNumber,
                          })
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                          item.agreement?.status === 'SIGNED'
                            ? 'bg-emerald-50 border-emerald-300 text-[#08964c]'
                            : item.agreement?.status === 'PENDING'
                              ? 'bg-amber-50 border-amber-300 text-amber-800'
                              : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        {item.agreement?.status === 'SIGNED'
                          ? '✓'
                          : item.agreement?.status === 'PENDING'
                            ? '⏳'
                            : '○'}{' '}
                        {t('dashboard.checklist.agreement')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPhotosModalBooking({
                            id: item.id,
                            bookingNumber: item.bookingNumber,
                            customer: item.customer,
                            defaultPhase: 'PICKUP',
                          })
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                          (item.photoCounts?.pickup ?? 0) > 0
                            ? 'bg-emerald-50 border-emerald-300 text-[#08964c]'
                            : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        {(item.photoCounts?.pickup ?? 0) > 0 ? '✓' : '○'}{' '}
                        {t('dashboard.checklist.photos')}
                        {(item.photoCounts?.pickup ?? 0) > 0 ? ` (${item.photoCounts?.pickup})` : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleBookingPaymentStatusChange(
                            item.id,
                            item.paymentStatus === 'PAID' ? 'UNPAID' : 'PAID',
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                          item.paymentStatus === 'PAID'
                            ? 'bg-emerald-50 border-emerald-300 text-[#08964c]'
                            : 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                        }`}
                      >
                        {item.paymentStatus === 'PAID'
                          ? `✓ ${t('dashboard.checklist.paid')}`
                          : `○ ${t('dashboard.checklist.unpaid')}`}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-gray-200">
                      <span className="text-xs font-bold text-black">{formatCurrency(item.totalPrice)}</span>
                      <div className="flex items-center gap-1.5">
                        {item.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => handleBookingStatusChange(item.id, 'CONFIRMED', 'booking')}
                            className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] transition-colors"
                          >
                            {t('dashboard.confirm')}
                          </button>
                        )}
                        {item.status === 'CONFIRMED' && (
                          <button
                            type="button"
                            onClick={() => handleBookingStatusChange(item.id, 'PICKED_UP', 'booking')}
                            className="px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 transition-colors"
                          >
                            {t('dashboard.markPickedUp')}
                          </button>
                        )}
                        {item.status === 'PICKED_UP' && (
                          <span className="text-xs font-medium text-sky-700">✓ {t('dashboard.pickedUpDone')}</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Today's Returns */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100">
              <h2 className="text-sm md:text-base font-bold text-black">{t('dashboard.todayReturns')}</h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-[#08964c]">
                {returns.length}
              </span>
            </div>
            {dashboardLoading ? (
              <div className="text-sm text-gray-500 py-4">{t('bookings.loading')}</div>
            ) : returns.length === 0 ? (
              <div className="text-sm text-gray-500 py-4">{t('dashboard.noReturns')}</div>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {returns.map((item) => (
                  <div
                    key={item.id}
                    className={`border rounded-lg p-3 ${
                      item.isOverdue ? 'border-red-300 bg-red-50/50' : 'border-gray-200 bg-gray-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-block font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                          {item.bookingNumber}
                        </span>
                        {item.isOverdue && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-600 text-white">
                            {t('dashboard.overdue')}
                          </span>
                        )}
                      </div>
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${statusBadgeClass(item.status)}`}>
                        {t(`bookings.status.${item.status.toLowerCase()}`)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-sm text-black">{item.customer}</div>
                      <button
                        type="button"
                        onClick={() =>
                          handleBookingPaymentStatusChange(
                            item.id,
                            item.paymentStatus === 'PAID' ? 'UNPAID' : 'PAID',
                          )
                        }
                        className={`px-2.5 py-0.5 rounded-full ${paymentStatusBadgeClass(item.paymentStatus)}`}
                      >
                        {item.paymentStatus === 'PAID'
                          ? t('bookings.paymentStatus.paid')
                          : t('bookings.paymentStatus.unpaid')}
                      </button>
                    </div>
                    {item.phoneNumber && (
                      <div className="flex items-center flex-wrap gap-2 mt-0.5">
                        <a href={`tel:${item.phoneNumber}`} className="text-xs text-[#08964c] hover:underline">
                          {item.phoneNumber}
                        </a>
                        {buildWhatsAppUrl(item.phoneNumber) && (
                          <a
                            href={buildWhatsAppUrl(item.phoneNumber)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
                              item.isOverdue
                                ? 'bg-red-100 text-red-700 border-red-300 hover:bg-red-200'
                                : 'bg-emerald-50 text-[#08964c] border-emerald-200 hover:bg-emerald-100'
                            }`}
                          >
                            {t('dashboard.whatsapp')}
                          </a>
                        )}
                      </div>
                    )}
                    <div className="text-xs text-gray-600 mt-1 line-clamp-2">{item.equipment}</div>
                    {/* 2-Step Return Checklist */}
                    <div className="flex items-center flex-wrap gap-1.5 mt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPhotosModalBooking({
                            id: item.id,
                            bookingNumber: item.bookingNumber,
                            customer: item.customer,
                            defaultPhase: 'RETURN',
                          })
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                          (item.photoCounts?.return ?? 0) > 0
                            ? 'bg-emerald-50 border-emerald-300 text-[#08964c]'
                            : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        {(item.photoCounts?.return ?? 0) > 0 ? '✓' : '○'}{' '}
                        {t('dashboard.checklist.returnPhotos')}
                        {(item.photoCounts?.return ?? 0) > 0 ? ` (${item.photoCounts?.return})` : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleBookingPaymentStatusChange(
                            item.id,
                            item.paymentStatus === 'PAID' ? 'UNPAID' : 'PAID',
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                          item.paymentStatus === 'PAID'
                            ? 'bg-emerald-50 border-emerald-300 text-[#08964c]'
                            : 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                        }`}
                      >
                        {item.paymentStatus === 'PAID'
                          ? `✓ ${t('dashboard.checklist.paid')}`
                          : `○ ${t('dashboard.checklist.unpaid')}`}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-gray-200">
                      <span className="text-xs text-gray-500">{formatDate(item.endDate)}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setAgreementModalBooking({
                              id: item.id,
                              bookingNumber: item.bookingNumber,
                              customer: item.customer,
                              phoneNumber: item.phoneNumber,
                            })
                          }
                          className={`px-2 py-1 rounded-md text-xs font-medium border transition-colors ${
                            item.agreement?.status === 'SIGNED'
                              ? 'border-emerald-300 bg-emerald-50 text-[#08964c] hover:bg-emerald-100'
                              : item.agreement?.status === 'PENDING'
                                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-100'
                          }`}
                          title={t('agreement.title')}
                        >
                          📄
                          {item.agreement?.status === 'SIGNED'
                            ? ' ✓'
                            : item.agreement?.status === 'PENDING'
                              ? ' ⏳'
                              : ''}
                        </button>
                        {(item.status === 'PICKED_UP' || item.status === 'CONFIRMED') && (
                          <button
                            type="button"
                            onClick={() => handleBookingStatusChange(item.id, 'RETURNED', 'booking')}
                            className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] transition-colors"
                          >
                            {t('dashboard.markReturned')}
                          </button>
                        )}
                        {item.status === 'RETURNED' && (
                          <span className="text-xs font-medium text-[#08964c]">✓ {t('dashboard.returnedDone')}</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Today's & Tomorrow's Lessons */}
          <div className="flex flex-col gap-4 md:gap-6">
            {renderLessonsCard(
              'today',
              t('dashboard.todayLessons'),
              dashboardData?.todayWork?.date,
              todayLessons,
              t('dashboard.noLessons'),
            )}
            {renderLessonsCard(
              'tomorrow',
              t('dashboard.tomorrowLessons'),
              dashboardData?.tomorrowWork?.date,
              tomorrowLessons,
              t('dashboard.noTomorrowLessons'),
            )}
          </div>
        </div>

        {/* Instructor Availability Timeline (10:00–18:00) */}
        <InstructorTimelineCard
          teachers={teachers}
          todayDate={dashboardData?.todayWork?.date}
          tomorrowDate={dashboardData?.tomorrowWork?.date}
          todayLessons={todayLessons}
          tomorrowLessons={tomorrowLessons}
          loading={dashboardLoading}
          onOpenLesson={openLessonInLessonsTab}
        />

        {/* Compact All-Time Totals */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 mb-6">
          <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-3">
            {t('dashboard.allTimeOverview')}
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {allTimeStats.map((stat, index) => (
              <div key={index} className="border-l-2 border-[#08964c] pl-3">
                <div className="text-xs text-gray-500">{t(stat.labelKey)}</div>
                <div className="text-base md:text-lg font-bold text-black">
                  {dashboardLoading ? '—' : String(stat.value)}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Bookings */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4 md:mb-6">
            <h2 className="text-sm md:text-base font-bold text-black">{t('bookings.recent')}</h2>
            <button
              onClick={() => setActiveTab('bookings')}
              className="text-sm md:text-base text-[#08964c] hover:text-[#067a3e] font-medium whitespace-nowrap"
            >
              {t('bookings.viewAll')} →
            </button>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-3">
            {dashboardLoading && <div className="py-3 text-sm text-black">{t('bookings.loading')}</div>}
            {!dashboardLoading && recentBookings.length === 0 && (
              <div className="py-3 text-sm text-black">{t('bookings.empty')}</div>
            )}
            {!dashboardLoading &&
              recentBookings.map((booking) => {
                const statusKey = booking.status.toLowerCase()
                const bookingType = booking.type || 'booking'
                return (
                  <div key={booking.id} className="border border-gray-200 rounded-xl p-3 bg-white space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {booking.bookingNumber && (
                          <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                            {booking.bookingNumber}
                          </span>
                        )}
                        {bookingType === 'lesson' && (
                          <span className="text-xs text-[#08964c] font-semibold bg-emerald-50 px-2 py-0.5 rounded">
                            Lesson
                          </span>
                        )}
                      </div>
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${statusBadgeClass(booking.status)}`}
                      >
                        {t(`bookings.status.${statusKey}`)}
                      </span>
                    </div>
                    <div className="font-semibold text-sm text-black">{booking.customer}</div>
                    <div className="text-xs text-gray-600">{booking.equipment}</div>
                    <div className="flex items-center justify-between text-xs text-gray-600">
                      <span>{formatDate(booking.startDate)}</span>
                      <span className="font-bold text-[#08964c]">{formatCurrency(booking.totalPrice || 0)}</span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                      {booking.phoneNumber ? (
                        <a href={`tel:${booking.phoneNumber}`} className="text-xs text-[#08964c] font-medium">
                          {booking.phoneNumber}
                        </a>
                      ) : (
                        <span />
                      )}
                      <button
                        onClick={() => handleDeleteBooking(booking.id, bookingType)}
                        className="text-red-600 hover:text-red-700 text-xs font-medium"
                      >
                        {t('bookings.delete')}
                      </button>
                    </div>
                  </div>
                )
              })}
          </div>

          {/* Desktop table (fits without horizontal scroll) */}
          <div className="hidden md:block">
            <table className="w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.table.bookingNumber')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('bookings.table.customer')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('bookings.table.equipment')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.table.date')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.table.price')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.table.status')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.table.actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {dashboardLoading && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-[16px] text-black" colSpan={7}>
                      {t('bookings.loading')}
                    </td>
                  </tr>
                )}
                {!dashboardLoading && recentBookings.length === 0 && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-[16px] text-black" colSpan={7}>
                      {t('bookings.empty')}
                    </td>
                  </tr>
                )}
                {!dashboardLoading &&
                  recentBookings.map((booking) => {
                    const statusKey = booking.status.toLowerCase()
                    const bookingType = booking.type || 'booking'
                    return (
                      <tr key={booking.id} className="bg-white border-b border-gray-100 hover:bg-gray-50 align-top">
                        <td className="px-2 py-2.5 text-xs whitespace-nowrap">
                          {booking.bookingNumber ? (
                            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                              {booking.bookingNumber}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-black max-w-[190px]">
                          <div className="font-medium break-words">{booking.customer}</div>
                          {bookingType === 'lesson' && (
                            <div className="text-[11px] text-[#08964c] font-semibold">Lesson</div>
                          )}
                          {booking.phoneNumber && (
                            <div className="text-[11px] text-gray-600 mt-0.5">{booking.phoneNumber}</div>
                          )}
                          {booking.email && (
                            <div className="text-[11px] text-gray-500 break-all">{booking.email}</div>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-black break-words max-w-[220px]">
                          {booking.equipment}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-black whitespace-nowrap">
                          {formatDate(booking.startDate)}
                        </td>
                        <td className="px-2 py-2.5 text-xs font-medium text-black whitespace-nowrap">
                          {formatCurrency(booking.totalPrice || 0)}
                        </td>
                        <td className="px-2 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${statusBadgeClass(booking.status)}`}
                          >
                            {t(`bookings.status.${statusKey}`)}
                          </span>
                        </td>
                        <td className="px-2 py-2.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteBooking(booking.id, bookingType)}
                            className="text-red-600 hover:text-red-700 text-xs whitespace-nowrap"
                          >
                            {t('bookings.delete')}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </>
    )
  }

  const renderBookings = () => {
    return (
      <>
        {/* View Booking Details Modal */}
        {viewingBooking && (
          <div
            className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4"
            onClick={() => setViewingBooking(null)}
          >
            <div
              className="bg-white rounded-xl shadow-xl max-w-xl w-full max-h-[95vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 sm:p-6">
                <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-200">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-lg md:text-xl font-bold text-black">{t('bookings.detailsTitle')}</h2>
                    {viewingBooking.bookingNumber && (
                      <span className="font-mono text-xs md:text-sm font-semibold px-2.5 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                        {viewingBooking.bookingNumber}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewingBooking(null)}
                    className="text-gray-500 hover:text-black"
                    aria-label={t('bookings.form.close')}
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  {viewingBooking.bookingNumber && (
                    <div className="sm:col-span-2">
                      <dt className="text-gray-500">{t('bookings.form.bookingNumber')}</dt>
                      <dd className="font-mono font-semibold text-[#08964c] mt-0.5">{viewingBooking.bookingNumber}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-gray-500">{t('bookings.table.customer')}</dt>
                    <dd className="font-medium text-black mt-0.5">{viewingBooking.customer}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">{t('bookings.table.status')}</dt>
                    <dd className="mt-0.5">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium ${statusBadgeClass(viewingBooking.status)}`}>
                        {t(`bookings.status.${viewingBooking.status.toLowerCase()}`)}
                      </span>
                    </dd>
                  </div>
                  {viewingBooking.type !== 'lesson' && (
                    <div>
                      <dt className="text-gray-500">{t('bookings.paymentStatus.label')}</dt>
                      <dd className="mt-0.5">
                        <select
                          value={viewingBooking.paymentStatus || 'UNPAID'}
                          onChange={(e) =>
                            handleBookingPaymentStatusChange(
                              viewingBooking.id,
                              e.target.value as 'PAID' | 'UNPAID',
                            )
                          }
                          className={`px-3 py-1 rounded-full border-0 cursor-pointer ${paymentStatusBadgeClass(viewingBooking.paymentStatus)}`}
                        >
                          <option value="UNPAID" className="bg-white text-black text-sm">
                            {t('bookings.paymentStatus.unpaid')}
                          </option>
                          <option value="PAID" className="bg-white text-black text-sm">
                            {t('bookings.paymentStatus.paid')}
                          </option>
                        </select>
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-gray-500">{t('bookings.form.email')}</dt>
                    <dd className="text-black mt-0.5 break-all">{viewingBooking.email || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">{t('bookings.form.phone')}</dt>
                    <dd className="text-black mt-0.5">{viewingBooking.phoneNumber || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">{t('bookings.form.personalId')}</dt>
                    <dd className="text-black mt-0.5">{viewingBooking.personalId || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">{t('bookings.table.price')}</dt>
                    <dd className="font-semibold text-black mt-0.5">{formatCurrency(viewingBooking.totalPrice)}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-gray-500">{t('bookings.table.equipment')}</dt>
                    <dd className="text-black mt-0.5">{viewingBooking.equipment || '—'}</dd>
                  </div>
                  {viewingBooking.type === 'lesson' && (
                    <>
                      {viewingBooking.teacherName && (
                        <div>
                          <dt className="text-gray-500">{t('lessons.table.teacher')}</dt>
                          <dd className="text-black mt-0.5">{viewingBooking.teacherName}</dd>
                        </div>
                      )}
                      {viewingBooking.language && (
                        <div>
                          <dt className="text-gray-500">{t('lessons.table.language')}</dt>
                          <dd className="text-black mt-0.5">{viewingBooking.language}</dd>
                        </div>
                      )}
                    </>
                  )}
                  <div>
                    <dt className="text-gray-500">{t('bookings.form.dates')}</dt>
                    <dd className="text-black mt-0.5">
                      {formatDate(viewingBooking.startDate)} - {formatDate(viewingBooking.endDate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">{t('bookings.createdAt')}</dt>
                    <dd className="text-black mt-0.5">{formatDate(viewingBooking.createdAt)}</dd>
                  </div>
                  {viewingBooking.numberOfPeople && (
                    <div>
                      <dt className="text-gray-500">{t('bookings.form.numberOfPeople')}</dt>
                      <dd className="text-black mt-0.5">{viewingBooking.numberOfPeople}</dd>
                    </div>
                  )}
                  {(viewingBooking.startTime || viewingBooking.duration != null) && (
                    <div>
                      <dt className="text-gray-500">{t('bookings.form.startTime')}</dt>
                      <dd className="text-black mt-0.5">
                        {viewingBooking.startTime || '—'}
                        {viewingBooking.duration != null ? ` (${viewingBooking.duration} ${t('bookings.form.hours')})` : ''}
                      </dd>
                    </div>
                  )}
                  {Array.isArray(viewingBooking.participants) && viewingBooking.participants.length > 1 && (
                    <div className="sm:col-span-2 pt-2 border-t border-gray-100">
                      <dt className="text-gray-500 mb-2">{t('bookings.guests')}</dt>
                      <dd className="space-y-2">
                        {viewingBooking.participants.map((guest, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs sm:text-sm"
                          >
                            <div className="font-semibold text-black">
                              {t('bookings.guestLabel', { number: idx + 1 })}:{' '}
                              {`${guest.firstName || ''} ${guest.lastName || ''}`.trim() || '—'}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-gray-600">
                              {guest.email && <span className="break-all">{guest.email}</span>}
                              {guest.phoneNumber && <span>{guest.phoneNumber}</span>}
                              {guest.personalId && (
                                <span>
                                  {t('bookings.form.personalId')}: {guest.personalId}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </dd>
                    </div>
                  )}
                </dl>
                {viewingBooking.type !== 'lesson' && (
                  <div className="mt-5 space-y-5">
                    <BookingPhotosManager
                      bookingId={viewingBooking.id}
                      bookingNumber={viewingBooking.bookingNumber}
                      defaultPhase={
                        ['PICKED_UP', 'RETURNED', 'COMPLETED'].includes(viewingBooking.status)
                          ? 'RETURN'
                          : 'PICKUP'
                      }
                      onCountsChange={(counts) =>
                        handleBookingPhotoCountsChange(viewingBooking.id, counts)
                      }
                    />
                    <BookingAgreementManager
                      entityId={viewingBooking.id}
                      apiBaseUrl={`/api/admin/bookings/${viewingBooking.id}/agreement`}
                      referenceLabel={viewingBooking.bookingNumber}
                      customerName={viewingBooking.customer}
                      phoneNumber={viewingBooking.phoneNumber}
                      defaultLocale={locale}
                      onAgreementChange={(summary) =>
                        handleBookingAgreementChange(viewingBooking.id, summary)
                      }
                    />
                  </div>
                )}
                <div className="flex flex-wrap justify-end gap-2 mt-6 pt-4 border-t border-gray-200">
                  {(['PENDING', 'CONFIRMED', 'CANCELLED'].includes(viewingBooking.status)) && (
                    <button
                      type="button"
                      disabled={resendingEmail}
                      onClick={() => handleResendBookingEmail(viewingBooking)}
                      className="px-4 py-2 rounded-lg border border-[#08964c] text-[#08964c] hover:bg-emerald-50 disabled:opacity-50 text-sm font-medium"
                    >
                      {resendingEmail ? t('bookings.resendingEmail') : t('bookings.resendEmail')}
                    </button>
                  )}
                  {viewingBooking.type !== 'lesson' && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingBooking
                        setViewingBooking(null)
                        handleEditBooking(target)
                      }}
                      className="px-4 py-2 rounded-lg bg-[#08964c] text-white hover:bg-[#067a3e] text-sm font-medium"
                    >
                      {t('bookings.edit')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewingBooking(null)}
                    className="px-4 py-2 rounded-lg bg-gray-200 text-black hover:bg-gray-300 text-sm font-medium"
                  >
                    {t('bookings.form.close')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Booking Form Modal */}
        {showBookingForm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
              <div className="p-4 sm:p-6">
                <div className="flex items-center justify-between mb-4 md:mb-6">
                  <h2 className="text-lg md:text-xl lg:text-2xl font-bold text-black">
                    {editingBooking
                      ? `${t('bookings.edit')}${editingBooking.bookingNumber ? ` · ${editingBooking.bookingNumber}` : ''}`
                      : t('bookings.add')}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setShowBookingForm(false)
                      resetBookingForm()
                    }}
                    className="text-gray-500 hover:text-black"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <form onSubmit={handleBookingSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.form.firstName')} *
                      </label>
                      <input
                        type="text"
                        value={bookingFormData.firstName}
                        onChange={(e) => setBookingFormData({ ...bookingFormData, firstName: e.target.value })}
                        className={`w-full border rounded-lg px-4 py-2 text-black ${
                          bookingFormErrors.firstName ? 'border-red-500' : 'border-gray-300'
                        }`}
                      />
                      {bookingFormErrors.firstName && (
                        <p className="text-red-500 text-xs mt-1">{bookingFormErrors.firstName}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.form.lastName')} *
                      </label>
                      <input
                        type="text"
                        value={bookingFormData.lastName}
                        onChange={(e) => setBookingFormData({ ...bookingFormData, lastName: e.target.value })}
                        className={`w-full border rounded-lg px-4 py-2 text-black ${
                          bookingFormErrors.lastName ? 'border-red-500' : 'border-gray-300'
                        }`}
                      />
                      {bookingFormErrors.lastName && (
                        <p className="text-red-500 text-xs mt-1">{bookingFormErrors.lastName}</p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[16px] font-medium text-black mb-1">
                      {t('bookings.form.email')} *
                    </label>
                    <input
                      type="email"
                      value={bookingFormData.email}
                      onChange={(e) => setBookingFormData({ ...bookingFormData, email: e.target.value })}
                      className={`w-full border rounded-lg px-4 py-2 text-black ${
                        bookingFormErrors.email ? 'border-red-500' : 'border-gray-300'
                      }`}
                    />
                    {bookingFormErrors.email && (
                      <p className="text-red-500 text-xs mt-1">{bookingFormErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[16px] font-medium text-black mb-1">
                      {t('bookings.form.phone')} *
                    </label>
                    <input
                      type="tel"
                      value={bookingFormData.phoneNumber}
                      onChange={(e) => setBookingFormData({ ...bookingFormData, phoneNumber: e.target.value })}
                      className={`w-full border rounded-lg px-4 py-2 text-black ${
                        bookingFormErrors.phoneNumber ? 'border-red-500' : 'border-gray-300'
                      }`}
                    />
                    {bookingFormErrors.phoneNumber && (
                      <p className="text-red-500 text-xs mt-1">{bookingFormErrors.phoneNumber}</p>
                    )}
                  </div>

                  <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.form.personalId')} *
                      </label>
                    <input
                      type="text"
                      value={bookingFormData.personalId}
                      onChange={(e) => setBookingFormData({ ...bookingFormData, personalId: e.target.value })}
                      className={`w-full border rounded-lg px-4 py-2 text-black ${
                        bookingFormErrors.personalId ? 'border-red-500' : 'border-gray-300'
                      }`}
                    />
                    {bookingFormErrors.personalId && (
                      <p className="text-red-500 text-xs mt-1">{bookingFormErrors.personalId}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[16px] font-medium text-black mb-1">
                      {t('bookings.form.product')} *
                    </label>
                    {editingBooking && (editingBooking.productIds?.length ?? 0) > 1 ? (
                      <div className="w-full border border-gray-200 bg-gray-50 rounded-lg px-4 py-2.5 text-sm text-gray-700">
                        {editingBooking.equipment}
                      </div>
                    ) : (
                      <select
                        value={bookingFormData.productId}
                        onChange={(e) => {
                          const nextProductId = e.target.value
                          setBookingFormData({ ...bookingFormData, productId: nextProductId })
                          const selectedProd = availableProducts.find((p) => p.id === nextProductId)
                          if (selectedProd) {
                            setEditableProductSpecs([
                              {
                                productId: selectedProd.id,
                                productType: selectedProd.type,
                                quantity: 1,
                                size: selectedProd.size,
                                standard: selectedProd.standard,
                                professional: selectedProd.professional,
                                description: selectedProd.description,
                                details: [{}],
                              },
                            ])
                          } else {
                            setEditableProductSpecs([])
                          }
                        }}
                        className={`w-full border rounded-lg px-4 py-2 text-black ${
                          bookingFormErrors.productId ? 'border-red-500' : 'border-gray-300'
                        }`}
                      >
                        <option value="">{t('bookings.form.product')}</option>
                        {availableProducts.map((product) => {
                          const tier = product.standard
                            ? 'Standard'
                            : product.professional
                              ? 'Professional'
                              : ''
                          const extraParts = [
                            (product.type === 'ADULT_CLOTH' || product.type === 'CLOTHES') && product.size ? product.size : '',
                            tier,
                            product.description || '',
                          ].filter(Boolean)
                          return (
                            <option key={product.id} value={product.id}>
                              {product.type.replace(/_/g, ' ')}
                              {extraParts.length > 0 ? ` (${extraParts.join(' · ')})` : ''} -{' '}
                              {formatCurrency(product.price)}
                            </option>
                          )
                        })}
                      </select>
                    )}
                    {bookingFormErrors.productId && (
                      <p className="text-red-500 text-xs mt-1">{bookingFormErrors.productId}</p>
                    )}
                  </div>

                  <BookingItemSpecsEditor
                    items={editableProductSpecs}
                    onChange={setEditableProductSpecs}
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.form.startDate')} *
                      </label>
                      <input
                        type="date"
                        value={bookingFormData.startDate}
                        onChange={(e) => setBookingFormData({ ...bookingFormData, startDate: e.target.value })}
                        className={`w-full border rounded-lg px-4 py-2 text-black ${
                          bookingFormErrors.startDate ? 'border-red-500' : 'border-gray-300'
                        }`}
                      />
                      {bookingFormErrors.startDate && (
                        <p className="text-red-500 text-xs mt-1">{bookingFormErrors.startDate}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.form.endDate')} *
                      </label>
                      <input
                        type="date"
                        value={bookingFormData.endDate}
                        onChange={(e) => setBookingFormData({ ...bookingFormData, endDate: e.target.value })}
                        className={`w-full border rounded-lg px-4 py-2 text-black ${
                          bookingFormErrors.endDate ? 'border-red-500' : 'border-gray-300'
                        }`}
                      />
                      {bookingFormErrors.endDate && (
                        <p className="text-red-500 text-xs mt-1">{bookingFormErrors.endDate}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.form.price')} *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={bookingFormData.totalPrice}
                        onChange={(e) => setBookingFormData({ ...bookingFormData, totalPrice: e.target.value })}
                        className={`w-full border rounded-lg px-4 py-2 text-black ${
                          bookingFormErrors.totalPrice ? 'border-red-500' : 'border-gray-300'
                        }`}
                      />
                      {bookingFormErrors.totalPrice && (
                        <p className="text-red-500 text-xs mt-1">{bookingFormErrors.totalPrice}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.form.status')} *
                      </label>
                      <select
                        value={bookingFormData.status}
                        onChange={(e) => {
                          const value = e.target.value
                          if (Object.values(BookingStatus).includes(value as BookingStatus)) {
                            setBookingFormData({ ...bookingFormData, status: value as BookingStatus })
                          }
                        }}
                        className="w-full border border-gray-300 rounded-lg px-4 py-2 text-black"
                      >
                        <option value="PENDING">{t('bookings.status.pending')}</option>
                        <option value="CONFIRMED">{t('bookings.status.confirmed')}</option>
                        <option value="PICKED_UP">{t('bookings.status.picked_up')}</option>
                        <option value="RETURNED">{t('bookings.status.returned')}</option>
                        <option value="COMPLETED">{t('bookings.status.completed')}</option>
                        <option value="CANCELLED">{t('bookings.status.cancelled')}</option>
                        <option value="NO_SHOW">{t('bookings.status.no_show')}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.paymentStatus.label')} *
                      </label>
                      <select
                        value={bookingFormData.paymentStatus}
                        onChange={(e) => {
                          const value = e.target.value
                          if (Object.values(PaymentStatus).includes(value as PaymentStatus)) {
                            setBookingFormData({ ...bookingFormData, paymentStatus: value as PaymentStatus })
                          }
                        }}
                        className={`w-full rounded-lg px-4 py-2 border-0 ${paymentStatusBadgeClass(bookingFormData.paymentStatus)}`}
                      >
                        <option value="UNPAID" className="bg-white text-black text-sm">
                          {t('bookings.paymentStatus.unpaid')}
                        </option>
                        <option value="PAID" className="bg-white text-black text-sm">
                          {t('bookings.paymentStatus.paid')}
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.form.numberOfPeople')}
                      </label>
                      <input
                        type="text"
                        value={bookingFormData.numberOfPeople}
                        onChange={(e) => setBookingFormData({ ...bookingFormData, numberOfPeople: e.target.value })}
                        placeholder={t('bookings.form.numberOfPeoplePlaceholder')}
                        className="w-full border border-gray-300 rounded-lg px-4 py-2 text-black"
                      />
                    </div>
                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.form.startTime')}
                      </label>
                      <input
                        type="text"
                        value={bookingFormData.startTime}
                        onChange={(e) => setBookingFormData({ ...bookingFormData, startTime: e.target.value })}
                        placeholder="10:00"
                        className="w-full border border-gray-300 rounded-lg px-4 py-2 text-black"
                      />
                    </div>
                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('bookings.form.duration')}
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={bookingFormData.duration}
                        onChange={(e) => setBookingFormData({ ...bookingFormData, duration: e.target.value })}
                        className="w-full border border-gray-300 rounded-lg px-4 py-2 text-black"
                      />
                    </div>
                  </div>

                  {/* Additional Guests Editor */}
                  <div className="pt-3 border-t border-gray-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-black">
                        {t('bookings.additionalGuests')} ({additionalGuests.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = [
                            ...additionalGuests,
                            { firstName: '', lastName: '', email: '', phoneNumber: '', personalId: '' },
                          ]
                          setAdditionalGuests(next)
                          setBookingFormData((prev) => ({
                            ...prev,
                            numberOfPeople: String(1 + next.length),
                          }))
                        }}
                        className="px-3 py-1 rounded-lg border border-[#08964c] text-[#08964c] hover:bg-emerald-50 text-xs font-semibold"
                      >
                        + {t('bookings.addGuest')}
                      </button>
                    </div>

                    {additionalGuests.map((guest, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-gray-700">
                            {t('bookings.guestLabel', { number: idx + 2 })}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = additionalGuests.filter((_, i) => i !== idx)
                              setAdditionalGuests(next)
                              setBookingFormData((prev) => ({
                                ...prev,
                                numberOfPeople: String(Math.max(1, 1 + next.length)),
                              }))
                            }}
                            className="text-xs font-medium text-red-600 hover:text-red-700"
                          >
                            {t('bookings.removeGuest')}
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder={t('bookings.form.firstName')}
                            value={guest.firstName}
                            onChange={(e) =>
                              setAdditionalGuests((prev) =>
                                prev.map((g, i) => (i === idx ? { ...g, firstName: e.target.value } : g)),
                              )
                            }
                            className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs text-black bg-white"
                          />
                          <input
                            type="text"
                            placeholder={t('bookings.form.lastName')}
                            value={guest.lastName}
                            onChange={(e) =>
                              setAdditionalGuests((prev) =>
                                prev.map((g, i) => (i === idx ? { ...g, lastName: e.target.value } : g)),
                              )
                            }
                            className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs text-black bg-white"
                          />
                          <input
                            type="email"
                            placeholder={t('bookings.form.email')}
                            value={guest.email}
                            onChange={(e) =>
                              setAdditionalGuests((prev) =>
                                prev.map((g, i) => (i === idx ? { ...g, email: e.target.value } : g)),
                              )
                            }
                            className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs text-black bg-white"
                          />
                          <input
                            type="text"
                            placeholder={t('bookings.form.phone')}
                            value={guest.phoneNumber}
                            onChange={(e) =>
                              setAdditionalGuests((prev) =>
                                prev.map((g, i) => (i === idx ? { ...g, phoneNumber: e.target.value } : g)),
                              )
                            }
                            className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs text-black bg-white"
                          />
                          <input
                            type="text"
                            placeholder={t('bookings.form.personalId')}
                            value={guest.personalId}
                            onChange={(e) =>
                              setAdditionalGuests((prev) =>
                                prev.map((g, i) => (i === idx ? { ...g, personalId: e.target.value } : g)),
                              )
                            }
                            className="sm:col-span-2 w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs text-black bg-white"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-4">
                    <button
                      type="submit"
                      disabled={submittingBooking}
                      className="w-full sm:w-auto bg-[#08964c] text-white px-6 py-2 rounded-lg hover:bg-[#067a3e] disabled:opacity-50 transition-colors text-sm md:text-base font-medium"
                    >
                      {submittingBooking ? t('bookings.form.submitting') : t('bookings.form.save')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowBookingForm(false)
                        resetBookingForm()
                      }}
                      className="w-full sm:w-auto bg-gray-200 text-black px-6 py-2 rounded-lg hover:bg-gray-300 transition-colors text-sm md:text-base"
                    >
                      {t('bookings.form.cancel')}
                    </button>
                  </div>
                </form>

                {editingBooking && editingBooking.type !== 'lesson' && (
                  <div className="mt-6 space-y-6">
                    <BookingPhotosManager
                      bookingId={editingBooking.id}
                      bookingNumber={editingBooking.bookingNumber}
                      defaultPhase={
                        ['PICKED_UP', 'RETURNED', 'COMPLETED'].includes(editingBooking.status)
                          ? 'RETURN'
                          : 'PICKUP'
                      }
                      onCountsChange={(counts) =>
                        handleBookingPhotoCountsChange(editingBooking.id, counts)
                      }
                    />
                    <BookingAgreementManager
                      entityId={editingBooking.id}
                      apiBaseUrl={`/api/admin/bookings/${editingBooking.id}/agreement`}
                      referenceLabel={editingBooking.bookingNumber}
                      customerName={editingBooking.customer}
                      phoneNumber={editingBooking.phoneNumber}
                      defaultLocale={locale}
                      onAgreementChange={(summary) =>
                        handleBookingAgreementChange(editingBooking.id, summary)
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="mb-6 md:mb-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-lg md:text-xl font-bold text-black mb-1 md:mb-2">{t('bookings.title')}</h1>
              <p className="text-sm md:text-base text-black">{t('bookings.subtitle')}</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  resetBookingForm()
                  setShowBookingForm(true)
                }}
                className="w-full sm:w-auto bg-[#08964c] hover:bg-[#067a3e] text-white px-4 md:px-5 py-2 rounded-lg transition-colors text-sm md:text-base font-medium"
              >
                {t('bookings.add')}
              </button>
              <button
                onClick={async () => {
                  try {
                    const params = new URLSearchParams()
                    params.set('special', 'exclude')
                    if (bookingsApplied.status !== 'all') params.set('status', bookingsApplied.status)
                    if (bookingsApplied.paymentStatus !== 'all') params.set('paymentStatus', bookingsApplied.paymentStatus)
                    if (bookingsApplied.dateFrom && isValidFilterYmd(bookingsApplied.dateFrom)) {
                      params.set('dateFrom', bookingsApplied.dateFrom)
                    }
                    if (bookingsApplied.dateTo && isValidFilterYmd(bookingsApplied.dateTo)) {
                      params.set('dateTo', bookingsApplied.dateTo)
                    }
                    if (bookingsApplied.search.trim()) params.set('search', bookingsApplied.search.trim())
                    const qs = params.toString()
                    const response = await fetch(`/api/admin/bookings/export${qs ? `?${qs}` : ''}`)
                    if (!response.ok) throw new Error('Failed to export bookings')
                    const blob = await response.blob()
                    const url = window.URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    const contentDisposition = response.headers.get('content-disposition')
                    const filename = contentDisposition
                      ? contentDisposition.split('filename=')[1]?.replace(/"/g, '') || 'bookings.xlsx'
                      : 'bookings.xlsx'
                    a.download = filename
                    document.body.appendChild(a)
                    a.click()
                    window.URL.revokeObjectURL(url)
                    document.body.removeChild(a)
                  } catch (error) {
                    console.error('Failed to export bookings', error)
                    alert(t('bookings.exportError') || 'Failed to export bookings')
                  }
                }}
                className="w-full sm:w-auto bg-green-600 hover:bg-green-700 text-white px-4 md:px-6 py-2 rounded-lg transition-colors text-sm md:text-base font-medium flex items-center gap-2 justify-center"
              >
                <svg className="w-4 h-4 md:w-5 md:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                {t('bookings.exportExcel')}
              </button>
            </div>
          </div>
        </div>

        {(() => {
          const hasPendingBookingChanges = !areBookingsFiltersEqual(
            { ...bookingsDraft, search: bookingsDraft.search.trim() },
            bookingsApplied,
          )
          const hasAnyBookingFilters =
            !areBookingsFiltersEqual(bookingsDraft, DEFAULT_BOOKINGS_FILTERS) ||
            !areBookingsFiltersEqual(bookingsApplied, DEFAULT_BOOKINGS_FILTERS)
          return (
            <form
              onSubmit={handleApplyBookingsFilters}
              className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 mb-4 space-y-3"
            >
              <div className="relative">
                <FilterSearchIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={bookingsDraft.search}
                  onChange={(e) => handleBookingsSearchChange(e.target.value)}
                  placeholder={t('bookings.searchPlaceholder')}
                  aria-label={t('bookings.searchPlaceholder')}
                  className="w-full h-10 border border-gray-300 rounded-lg pl-9 pr-10 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                />
                {bookingsDraft.search && (
                  <button
                    type="button"
                    onClick={() => handleBookingsSearchChange('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded-full text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors cursor-pointer"
                    aria-label={t('bookings.form.close')}
                  >
                    <FilterClearIcon />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div className="flex flex-col gap-1">
                  <label htmlFor="bookings-status-filter" className="text-xs font-medium text-gray-700">
                    {t('bookings.filter')}
                  </label>
                  <select
                    id="bookings-status-filter"
                    value={bookingsDraft.status}
                    onChange={(e) => setBookingsDraft((prev) => ({ ...prev, status: e.target.value }))}
                    className="w-full h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                  >
                    <option value="all">{t('bookings.all')}</option>
                    <option value="PENDING">{t('bookings.status.pending')}</option>
                    <option value="CONFIRMED">{t('bookings.status.confirmed')}</option>
                    <option value="PICKED_UP">{t('bookings.status.picked_up')}</option>
                    <option value="RETURNED">{t('bookings.status.returned')}</option>
                    <option value="COMPLETED">{t('bookings.status.completed')}</option>
                    <option value="CANCELLED">{t('bookings.status.cancelled')}</option>
                    <option value="NO_SHOW">{t('bookings.status.no_show')}</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="bookings-payment-filter" className="text-xs font-medium text-gray-700">
                    {t('bookings.paymentStatus.label')}
                  </label>
                  <select
                    id="bookings-payment-filter"
                    value={bookingsDraft.paymentStatus}
                    onChange={(e) => setBookingsDraft((prev) => ({ ...prev, paymentStatus: e.target.value }))}
                    className="w-full h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                  >
                    <option value="all">{t('bookings.paymentStatus.all')}</option>
                    <option value="UNPAID">{t('bookings.paymentStatus.unpaid')}</option>
                    <option value="PAID">{t('bookings.paymentStatus.paid')}</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="bookings-date-from" className="text-xs font-medium text-gray-700">
                    {t('bookings.dateFrom')}
                  </label>
                  <input
                    id="bookings-date-from"
                    type="date"
                    value={bookingsDraft.dateFrom}
                    onChange={(e) => setBookingsDraft((prev) => ({ ...prev, dateFrom: e.target.value }))}
                    className="w-full h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="bookings-date-to" className="text-xs font-medium text-gray-700">
                    {t('bookings.dateTo')}
                  </label>
                  <input
                    id="bookings-date-to"
                    type="date"
                    value={bookingsDraft.dateTo}
                    onChange={(e) => setBookingsDraft((prev) => ({ ...prev, dateTo: e.target.value }))}
                    className="w-full h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="bookings-sort" className="text-xs font-medium text-gray-700">
                    {t('bookings.sortBy')}
                  </label>
                  <select
                    id="bookings-sort"
                    value={bookingsDraft.sort}
                    onChange={(e) =>
                      setBookingsDraft((prev) => ({ ...prev, sort: e.target.value as AdminSortOption }))
                    }
                    className="w-full h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                  >
                    <option value="upcoming">{t('bookings.sort.upcoming')}</option>
                    <option value="created_desc">{t('bookings.sort.createdDesc')}</option>
                    <option value="date_asc">{t('bookings.sort.dateAsc')}</option>
                    <option value="date_desc">{t('bookings.sort.dateDesc')}</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-gray-100">
                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    { key: 'today', label: t('bookings.today'), start: getTbilisiDateYmd(0), end: getTbilisiDateYmd(0) },
                    { key: 'tomorrow', label: t('bookings.tomorrow'), start: getTbilisiDateYmd(1), end: getTbilisiDateYmd(1) },
                    { key: 'next7Days', label: t('bookings.next7Days'), start: getTbilisiDateYmd(0), end: getTbilisiDateYmd(6) },
                  ].map((preset) => {
                    const isActive =
                      bookingsDraft.dateFrom === preset.start && bookingsDraft.dateTo === preset.end
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() =>
                          setBookingsDraft((prev) => ({
                            ...prev,
                            dateFrom: preset.start,
                            dateTo: preset.end,
                          }))
                        }
                        className={`text-xs md:text-sm px-3 py-1.5 rounded-full border font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#08964c] text-white border-[#08964c]'
                            : 'bg-gray-50 text-black border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    )
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {hasAnyBookingFilters && (
                    <button
                      type="button"
                      onClick={handleResetBookingsFilters}
                      className="h-10 inline-flex items-center justify-center px-3.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 hover:border-gray-400 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {t('bookings.resetFilters')}
                    </button>
                  )}
                  <button
                    type="submit"
                    className={`h-10 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-[#08964c] text-white hover:bg-[#067a3e] text-sm font-semibold whitespace-nowrap cursor-pointer shadow-xs transition-all ${
                      hasPendingBookingChanges ? 'ring-2 ring-emerald-300 ring-offset-1' : ''
                    }`}
                  >
                    <FilterSearchIcon />
                    <span>{t('bookings.find')}</span>
                  </button>
                </div>
              </div>
            </form>
          )
        })()}

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
          {selectedBookingIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 py-2.5 px-3 rounded-lg bg-emerald-50 border border-emerald-200">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-emerald-950">
                  {t('selectedCount', { count: selectedBookingIds.size })}
                </span>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => {
                    setSelectedBookingIds(new Set())
                    setSelectedBookingTypes({})
                  }}
                  className="text-xs text-emerald-800 hover:text-emerald-950 underline font-medium"
                >
                  {t('clearSelection')}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkBookingsAction('status', 'CONFIRMED')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] disabled:opacity-50"
                >
                  {t('bulk.confirm')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkBookingsAction('status', 'PICKED_UP')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  {t('bulk.markPickedUp')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkBookingsAction('status', 'RETURNED')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50"
                >
                  {t('bulk.markReturned')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkBookingsAction('status', 'COMPLETED')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-white border border-gray-300 text-black hover:bg-gray-100 disabled:opacity-50"
                >
                  {t('bulk.complete')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkBookingsAction('status', 'CANCELLED')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-white border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {t('bulk.cancel')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkBookingsAction('paymentStatus', 'PAID')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] disabled:opacity-50"
                >
                  {t('bookings.paymentStatus.bulkMarkPaid')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkBookingsAction('paymentStatus', 'UNPAID')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {t('bookings.paymentStatus.bulkMarkUnpaid')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkBookingsAction('delete')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {bulkLoading ? t('bulk.processing') : t('bulk.delete')}
                </button>
              </div>
            </div>
          )}

          {/* Mobile Card List */}
          <div className="md:hidden space-y-3">
            {sortedBookings.length > 0 && (
              <div className="flex items-center justify-between px-1 pb-1">
                <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
                  <input
                    type="checkbox"
                    checked={sortedBookings.length > 0 && sortedBookings.every((b) => selectedBookingIds.has(b.id))}
                    onChange={(e) => {
                      const next = new Set(selectedBookingIds)
                      const nextTypes = { ...selectedBookingTypes }
                      if (e.target.checked) {
                        sortedBookings.forEach((b) => {
                          next.add(b.id)
                          nextTypes[b.id] = b.type === 'lesson' ? 'lesson' : 'booking'
                        })
                      } else {
                        sortedBookings.forEach((b) => {
                          next.delete(b.id)
                          delete nextTypes[b.id]
                        })
                      }
                      setSelectedBookingIds(next)
                      setSelectedBookingTypes(nextTypes)
                    }}
                    className="rounded border-gray-300 accent-[#08964c] text-[#08964c] focus:ring-[#08964c]"
                  />
                  {t('selectAll')}
                </label>
              </div>
            )}
            {bookingsLoading && <div className="py-4 text-sm text-black">{t('bookings.loading')}</div>}
            {!bookingsLoading && sortedBookings.length === 0 && (
              <div className="py-4 text-sm text-black">{t('bookings.empty')}</div>
            )}
            {!bookingsLoading &&
              sortedBookings.map((booking) => {
                const bookingType = booking.type || 'booking'
                const isSelected = selectedBookingIds.has(booking.id)
                return (
                  <div
                    key={booking.id}
                    className={`border rounded-xl p-3.5 space-y-2.5 ${
                      isSelected ? 'bg-emerald-50 border-emerald-300' : 'bg-white border-gray-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            const next = new Set(selectedBookingIds)
                            const nextTypes = { ...selectedBookingTypes }
                            if (e.target.checked) {
                              next.add(booking.id)
                              nextTypes[booking.id] = bookingType === 'lesson' ? 'lesson' : 'booking'
                            } else {
                              next.delete(booking.id)
                              delete nextTypes[booking.id]
                            }
                            setSelectedBookingIds(next)
                            setSelectedBookingTypes(nextTypes)
                          }}
                          className="rounded border-gray-300 accent-[#08964c] text-[#08964c] focus:ring-[#08964c]"
                        />
                        {booking.bookingNumber && (
                          <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                            {booking.bookingNumber}
                          </span>
                        )}
                        {bookingType === 'lesson' && (
                          <span className="text-xs text-[#08964c] font-semibold bg-emerald-50 px-2 py-0.5 rounded">
                            Lesson
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {bookingType !== 'lesson' && (
                          <select
                            value={booking.paymentStatus || 'UNPAID'}
                            onChange={(e) =>
                              handleBookingPaymentStatusChange(
                                booking.id,
                                e.target.value as 'PAID' | 'UNPAID',
                              )
                            }
                            className={`px-2.5 py-0.5 rounded-full border-0 cursor-pointer ${paymentStatusBadgeClass(booking.paymentStatus)}`}
                          >
                            <option value="UNPAID" className="bg-white text-black text-sm">
                              {t('bookings.paymentStatus.unpaid')}
                            </option>
                            <option value="PAID" className="bg-white text-black text-sm">
                              {t('bookings.paymentStatus.paid')}
                            </option>
                          </select>
                        )}
                        <select
                          value={booking.status}
                          onChange={(e) => handleBookingStatusChange(booking.id, e.target.value, bookingType)}
                          className={`text-xs font-medium px-2.5 py-1 rounded-full border-0 ${statusBadgeClass(booking.status)}`}
                        >
                          <option value="PENDING" className="bg-white text-black">{t('bookings.status.pending')}</option>
                          <option value="CONFIRMED" className="bg-white text-black">{t('bookings.status.confirmed')}</option>
                          {bookingType !== 'lesson' && (
                            <>
                              <option value="PICKED_UP" className="bg-white text-black">{t('bookings.status.picked_up')}</option>
                              <option value="RETURNED" className="bg-white text-black">{t('bookings.status.returned')}</option>
                            </>
                          )}
                          <option value="COMPLETED" className="bg-white text-black">{t('bookings.status.completed')}</option>
                          <option value="CANCELLED" className="bg-white text-black">{t('bookings.status.cancelled')}</option>
                          {bookingType !== 'lesson' && (
                            <option value="NO_SHOW" className="bg-white text-black">{t('bookings.status.no_show')}</option>
                          )}
                        </select>
                      </div>
                    </div>

                    <div>
                      <div className="font-semibold text-sm text-black">{booking.customer}</div>
                      <div className="text-xs text-gray-600 mt-0.5">{booking.equipment}</div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-gray-600">
                      <span>
                        {formatDate(booking.startDate)}
                        {booking.endDate && formatDate(booking.endDate) !== formatDate(booking.startDate)
                          ? ` - ${formatDate(booking.endDate)}`
                          : ''}
                        {booking.startTime ? ` • ${booking.startTime}` : ''}
                      </span>
                      <span className="font-bold text-sm text-[#08964c]">{formatCurrency(booking.totalPrice)}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-100">
                      {booking.phoneNumber ? (
                        <a href={`tel:${booking.phoneNumber}`} className="text-xs text-[#08964c] font-medium">
                          {booking.phoneNumber}
                        </a>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setViewingBooking(booking)}
                          className="text-xs font-medium text-gray-700 hover:text-black"
                        >
                          {t('bookings.view')}
                        </button>
                        {bookingType !== 'lesson' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setPhotosModalBooking({
                                  id: booking.id,
                                  bookingNumber: booking.bookingNumber,
                                  customer: booking.customer,
                                  defaultPhase: ['PICKED_UP', 'RETURNED', 'COMPLETED'].includes(
                                    booking.status,
                                  )
                                    ? 'RETURN'
                                    : 'PICKUP',
                                })
                              }
                              className="text-xs font-medium text-sky-700 hover:text-sky-800"
                            >
                              📷 {t('bookingPhotos.buttonLabel')}
                              {booking.photoCounts && booking.photoCounts.total > 0
                                ? ` (${booking.photoCounts.total})`
                                : ''}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setAgreementModalBooking({
                                  id: booking.id,
                                  bookingNumber: booking.bookingNumber,
                                  customer: booking.customer,
                                  phoneNumber: booking.phoneNumber,
                                })
                              }
                              className={`text-xs font-medium ${
                                booking.agreement?.status === 'SIGNED'
                                  ? 'text-[#08964c] hover:text-[#067a3e]'
                                  : booking.agreement?.status === 'PENDING'
                                    ? 'text-amber-700 hover:text-amber-800'
                                    : 'text-gray-700 hover:text-black'
                              }`}
                            >
                              📄 {t('agreement.buttonLabel')}
                              {booking.agreement?.status === 'SIGNED'
                                ? ' ✓'
                                : booking.agreement?.status === 'PENDING'
                                  ? ' ⏳'
                                  : ''}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditBooking(booking)}
                              className="text-xs font-medium text-[#08964c] hover:text-[#067a3e]"
                            >
                              {t('equipment.edit')}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteBooking(booking.id, bookingType)}
                          className="text-xs font-medium text-red-600 hover:text-red-700"
                        >
                          {t('bookings.delete')}
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
          </div>

          {/* Desktop Table (compact layout without horizontal scroll) */}
          <div className="hidden md:block">
            <table className="w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-2 py-2.5 text-left w-8">
                    <input
                      type="checkbox"
                      checked={sortedBookings.length > 0 && sortedBookings.every((b) => selectedBookingIds.has(b.id))}
                      onChange={(e) => {
                        const next = new Set(selectedBookingIds)
                        const nextTypes = { ...selectedBookingTypes }
                        if (e.target.checked) {
                          sortedBookings.forEach((b) => {
                            next.add(b.id)
                            nextTypes[b.id] = b.type === 'lesson' ? 'lesson' : 'booking'
                          })
                        } else {
                          sortedBookings.forEach((b) => {
                            next.delete(b.id)
                            delete nextTypes[b.id]
                          })
                        }
                        setSelectedBookingIds(next)
                        setSelectedBookingTypes(nextTypes)
                      }}
                      className="rounded border-gray-300 accent-[#08964c] text-[#08964c] focus:ring-[#08964c]"
                      title={t('selectAll')}
                    />
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.table.bookingNumber')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('bookings.table.customer')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('bookings.table.equipment')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.table.date')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.table.price')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.paymentStatus.label')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.table.status')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('bookings.table.actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {bookingsLoading && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-[16px] text-black" colSpan={9}>
                      {t('bookings.loading')}
                    </td>
                  </tr>
                )}
                {!bookingsLoading && sortedBookings.length === 0 && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-[16px] text-black" colSpan={9}>
                      {t('bookings.empty')}
                    </td>
                  </tr>
                )}
                {!bookingsLoading &&
                  sortedBookings.map((booking) => {
                    const bookingType = booking.type || 'booking'
                    const isSelected = selectedBookingIds.has(booking.id)
                    return (
                      <tr
                        key={booking.id}
                        className={`border-b border-gray-100 hover:bg-gray-50 align-top ${isSelected ? 'bg-emerald-50' : 'bg-white'}`}
                      >
                        <td className="px-2 py-2.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              const next = new Set(selectedBookingIds)
                              const nextTypes = { ...selectedBookingTypes }
                              if (e.target.checked) {
                                next.add(booking.id)
                                nextTypes[booking.id] = bookingType === 'lesson' ? 'lesson' : 'booking'
                              } else {
                                next.delete(booking.id)
                                delete nextTypes[booking.id]
                              }
                              setSelectedBookingIds(next)
                              setSelectedBookingTypes(nextTypes)
                            }}
                            className="rounded border-gray-300 accent-[#08964c] text-[#08964c] focus:ring-[#08964c]"
                          />
                        </td>
                        <td className="px-2 py-2.5 text-xs whitespace-nowrap">
                          {booking.bookingNumber ? (
                            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                              {booking.bookingNumber}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-black max-w-[180px]">
                          <div className="font-medium break-words">{booking.customer}</div>
                          {bookingType === 'lesson' && (
                            <div className="text-[11px] text-[#08964c] font-semibold">Lesson</div>
                          )}
                          {booking.phoneNumber && (
                            <div className="text-[11px] text-gray-600 mt-0.5">{booking.phoneNumber}</div>
                          )}
                          {booking.email && (
                            <div className="text-[11px] text-gray-500 break-all">{booking.email}</div>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-black break-words max-w-[200px]">
                          {booking.equipment}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-black whitespace-nowrap leading-snug">
                          <div>{formatDate(booking.startDate)}</div>
                          {booking.endDate && formatDate(booking.endDate) !== formatDate(booking.startDate) && (
                            <div className="text-[11px] text-gray-500">→ {formatDate(booking.endDate)}</div>
                          )}
                          {booking.startTime && (
                            <div className="text-[11px] font-medium text-[#08964c]">{booking.startTime}</div>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-xs font-medium text-black whitespace-nowrap">
                          {formatCurrency(booking.totalPrice)}
                        </td>
                        <td className="px-2 py-2.5 whitespace-nowrap">
                          {bookingType === 'lesson' ? (
                            <span className="text-xs text-gray-400">—</span>
                          ) : (
                            <select
                              value={booking.paymentStatus || 'UNPAID'}
                              onChange={(e) =>
                                handleBookingPaymentStatusChange(
                                  booking.id,
                                  e.target.value as 'PAID' | 'UNPAID',
                                )
                              }
                              className={`px-2.5 py-1 rounded-full border-0 cursor-pointer ${paymentStatusBadgeClass(booking.paymentStatus)}`}
                            >
                              <option value="UNPAID" className="bg-white text-black text-sm">
                                {t('bookings.paymentStatus.unpaid')}
                              </option>
                              <option value="PAID" className="bg-white text-black text-sm">
                                {t('bookings.paymentStatus.paid')}
                              </option>
                            </select>
                          )}
                        </td>
                        <td className="px-2 py-2.5">
                          <select
                            value={booking.status}
                            onChange={(e) => handleBookingStatusChange(booking.id, e.target.value, bookingType)}
                            className={`text-xs font-medium px-2 py-1 rounded-full border-0 max-w-[132px] ${statusBadgeClass(booking.status)}`}
                          >
                            <option value="PENDING" className="bg-white text-black">{t('bookings.status.pending')}</option>
                            <option value="CONFIRMED" className="bg-white text-black">{t('bookings.status.confirmed')}</option>
                            {bookingType !== 'lesson' && (
                              <>
                                <option value="PICKED_UP" className="bg-white text-black">{t('bookings.status.picked_up')}</option>
                                <option value="RETURNED" className="bg-white text-black">{t('bookings.status.returned')}</option>
                              </>
                            )}
                            <option value="COMPLETED" className="bg-white text-black">{t('bookings.status.completed')}</option>
                            <option value="CANCELLED" className="bg-white text-black">{t('bookings.status.cancelled')}</option>
                            {bookingType !== 'lesson' && (
                              <option value="NO_SHOW" className="bg-white text-black">{t('bookings.status.no_show')}</option>
                            )}
                          </select>
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            <button
                              type="button"
                              onClick={() => setViewingBooking(booking)}
                              className="text-gray-700 hover:text-black font-medium whitespace-nowrap"
                            >
                              {t('bookings.view')}
                            </button>
                            {bookingType !== 'lesson' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPhotosModalBooking({
                                      id: booking.id,
                                      bookingNumber: booking.bookingNumber,
                                      customer: booking.customer,
                                      defaultPhase: ['PICKED_UP', 'RETURNED', 'COMPLETED'].includes(
                                        booking.status,
                                      )
                                        ? 'RETURN'
                                        : 'PICKUP',
                                    })
                                  }
                                  className="text-sky-700 hover:text-sky-800 font-medium whitespace-nowrap"
                                  title={t('bookingPhotos.title')}
                                >
                                  📷 {t('bookingPhotos.buttonLabel')}
                                  {booking.photoCounts && booking.photoCounts.total > 0
                                    ? ` (${booking.photoCounts.total})`
                                    : ''}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAgreementModalBooking({
                                      id: booking.id,
                                      bookingNumber: booking.bookingNumber,
                                      customer: booking.customer,
                                      phoneNumber: booking.phoneNumber,
                                    })
                                  }
                                  className={`font-medium whitespace-nowrap ${
                                    booking.agreement?.status === 'SIGNED'
                                      ? 'text-[#08964c] hover:text-[#067a3e]'
                                      : booking.agreement?.status === 'PENDING'
                                        ? 'text-amber-700 hover:text-amber-800'
                                        : 'text-gray-700 hover:text-black'
                                  }`}
                                  title={t('agreement.title')}
                                >
                                  📄 {t('agreement.buttonLabel')}
                                  {booking.agreement?.status === 'SIGNED'
                                    ? ' ✓'
                                    : booking.agreement?.status === 'PENDING'
                                      ? ' ⏳'
                                      : ''}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleEditBooking(booking)}
                                  className="text-[#08964c] hover:text-[#067a3e] font-medium whitespace-nowrap"
                                >
                                  {t('equipment.edit')}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteBooking(booking.id, bookingType)}
                              className="text-red-600 hover:text-red-700 whitespace-nowrap"
                            >
                              {t('bookings.delete')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        {!bookingsLoading && bookingsPagination.total > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-sm text-gray-600">
              {t('bookings.pagination.showing', {
                from: (bookingsPagination.page - 1) * bookingsPagination.limit + 1,
                to: Math.min(bookingsPagination.page * bookingsPagination.limit, bookingsPagination.total),
                total: bookingsPagination.total,
              })}
            </div>
            {bookingsPagination.totalPages > 1 && (
              <div className="flex items-center gap-1 flex-wrap justify-center">
                <button
                  type="button"
                  onClick={() => setBookingsPage((p) => Math.max(1, p - 1))}
                  disabled={bookingsPagination.page <= 1}
                  className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 bg-white text-black hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t('bookings.pagination.previous')}
                </button>
                {getVisiblePageNumbers(bookingsPagination.page, bookingsPagination.totalPages).map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`ellipsis-${idx}`} className="px-2 py-1.5 text-sm text-gray-500">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setBookingsPage(item)}
                      className={`px-3 py-1.5 text-sm rounded-lg border font-medium ${
                        item === bookingsPagination.page
                          ? 'bg-[#08964c] text-white border-[#08964c]'
                          : 'bg-white text-black border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {item}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  onClick={() => setBookingsPage((p) => Math.min(bookingsPagination.totalPages, p + 1))}
                  disabled={bookingsPagination.page >= bookingsPagination.totalPages}
                  className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 bg-white text-black hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t('bookings.pagination.next')}
                </button>
              </div>
            )}
          </div>
        )}
        </div>
      </>
    )
  }

  const renderEquipment = () => {
    return (
      <>
        {/* Equipment Form Modal */}
        {showEquipmentForm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
              <div className="p-4 sm:p-6">
                <div className="flex items-center justify-between mb-4 md:mb-6">
                  <h2 className="text-lg md:text-xl font-bold text-black">
                    {editingEquipment ? t('equipment.edit') : t('equipment.add')}
                  </h2>
                  <button
                    onClick={() => {
                      setShowEquipmentForm(false)
                      resetEquipmentForm()
                    }}
                    className="text-gray-500 hover:text-black"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <form onSubmit={handleEquipmentSubmit} className="space-y-4">
                  <div>
                    <label className="block text-[16px] font-medium text-black mb-1">
                      {t('equipment.form.type')} *
                    </label>
                    <select
                      value={equipmentFormData.type}
                      onChange={(e) => {
                        const newType = e.target.value as ProductType
                        const sizeSupportingTypes: ProductType[] = [ProductType.ADULT_CLOTH, ProductType.CLOTHES]
                        const isChildType = newType === ProductType.CHILD_CLOTH || 
                                           newType === ProductType.CHILD_SKI_SET || 
                                           newType === ProductType.CHILD_SNOWBOARD_SET
                        const isAccessory = newType === ProductType.ACCESSORY
                         const isVehicle = newType === ProductType.VEHICLES ||
                                          newType === ProductType.QUAD_BIKE || 
                                          newType === ProductType.BAG || 
                                          newType === ProductType.BURAN || 
                                          newType === ProductType.WRANGLER_JEEP
                         const isSpecial = newType === ProductType.STEP_ON ||
                                          newType === ProductType.SKI_TOUR ||
                                          newType === ProductType.SHORT_CARVING_SKIS ||
                                          newType === ProductType.SPLITBOARD_SETUP ||
                                          newType === ProductType.REPAIR_SERVICE
                         setEquipmentFormData({ 
                           ...equipmentFormData, 
                           type: newType,
                           size: sizeSupportingTypes.includes(newType) ? equipmentFormData.size : null,
                           standard: (isChildType || isAccessory || isVehicle || isSpecial) ? false : equipmentFormData.standard,
                           professional: (isChildType || isAccessory || isVehicle || isSpecial) ? false : equipmentFormData.professional,
                         })
                      }}
                      className="w-full border border-gray-300 rounded-lg px-4 py-2 text-black"
                    >
                      <option value="SKI">{t('equipment.types.SKI')}</option>
                      <option value="SNOWBOARD">{t('equipment.types.SNOWBOARD')}</option>
                      <option value="SKI_BOOTS">{t('equipment.types.SKI_BOOTS')}</option>
                      <option value="SNOWBOARD_BOOTS">{t('equipment.types.SNOWBOARD_BOOTS')}</option>
                      <option value="ADULT_CLOTH">{t('equipment.types.ADULT_CLOTH')}</option>
                      <option value="CHILD_CLOTH">{t('equipment.types.CHILD_CLOTH')}</option>
                      <option value="CLOTHES">{t('equipment.types.CLOTHES')}</option>
                      <option value="ADULT_SKI_SET">{t('equipment.types.ADULT_SKI_SET')}</option>
                      <option value="CHILD_SKI_SET">{t('equipment.types.CHILD_SKI_SET')}</option>
                      <option value="CHILD_SNOWBOARD_SET">{t('equipment.types.CHILD_SNOWBOARD_SET')}</option>
                      <option value="ADULT_SNOWBOARD_SET">{t('equipment.types.ADULT_SNOWBOARD_SET')}</option>
                      <option value="PROFESSIONAL_SNOWBOARD_SET">{t('equipment.types.PROFESSIONAL_SNOWBOARD_SET')}</option>
                      <option value="ACCESSORY">{t('equipment.types.ACCESSORY')}</option>
                      <option value="VEHICLES">{t('equipment.types.VEHICLES')}</option>
                      <option value="QUAD_BIKE">{t('equipment.types.QUAD_BIKE')}</option>
                      <option value="BAG">{t('equipment.types.BAG')}</option>
                      <option value="BURAN">{t('equipment.types.BURAN')}</option>
                      <option value="WRANGLER_JEEP">{t('equipment.types.WRANGLER_JEEP')}</option>
                      <option value="STEP_ON">{t('equipment.types.STEP_ON')}</option>
                      <option value="SKI_TOUR">{t('equipment.types.SKI_TOUR')}</option>
                      <option value="SHORT_CARVING_SKIS">{t('equipment.types.SHORT_CARVING_SKIS')}</option>
                      <option value="SPLITBOARD_SETUP">{t('equipment.types.SPLITBOARD_SETUP')}</option>
                      <option value="REPAIR_SERVICE">{t('equipment.types.REPAIR_SERVICE')}</option>
                    </select>
                  </div>

                  {(equipmentFormData.type === ProductType.ADULT_CLOTH || equipmentFormData.type === ProductType.CLOTHES) && (
                    <div>
                      <label className="block text-[16px] font-medium text-black mb-1">
                        {t('equipment.form.size')}{equipmentFormData.type === ProductType.ADULT_CLOTH ? ' *' : ''}
                      </label>
                      <select
                        value={equipmentFormData.size || ''}
                        onChange={(e) =>
                          setEquipmentFormData({ 
                            ...equipmentFormData, 
                            size: e.target.value ? (e.target.value as ProductSize) : null 
                          })
                        }
                        className={`w-full border rounded-lg px-4 py-2 text-black ${
                          equipmentFormErrors.size ? 'border-red-500' : 'border-gray-300'
                        }`}
                      >
                        <option value="">{t('equipment.form.selectSize')}</option>
                        {CLOTHING_SIZES.map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}
                          </option>
                        ))}
                      </select>
                      {equipmentFormErrors.size && (
                        <p className="text-red-500 text-xs mt-1">{equipmentFormErrors.size}</p>
                      )}
                    </div>
                  )}

                  {equipmentFormData.type !== ProductType.CHILD_CLOTH && 
                   equipmentFormData.type !== ProductType.CHILD_SKI_SET && 
                   equipmentFormData.type !== ProductType.CHILD_SNOWBOARD_SET &&
                   equipmentFormData.type !== ProductType.ACCESSORY &&
                   equipmentFormData.type !== ProductType.VEHICLES &&
                   equipmentFormData.type !== ProductType.QUAD_BIKE &&
                   equipmentFormData.type !== ProductType.BAG &&
                   equipmentFormData.type !== ProductType.BURAN &&
                   equipmentFormData.type !== ProductType.WRANGLER_JEEP &&
                   equipmentFormData.type !== ProductType.STEP_ON &&
                   equipmentFormData.type !== ProductType.SKI_TOUR &&
                   equipmentFormData.type !== ProductType.SHORT_CARVING_SKIS &&
                   equipmentFormData.type !== ProductType.SPLITBOARD_SETUP &&
                   equipmentFormData.type !== ProductType.REPAIR_SERVICE && (
                    <div className="space-y-3">
                      <div className="flex items-center">
                        <input
                          type="checkbox"
                          id="standard"
                          checked={equipmentFormData.standard || false}
                          onChange={(e) => setEquipmentFormData({ ...equipmentFormData, standard: e.target.checked })}
                          className="w-4 h-4 accent-[#08964c] text-[#08964c] border-gray-300 rounded focus:ring-[#08964c]"
                        />
                        <label htmlFor="standard" className="ml-2 text-[16px] text-black">
                          {t('equipment.form.standard')}
                        </label>
                      </div>
                      <div className="flex items-center">
                        <input
                          type="checkbox"
                          id="professional"
                          checked={equipmentFormData.professional || false}
                          onChange={(e) => setEquipmentFormData({ ...equipmentFormData, professional: e.target.checked })}
                          className="w-4 h-4 accent-[#08964c] text-[#08964c] border-gray-300 rounded focus:ring-[#08964c]"
                        />
                        <label htmlFor="professional" className="ml-2 text-[16px] text-black">
                          {t('equipment.form.professional')}
                        </label>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[16px] font-medium text-black mb-1">
                      {t('equipment.form.description')}
                    </label>
                    <textarea
                      value={equipmentFormData.description || ''}
                      onChange={(e) => setEquipmentFormData({ ...equipmentFormData, description: e.target.value })}
                      rows={4}
                      className="w-full border border-gray-300 rounded-lg px-4 py-2 text-black"
                      placeholder={t('equipment.form.descriptionPlaceholder')}
                    />
                  </div>

                  <div>
                    <label className="block text-[16px] font-medium text-black mb-1">
                      {t('equipment.form.price')} *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={equipmentFormData.price}
                      onChange={(e) => setEquipmentFormData({ ...equipmentFormData, price: e.target.value })}
                      className={`w-full border rounded-lg px-4 py-2 text-black ${
                        equipmentFormErrors.price ? 'border-red-500' : 'border-gray-300'
                      }`}
                    />
                    {equipmentFormErrors.price && (
                      <p className="text-red-500 text-xs mt-1">{equipmentFormErrors.price}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[16px] font-medium text-black mb-1">
                      Stock (leave empty for unlimited)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={equipmentFormData.stock || ''}
                      onChange={(e) => setEquipmentFormData({ ...equipmentFormData, stock: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-4 py-2 text-black"
                      placeholder="Unlimited"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-4">
                    <button
                      type="submit"
                      disabled={submittingEquipment}
                      className="w-full sm:w-auto bg-[#08964c] text-white px-6 py-2 rounded-lg hover:bg-[#067a3e] transition-colors disabled:opacity-50 text-sm md:text-base font-medium"
                    >
                      {t('equipment.form.save')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowEquipmentForm(false)
                        setEditingEquipment(null)
                        setEquipmentFormErrors({})
                        setEquipmentFormData(INITIAL_EQUIPMENT_FORM)
                      }}
                      className="w-full sm:w-auto bg-gray-200 text-black px-6 py-2 rounded-lg hover:bg-gray-300 transition-colors text-sm md:text-base"
                    >
                      {t('equipment.form.cancel')}
                    </button>
                  </div>
                </form>

                {editingBooking && editingBooking.type !== 'lesson' && (
                  <div className="mt-6 space-y-6">
                    <BookingPhotosManager
                      bookingId={editingBooking.id}
                      bookingNumber={editingBooking.bookingNumber}
                      defaultPhase={
                        ['PICKED_UP', 'RETURNED', 'COMPLETED'].includes(editingBooking.status)
                          ? 'RETURN'
                          : 'PICKUP'
                      }
                      onCountsChange={(counts) =>
                        handleBookingPhotoCountsChange(editingBooking.id, counts)
                      }
                    />
                    <BookingAgreementManager
                      entityId={editingBooking.id}
                      apiBaseUrl={`/api/admin/bookings/${editingBooking.id}/agreement`}
                      referenceLabel={editingBooking.bookingNumber}
                      customerName={editingBooking.customer}
                      phoneNumber={editingBooking.phoneNumber}
                      defaultLocale={locale}
                      onAgreementChange={(summary) =>
                        handleBookingAgreementChange(editingBooking.id, summary)
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="mb-6 md:mb-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-lg md:text-xl font-bold text-black mb-1 md:mb-2">{t('equipment.title')}</h1>
              <p className="text-sm md:text-base text-gray-600">{t('equipment.subtitle')}</p>
            </div>
            <button
              onClick={() => {
                resetEquipmentForm()
                setShowEquipmentForm(true)
              }}
              className="w-full sm:w-auto bg-[#08964c] text-white px-4 py-2 rounded-lg hover:bg-[#067a3e] transition-colors text-sm md:text-base font-medium"
            >
              {t('equipment.add')}
            </button>
          </div>
        </div>

        <form
          onSubmit={handleApplyEquipmentFilter}
          className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 mb-4 flex flex-col sm:flex-row sm:items-center gap-3 flex-wrap"
        >
          <label className="text-sm font-medium text-gray-700 whitespace-nowrap">{t('equipment.filter')}:</label>
          <select
            value={equipmentFilterDraft}
            onChange={(e) => setEquipmentFilterDraft(e.target.value)}
            className="w-full sm:w-auto sm:min-w-[240px] h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
          >
            <option value="all">{t('equipment.all')}</option>
            <option value="SKI">{t('equipment.types.SKI')}</option>
            <option value="SNOWBOARD">{t('equipment.types.SNOWBOARD')}</option>
            <option value="SKI_BOOTS">{t('equipment.types.SKI_BOOTS')}</option>
            <option value="SNOWBOARD_BOOTS">{t('equipment.types.SNOWBOARD_BOOTS')}</option>
            <option value="ADULT_CLOTH">{t('equipment.types.ADULT_CLOTH')}</option>
            <option value="CHILD_CLOTH">{t('equipment.types.CHILD_CLOTH')}</option>
            <option value="CLOTHES">{t('equipment.types.CLOTHES')}</option>
            <option value="ADULT_SKI_SET">{t('equipment.types.ADULT_SKI_SET')}</option>
            <option value="CHILD_SKI_SET">{t('equipment.types.CHILD_SKI_SET')}</option>
            <option value="CHILD_SNOWBOARD_SET">{t('equipment.types.CHILD_SNOWBOARD_SET')}</option>
            <option value="ADULT_SNOWBOARD_SET">{t('equipment.types.ADULT_SNOWBOARD_SET')}</option>
            <option value="PROFESSIONAL_SNOWBOARD_SET">{t('equipment.types.PROFESSIONAL_SNOWBOARD_SET')}</option>
            <option value="ACCESSORY">{t('equipment.types.ACCESSORY')}</option>
            <option value="VEHICLES">{t('equipment.types.VEHICLES')}</option>
            <option value="QUAD_BIKE">{t('equipment.types.QUAD_BIKE')}</option>
            <option value="BAG">{t('equipment.types.BAG')}</option>
            <option value="BURAN">{t('equipment.types.BURAN')}</option>
            <option value="WRANGLER_JEEP">{t('equipment.types.WRANGLER_JEEP')}</option>
            <option value="STEP_ON">{t('equipment.types.STEP_ON')}</option>
            <option value="SKI_TOUR">{t('equipment.types.SKI_TOUR')}</option>
            <option value="SHORT_CARVING_SKIS">{t('equipment.types.SHORT_CARVING_SKIS')}</option>
            <option value="SPLITBOARD_SETUP">{t('equipment.types.SPLITBOARD_SETUP')}</option>
            <option value="REPAIR_SERVICE">{t('equipment.types.REPAIR_SERVICE')}</option>
          </select>
          <div className="sm:ml-auto flex flex-wrap items-center justify-end gap-2">
            {(equipmentFilterDraft !== 'all' || equipmentFilter !== 'all') && (
              <button
                type="button"
                onClick={handleResetEquipmentFilter}
                className="h-10 inline-flex items-center justify-center px-3.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 hover:border-gray-400 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors"
              >
                {t('bookings.resetFilters')}
              </button>
            )}
            <button
              type="submit"
              className={`h-10 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-[#08964c] text-white hover:bg-[#067a3e] text-sm font-semibold whitespace-nowrap cursor-pointer shadow-xs transition-all ${
                equipmentFilterDraft !== equipmentFilter ? 'ring-2 ring-emerald-300 ring-offset-1' : ''
              }`}
            >
              <FilterSearchIcon />
              <span>{t('equipment.find')}</span>
            </button>
          </div>
        </form>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {equipmentLoading && <div className="py-3 text-sm text-black">{t('equipment.loading')}</div>}
            {!equipmentLoading && equipment.length === 0 && (
              <div className="py-3 text-sm text-black">{t('equipment.empty')}</div>
            )}
            {!equipmentLoading &&
              equipment.map((item) => (
                <div key={item.id} className="border border-gray-200 rounded-xl p-3.5 bg-white space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-sm text-black">
                      {t(`equipment.types.${item.type}`)}
                      {(item.type === ProductType.ADULT_CLOTH || item.type === ProductType.CLOTHES) && item.size && (
                        <span className="ml-1.5 text-gray-500">({item.size})</span>
                      )}
                    </div>
                    <span className="font-bold text-sm text-[#08964c] whitespace-nowrap">{formatCurrency(item.price)}</span>
                  </div>
                  {(item.standard || item.professional) && (
                    <div className="text-xs text-gray-600">
                      {item.standard && item.professional ? 'Standard, Professional' : item.standard ? 'Standard' : 'Professional'}
                    </div>
                  )}
                  {item.description && <div className="text-xs text-gray-600">{item.description}</div>}
                  <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                    <span className="text-xs text-gray-500">{t('equipment.table.bookings')}: {item.bookingsCount}</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleEditEquipment(item)}
                        className="text-xs font-medium px-3 py-1.5 rounded-lg bg-[#08964c] text-white hover:bg-[#067a3e]"
                      >
                        {t('equipment.edit')}
                      </button>
                      <button
                        onClick={() => handleDeleteEquipment(item.id)}
                        className="text-xs font-medium text-red-600 hover:text-red-700 px-2 py-1.5"
                      >
                        {t('equipment.delete')}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
          </div>

          <div className="hidden md:block">
            <table className="w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('equipment.table.title')}
                  </th>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('equipment.table.description')}
                  </th>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('equipment.table.price')}
                  </th>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('equipment.table.bookings')}
                  </th>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('equipment.table.actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {equipmentLoading && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-[16px] text-black" colSpan={5}>
                      {t('equipment.loading')}
                    </td>
                  </tr>
                )}
                {!equipmentLoading && equipment.length === 0 && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-[16px] text-black" colSpan={5}>
                      {t('equipment.empty')}
                    </td>
                  </tr>
                )}
                {!equipmentLoading &&
                  equipment.map((item) => (
                    <tr key={item.id} className="bg-white border-b border-gray-100 hover:bg-gray-50 align-top">
                      <td className="px-2.5 py-2.5 text-xs text-black max-w-[200px]">
                        <div className="font-medium break-words">
                          {t(`equipment.types.${item.type}`)}
                          {(item.type === ProductType.ADULT_CLOTH || item.type === ProductType.CLOTHES) && item.size && (
                            <span className="ml-1.5 text-gray-500">({item.size})</span>
                          )}
                          {item.type !== ProductType.CHILD_CLOTH &&
                            item.type !== ProductType.CHILD_SKI_SET &&
                            item.type !== ProductType.CHILD_SNOWBOARD_SET &&
                            item.type !== ProductType.ACCESSORY &&
                            item.type !== ProductType.VEHICLES &&
                            item.type !== ProductType.QUAD_BIKE &&
                            item.type !== ProductType.BAG &&
                            item.type !== ProductType.BURAN &&
                            item.type !== ProductType.WRANGLER_JEEP &&
                            item.type !== ProductType.STEP_ON &&
                            item.type !== ProductType.SKI_TOUR &&
                            item.type !== ProductType.SHORT_CARVING_SKIS &&
                            item.type !== ProductType.SPLITBOARD_SETUP &&
                            (item.standard || item.professional) && (
                              <span className="ml-1.5 text-[11px] text-gray-500">
                                {item.standard && item.professional
                                  ? '(Standard, Professional)'
                                  : item.standard
                                    ? '(Standard)'
                                    : '(Professional)'}
                              </span>
                            )}
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5 text-xs text-black break-words max-w-[260px]">
                        {item.description ? (
                          <span>{item.description}</span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 text-xs font-medium text-black whitespace-nowrap">
                        {formatCurrency(item.price)}
                      </td>
                      <td className="px-2.5 py-2.5 text-xs text-black whitespace-nowrap">
                        {item.bookingsCount}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() => handleEditEquipment(item)}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#08964c] text-white hover:bg-[#067a3e] transition-colors whitespace-nowrap"
                          >
                            {t('equipment.edit')}
                          </button>
                          <button
                            onClick={() => handleDeleteEquipment(item.id)}
                            className="text-red-600 hover:text-red-700 text-xs font-medium px-2 py-1.5 whitespace-nowrap"
                          >
                            {t('equipment.delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {!equipmentLoading && equipmentPagination.total > 0 && (
            <div className="mt-4 pt-4 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-sm text-gray-600">
                {t('bookings.pagination.showing', {
                  from: (equipmentPagination.page - 1) * equipmentPagination.limit + 1,
                  to: Math.min(equipmentPagination.page * equipmentPagination.limit, equipmentPagination.total),
                  total: equipmentPagination.total,
                })}
              </div>
              {equipmentPagination.totalPages > 1 && (
                <div className="flex items-center gap-1 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={() => setEquipmentPage((p) => Math.max(1, p - 1))}
                    disabled={equipmentPagination.page <= 1}
                    className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 bg-white text-black hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {t('bookings.pagination.previous')}
                  </button>
                  {getVisiblePageNumbers(equipmentPagination.page, equipmentPagination.totalPages).map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span key={`eq-ellipsis-${idx}`} className="px-2 py-1.5 text-sm text-gray-500">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setEquipmentPage(item)}
                        className={`px-3 py-1.5 text-sm rounded-lg border font-medium ${
                          item === equipmentPagination.page
                            ? 'bg-[#08964c] text-white border-[#08964c]'
                            : 'bg-white text-black border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {item}
                      </button>
                    ),
                  )}
                  <button
                    type="button"
                    onClick={() => setEquipmentPage((p) => Math.min(equipmentPagination.totalPages, p + 1))}
                    disabled={equipmentPagination.page >= equipmentPagination.totalPages}
                    className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 bg-white text-black hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {t('bookings.pagination.next')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </>
    )
  }

  const formatLessonCopyText = (lesson: Lesson): string => {
    const typeLabel =
      lesson.lessonType === 'SKI' ? t('lessons.type.ski') : t('lessons.type.snowboard')
    const levelKey = `lessons.level.${lesson.level.toLowerCase()}`
    const levelLabel = t.has(levelKey) ? t(levelKey) : lesson.level
    const langKey = `lessons.language.${lesson.language.toLowerCase()}`
    const langLabel = t.has(langKey) ? t(langKey) : lesson.language
    const statusKey = `lessons.status.${lesson.status.toLowerCase()}`
    const statusLabel = t.has(statusKey) ? t(statusKey) : lesson.status
    const peopleLabel = `${lesson.numberOfPeople} ${
      lesson.numberOfPeople === 1 ? t('lessons.person') : t('lessons.people')
    }`
    const durationLabel = `${lesson.duration} ${
      lesson.duration === 1 ? t('lessons.hour') : t('lessons.hours')
    }`
    const endTime = formatEndTime(lesson.startTime, lesson.duration)
    const timeLabel =
      endTime && endTime !== lesson.startTime ? `${lesson.startTime}–${endTime}` : lesson.startTime
    const assignedTeachers = getAssignedTeachersForLesson(lesson)
    const instructorLabel = formatTeacherNames(assignedTeachers) ?? t('lessons.noInstructor')

    const lines: string[] = []
    if (lesson.bookingNumber) {
      lines.push(`${t('lessons.table.bookingNumber')}: ${lesson.bookingNumber}`)
    }
    lines.push(`${t('lessons.table.customer')}: ${lesson.customer}`)
    if (lesson.phoneNumber) {
      lines.push(`${t('lessons.fields.phone')}: ${lesson.phoneNumber}`)
    }
    if (lesson.email) {
      lines.push(`${t('lessons.fields.email')}: ${lesson.email}`)
    }
    if (lesson.personalId) {
      lines.push(`${t('lessons.fields.personalId')}: ${lesson.personalId}`)
    }
    lines.push(`${t('lessons.table.type')}: ${typeLabel}`)
    lines.push(`${t('lessons.fields.people')}: ${peopleLabel}`)
    lines.push(`${t('lessons.fields.duration')}: ${durationLabel}`)
    lines.push(`${t('lessons.fields.level')}: ${levelLabel}`)
    lines.push(`${t('lessons.fields.language')}: ${langLabel}`)
    lines.push(`${t('lessons.table.date')}: ${formatDate(lesson.date)}`)
    lines.push(`${t('lessons.table.time')}: ${timeLabel}`)
    lines.push(`${t('lessons.table.instructor')}: ${instructorLabel}`)
    lines.push(`${t('lessons.table.price')}: ${formatCurrency(lesson.totalPrice)}`)
    lines.push(`${t('lessons.table.status')}: ${statusLabel}`)

    if (Array.isArray(lesson.participants) && lesson.participants.length > 1) {
      const participantLines = lesson.participants
        .map((p) => {
          const fullName = `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()
          return [fullName, p.phoneNumber?.trim(), p.email?.trim(), p.personalId?.trim()]
            .filter(Boolean)
            .join(' · ')
        })
        .filter(Boolean)
      if (participantLines.length > 0) {
        lines.push(`${t('lessons.fields.participants')}:`)
        for (const pLine of participantLines) {
          lines.push(`• ${pLine}`)
        }
      }
    }

    return lines.join('\n')
  }

  const handleCopyLessonInfo = async (lesson: Lesson) => {
    const ok = await copyTextToClipboard(formatLessonCopyText(lesson))
    if (ok) {
      setCopiedLessonId(lesson.id)
      showSuccess(t('lessons.copied'))
      setTimeout(() => {
        setCopiedLessonId((prev) => (prev === lesson.id ? null : prev))
      }, 2000)
    } else {
      showError(t('lessons.copyFailed'))
    }
  }

  const handleCopySelectedLessons = async () => {
    const selected = sortedLessons.filter((l) => selectedLessonIds.has(l.id))
    if (selected.length === 0) return
    const ok = await copyTextToClipboard(selected.map(formatLessonCopyText).join('\n\n---\n\n'))
    if (ok) {
      setCopiedSelectedLessons(true)
      showSuccess(t('lessons.copied'))
      setTimeout(() => setCopiedSelectedLessons(false), 2000)
    } else {
      showError(t('lessons.copyFailed'))
    }
  }

  const renderLessons = () => {
    return (
      <>
        <div className="mb-6 md:mb-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-lg md:text-xl font-bold text-black mb-1 md:mb-2">{t('lessons.title')}</h1>
              <p className="text-sm md:text-base text-black">{t('lessons.subtitle')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-black">
                    {t('lessons.bookingToggle.label')}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      lessonsEnabled
                        ? 'bg-emerald-100 text-[#08964c]'
                        : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {lessonsEnabled
                      ? t('lessons.bookingToggle.enabled')
                      : t('lessons.bookingToggle.disabled')}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-gray-600">
                  {lessonsEnabled
                    ? t('lessons.bookingToggle.enabledDesc')
                    : t('lessons.bookingToggle.disabledDesc')}
                </p>
              </div>
              <button
                type="button"
                disabled={lessonsSettingLoading || lessonsSettingSaving}
                onClick={() => handleToggleLessonsEnabled(!lessonsEnabled)}
                className={`cursor-pointer rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
                  lessonsEnabled
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#08964c] hover:bg-[#067a3e]'
                }`}
              >
                {lessonsSettingSaving
                  ? t('lessons.bookingToggle.saving')
                  : lessonsEnabled
                    ? t('lessons.bookingToggle.disableBtn')
                    : t('lessons.bookingToggle.enableBtn')}
              </button>
            </div>
          </div>
          {lessonsSettingError && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm text-red-700">
              {lessonsSettingError}
            </div>
          )}
        </div>

        <LessonBlockedDatesCard
          blockedDates={lessonBlockedDates}
          todayYmd={getTbilisiDateYmd(0)}
          locale={locale}
          loading={lessonsSettingLoading}
          saving={lessonBlockedDatesSaving}
          error={lessonBlockedDatesError}
          defaultExpanded={false}
          onUpdateDates={handleUpdateLessonBlockedDates}
        />

        {(() => {
          const hasPendingLessonChanges = !areLessonsFiltersEqual(
            { ...lessonsDraft, search: lessonsDraft.search.trim() },
            lessonsApplied,
          )
          const hasAnyLessonFilters =
            !areLessonsFiltersEqual(lessonsDraft, DEFAULT_LESSONS_FILTERS) ||
            !areLessonsFiltersEqual(lessonsApplied, DEFAULT_LESSONS_FILTERS)
          return (
            <form
              onSubmit={handleApplyLessonsFilters}
              className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 mb-4 space-y-3"
            >
              <div className="relative">
                <FilterSearchIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={lessonsDraft.search}
                  onChange={(e) => handleLessonsSearchChange(e.target.value)}
                  placeholder={t('lessons.searchPlaceholder')}
                  aria-label={t('lessons.searchPlaceholder')}
                  className="w-full h-10 border border-gray-300 rounded-lg pl-9 pr-10 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                />
                {lessonsDraft.search && (
                  <button
                    type="button"
                    onClick={() => handleLessonsSearchChange('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded-full text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors cursor-pointer"
                    aria-label={t('bookings.form.close')}
                  >
                    <FilterClearIcon />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <div className="flex flex-col gap-1">
                  <label htmlFor="lessons-status-filter" className="text-xs font-medium text-gray-700">
                    {t('lessons.filter')}
                  </label>
                  <select
                    id="lessons-status-filter"
                    value={lessonsDraft.status}
                    onChange={(e) => setLessonsDraft((prev) => ({ ...prev, status: e.target.value }))}
                    className="w-full h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                  >
                    <option value="all">{t('lessons.all')}</option>
                    <option value="PENDING">{t('lessons.status.pending')}</option>
                    <option value="CONFIRMED">{t('lessons.status.confirmed')}</option>
                    <option value="CANCELLED">{t('lessons.status.cancelled')}</option>
                    <option value="COMPLETED">{t('lessons.status.completed')}</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="lessons-date-from" className="text-xs font-medium text-gray-700">
                    {t('lessons.dateFrom')}
                  </label>
                  <input
                    id="lessons-date-from"
                    type="date"
                    value={lessonsDraft.dateFrom}
                    onChange={(e) => setLessonsDraft((prev) => ({ ...prev, dateFrom: e.target.value }))}
                    className="w-full h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="lessons-date-to" className="text-xs font-medium text-gray-700">
                    {t('lessons.dateTo')}
                  </label>
                  <input
                    id="lessons-date-to"
                    type="date"
                    value={lessonsDraft.dateTo}
                    onChange={(e) => setLessonsDraft((prev) => ({ ...prev, dateTo: e.target.value }))}
                    className="w-full h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="lessons-sort" className="text-xs font-medium text-gray-700">
                    {t('lessons.sortBy')}
                  </label>
                  <select
                    id="lessons-sort"
                    value={lessonsDraft.sort}
                    onChange={(e) =>
                      setLessonsDraft((prev) => ({ ...prev, sort: e.target.value as AdminSortOption }))
                    }
                    className="w-full h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
                  >
                    <option value="upcoming">{t('lessons.sort.upcoming')}</option>
                    <option value="created_desc">{t('lessons.sort.createdDesc')}</option>
                    <option value="date_asc">{t('lessons.sort.dateAsc')}</option>
                    <option value="date_desc">{t('lessons.sort.dateDesc')}</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-gray-100">
                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    { key: 'today', label: t('lessons.today'), start: getTbilisiDateYmd(0), end: getTbilisiDateYmd(0) },
                    { key: 'tomorrow', label: t('lessons.tomorrow'), start: getTbilisiDateYmd(1), end: getTbilisiDateYmd(1) },
                    { key: 'next7Days', label: t('lessons.next7Days'), start: getTbilisiDateYmd(0), end: getTbilisiDateYmd(6) },
                  ].map((preset) => {
                    const isActive =
                      lessonsDraft.dateFrom === preset.start && lessonsDraft.dateTo === preset.end
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() =>
                          setLessonsDraft((prev) => ({
                            ...prev,
                            dateFrom: preset.start,
                            dateTo: preset.end,
                          }))
                        }
                        className={`text-xs md:text-sm px-3 py-1.5 rounded-full border font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#08964c] text-white border-[#08964c]'
                            : 'bg-gray-50 text-black border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      setLessonsDraft((prev) => ({ ...prev, unassignedOnly: !prev.unassignedOnly }))
                    }
                    className={`text-xs md:text-sm px-3 py-1.5 rounded-full border font-medium transition-colors cursor-pointer ${
                      lessonsDraft.unassignedOnly
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                    }`}
                  >
                    {t('lessons.unassignedOnly')}
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {hasAnyLessonFilters && (
                    <button
                      type="button"
                      onClick={handleResetLessonsFilters}
                      className="h-10 inline-flex items-center justify-center px-3.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 hover:border-gray-400 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {t('lessons.resetFilters')}
                    </button>
                  )}
                  <button
                    type="submit"
                    className={`h-10 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-[#08964c] text-white hover:bg-[#067a3e] text-sm font-semibold whitespace-nowrap cursor-pointer shadow-xs transition-all ${
                      hasPendingLessonChanges ? 'ring-2 ring-emerald-300 ring-offset-1' : ''
                    }`}
                  >
                    <FilterSearchIcon />
                    <span>{t('lessons.find')}</span>
                  </button>
                </div>
              </div>
            </form>
          )
        })()}

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
          {selectedLessonIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 py-2.5 px-3 rounded-lg bg-emerald-50 border border-emerald-200">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-emerald-950">
                  {t('selectedCount', { count: selectedLessonIds.size })}
                </span>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => setSelectedLessonIds(new Set())}
                  className="text-xs text-emerald-800 hover:text-emerald-950 underline font-medium"
                >
                  {t('clearSelection')}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={handleCopySelectedLessons}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-white border border-emerald-300 text-[#08964c] hover:bg-emerald-100 disabled:opacity-50"
                >
                  {copiedSelectedLessons ? `✓ ${t('lessons.copied')}` : t('lessons.copySelected')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkLessonsAction('status', 'CONFIRMED')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] disabled:opacity-50"
                >
                  {t('bulk.confirm')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkLessonsAction('status', 'COMPLETED')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-white border border-gray-300 text-black hover:bg-gray-100 disabled:opacity-50"
                >
                  {t('bulk.complete')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkLessonsAction('status', 'CANCELLED')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-white border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {t('bulk.cancel')}
                </button>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => handleBulkLessonsAction('delete')}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {bulkLoading ? t('bulk.processing') : t('bulk.delete')}
                </button>
              </div>
            </div>
          )}

          {/* Mobile Card List */}
          <div className="md:hidden space-y-3">
            {sortedLessons.length > 0 && (
              <div className="flex items-center justify-between px-1 pb-1">
                <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
                  <input
                    type="checkbox"
                    checked={sortedLessons.length > 0 && sortedLessons.every((l) => selectedLessonIds.has(l.id))}
                    onChange={(e) => {
                      const next = new Set(selectedLessonIds)
                      if (e.target.checked) {
                        sortedLessons.forEach((l) => next.add(l.id))
                      } else {
                        sortedLessons.forEach((l) => next.delete(l.id))
                      }
                      setSelectedLessonIds(next)
                    }}
                    className="rounded border-gray-300 accent-[#08964c] text-[#08964c] focus:ring-[#08964c]"
                  />
                  {t('selectAll')}
                </label>
              </div>
            )}
            {lessonsLoading && <div className="py-4 text-sm text-black">{t('lessons.loading')}</div>}
            {!lessonsLoading && sortedLessons.length === 0 && (
              <div className="py-4 text-sm text-black">{t('lessons.empty')}</div>
            )}
            {!lessonsLoading &&
              sortedLessons.map((lesson) => {
                const isSelected = selectedLessonIds.has(lesson.id)
                const hasClashes = Boolean(lesson.clashes && lesson.clashes.length > 0)
                const assignedTeachers = getAssignedTeachersForLesson(lesson)
                const isUnassigned = assignedTeachers.length === 0 && lesson.status !== 'CANCELLED'
                return (
                  <div
                    key={lesson.id}
                    className={`border rounded-xl p-3.5 space-y-2.5 ${
                      hasClashes
                        ? 'bg-red-50/40 border-red-300'
                        : isSelected
                          ? 'bg-emerald-50 border-emerald-300'
                          : isUnassigned
                            ? 'bg-amber-50/40 border-amber-300'
                            : 'bg-white border-gray-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            const next = new Set(selectedLessonIds)
                            if (e.target.checked) next.add(lesson.id)
                            else next.delete(lesson.id)
                            setSelectedLessonIds(next)
                          }}
                          className="rounded border-gray-300 accent-[#08964c] text-[#08964c] focus:ring-[#08964c]"
                        />
                        {lesson.bookingNumber && (
                          <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                            {lesson.bookingNumber}
                          </span>
                        )}
                      </div>
                      <select
                        value={lesson.status}
                        onChange={(e) => handleLessonStatusChange(lesson.id, e.target.value)}
                        className={`text-xs font-medium px-2.5 py-1 rounded-full border-0 ${statusBadgeClass(lesson.status)}`}
                      >
                        <option value="PENDING" className="bg-white text-black">{t('lessons.status.pending')}</option>
                        <option value="CONFIRMED" className="bg-white text-black">{t('lessons.status.confirmed')}</option>
                        <option value="CANCELLED" className="bg-white text-black">{t('lessons.status.cancelled')}</option>
                        <option value="COMPLETED" className="bg-white text-black">{t('lessons.status.completed')}</option>
                      </select>
                    </div>

                    <div>
                      <div className="font-semibold text-sm text-black">{lesson.customer}</div>
                      <div className="text-xs text-gray-600 mt-0.5">
                        {lesson.lessonType === 'SKI' ? t('lessons.type.ski') : t('lessons.type.snowboard')} ·{' '}
                        {t(`lessons.level.${lesson.level.toLowerCase()}`)} ·{' '}
                        {t(`lessons.language.${lesson.language.toLowerCase()}`)}
                      </div>
                      <div className="text-xs text-gray-600 mt-0.5">
                        {formatDate(lesson.date)} · {lesson.startTime} · {lesson.numberOfPeople}{' '}
                        {lesson.numberOfPeople === 1 ? t('lessons.person') : t('lessons.people')} · {lesson.duration}{' '}
                        {lesson.duration === 1 ? t('lessons.hour') : t('lessons.hours')}
                      </div>
                    </div>

                    <div>
                      <LessonInstructorsSelector
                        assignedTeachers={assignedTeachers}
                        allTeachers={teachers}
                        busyTeachers={lesson.busyTeachers}
                        clashes={lesson.clashes}
                        isUnassigned={isUnassigned}
                        disabled={updatingLessonTeacherIds.has(lesson.id)}
                        onChange={(nextTeacherIds) =>
                          handleLessonTeachersChange(lesson.id, nextTeacherIds)
                        }
                      />
                      {hasClashes && (
                        <div className="mt-1.5 px-2 py-1 rounded bg-red-50 border border-red-200 text-[11px] font-medium text-red-700">
                          ⚠{' '}
                          {t('lessons.clash.warningBanner', {
                            items: lesson.clashes!
                              .map((c) => `${c.bookingNumber || c.customer} (${c.startTime}–${c.endTime})`)
                              .join(', '),
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                      <div className="flex items-center gap-3">
                        {lesson.phoneNumber && (
                          <a href={`tel:${lesson.phoneNumber}`} className="text-xs text-[#08964c] font-medium">
                            {lesson.phoneNumber}
                          </a>
                        )}
                        <span className="font-bold text-sm text-[#08964c]">{formatCurrency(lesson.totalPrice)}</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleCopyLessonInfo(lesson)}
                          title={t('lessons.copyInfo')}
                          className="px-2 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-[#08964c] hover:bg-emerald-100 text-xs font-medium whitespace-nowrap"
                        >
                          {copiedLessonId === lesson.id ? `✓ ${t('lessons.copied')}` : t('lessons.copy')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLesson(lesson.id)}
                          className="text-red-600 hover:text-red-700 text-xs font-medium"
                        >
                          {t('lessons.delete')}
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
          </div>

          <div className="hidden md:block">
            <table className="w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-2 py-2.5 text-left w-8">
                    <input
                      type="checkbox"
                      checked={sortedLessons.length > 0 && sortedLessons.every((l) => selectedLessonIds.has(l.id))}
                      onChange={(e) => {
                        const next = new Set(selectedLessonIds)
                        if (e.target.checked) {
                          sortedLessons.forEach((l) => next.add(l.id))
                        } else {
                          sortedLessons.forEach((l) => next.delete(l.id))
                        }
                        setSelectedLessonIds(next)
                      }}
                      className="rounded border-gray-300 accent-[#08964c] text-[#08964c] focus:ring-[#08964c]"
                      title={t('selectAll')}
                    />
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('lessons.table.bookingNumber')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('lessons.table.customer')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('lessons.table.details')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('lessons.table.instructor')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('lessons.table.date')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('lessons.table.price')}
                  </th>
                  <th className="px-2 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('lessons.table.status')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {lessonsLoading && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-[16px] text-black" colSpan={8}>
                      {t('lessons.loading')}
                    </td>
                  </tr>
                )}
                {!lessonsLoading && sortedLessons.length === 0 && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-[16px] text-black" colSpan={8}>
                      {t('lessons.empty')}
                    </td>
                  </tr>
                )}
                {!lessonsLoading &&
                  sortedLessons.map((lesson) => {
                    const isSelected = selectedLessonIds.has(lesson.id)
                    const hasClashes = Boolean(lesson.clashes && lesson.clashes.length > 0)
                    const assignedTeachers = getAssignedTeachersForLesson(lesson)
                    const isUnassigned = assignedTeachers.length === 0 && lesson.status !== 'CANCELLED'
                    return (
                      <tr
                        key={lesson.id}
                        className={`border-b border-gray-100 hover:bg-gray-50 align-top ${
                          hasClashes
                            ? 'bg-red-50/40'
                            : isSelected
                              ? 'bg-emerald-50'
                              : isUnassigned
                                ? 'bg-amber-50/40'
                                : 'bg-white'
                        }`}
                      >
                        <td className="px-2 py-2.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              const next = new Set(selectedLessonIds)
                              if (e.target.checked) next.add(lesson.id)
                              else next.delete(lesson.id)
                              setSelectedLessonIds(next)
                            }}
                            className="rounded border-gray-300 accent-[#08964c] text-[#08964c] focus:ring-[#08964c]"
                          />
                        </td>
                        <td className="px-2 py-2.5 text-xs whitespace-nowrap">
                          {lesson.bookingNumber ? (
                            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                              {lesson.bookingNumber}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-black max-w-[160px]">
                          <div className="font-medium break-words">{lesson.customer}</div>
                          {lesson.phoneNumber && (
                            <div className="text-[11px] text-gray-600 mt-0.5">{lesson.phoneNumber}</div>
                          )}
                          {lesson.email && (
                            <div className="text-[11px] text-gray-500 break-all">{lesson.email}</div>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-black">
                          <div className="font-medium">
                            {lesson.lessonType === 'SKI' ? t('lessons.type.ski') : t('lessons.type.snowboard')}
                          </div>
                          <div className="text-[11px] text-gray-600 mt-0.5">
                            {lesson.numberOfPeople}{' '}
                            {lesson.numberOfPeople === 1 ? t('lessons.person') : t('lessons.people')} ·{' '}
                            {lesson.duration} {lesson.duration === 1 ? t('lessons.hour') : t('lessons.hours')}
                          </div>
                          <div className="text-[11px] text-gray-500">
                            {t(`lessons.level.${lesson.level.toLowerCase()}`)} ·{' '}
                            {t(`lessons.language.${lesson.language.toLowerCase()}`)}
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-xs text-black">
                          <LessonInstructorsSelector
                            assignedTeachers={assignedTeachers}
                            allTeachers={teachers}
                            busyTeachers={lesson.busyTeachers}
                            clashes={lesson.clashes}
                            isUnassigned={isUnassigned}
                            disabled={updatingLessonTeacherIds.has(lesson.id)}
                            compact
                            onChange={(nextTeacherIds) =>
                              handleLessonTeachersChange(lesson.id, nextTeacherIds)
                            }
                          />
                          {hasClashes && (
                            <div className="mt-1 px-2 py-0.5 rounded bg-red-50 border border-red-200 text-[11px] font-medium text-red-700 max-w-[190px]">
                              ⚠{' '}
                              {t('lessons.clash.warningBanner', {
                                items: lesson.clashes!
                                  .map((c) => `${c.bookingNumber || c.customer} (${c.startTime}–${c.endTime})`)
                                  .join(', '),
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-xs text-black whitespace-nowrap leading-snug">
                          <div>{formatDate(lesson.date)}</div>
                          <div className="text-[11px] text-gray-500">{lesson.startTime}</div>
                        </td>
                        <td className="px-2 py-2.5 text-xs font-medium text-black whitespace-nowrap">
                          {formatCurrency(lesson.totalPrice)}
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex flex-col items-start gap-1.5">
                            <select
                              value={lesson.status}
                              onChange={(e) => handleLessonStatusChange(lesson.id, e.target.value)}
                              className={`text-xs font-medium px-2 py-1 rounded-full border-0 max-w-[125px] ${statusBadgeClass(lesson.status)}`}
                            >
                              <option value="PENDING" className="bg-white text-black">{t('lessons.status.pending')}</option>
                              <option value="CONFIRMED" className="bg-white text-black">{t('lessons.status.confirmed')}</option>
                              <option value="CANCELLED" className="bg-white text-black">{t('lessons.status.cancelled')}</option>
                              <option value="COMPLETED" className="bg-white text-black">{t('lessons.status.completed')}</option>
                            </select>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleCopyLessonInfo(lesson)}
                                title={t('lessons.copyInfo')}
                                className="px-2 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-[#08964c] hover:bg-emerald-100 text-xs font-medium whitespace-nowrap"
                              >
                                {copiedLessonId === lesson.id ? `✓ ${t('lessons.copied')}` : t('lessons.copy')}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteLesson(lesson.id)}
                                className="text-red-600 hover:text-red-700 text-xs whitespace-nowrap"
                              >
                                {t('lessons.delete')}
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
          {!lessonsLoading && lessonsPagination.total > 0 && (
            <div className="mt-4 pt-4 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-sm text-gray-600">
                {t('bookings.pagination.showing', {
                  from: (lessonsPagination.page - 1) * lessonsPagination.limit + 1,
                  to: Math.min(lessonsPagination.page * lessonsPagination.limit, lessonsPagination.total),
                  total: lessonsPagination.total,
                })}
              </div>
              {lessonsPagination.totalPages > 1 && (
                <div className="flex items-center gap-1 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={() => setLessonsPage((p) => Math.max(1, p - 1))}
                    disabled={lessonsPagination.page <= 1}
                    className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 bg-white text-black hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {t('bookings.pagination.previous')}
                  </button>
                  {getVisiblePageNumbers(lessonsPagination.page, lessonsPagination.totalPages).map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span key={`ellipsis-${idx}`} className="px-2 py-1.5 text-sm text-gray-500">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setLessonsPage(item)}
                        className={`px-3 py-1.5 text-sm rounded-lg border font-medium ${
                          item === lessonsPagination.page
                            ? 'bg-[#08964c] text-white border-[#08964c]'
                            : 'bg-white text-black border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {item}
                      </button>
                    ),
                  )}
                  <button
                    type="button"
                    onClick={() => setLessonsPage((p) => Math.min(lessonsPagination.totalPages, p + 1))}
                    disabled={lessonsPagination.page >= lessonsPagination.totalPages}
                    className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 bg-white text-black hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {t('bookings.pagination.next')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </>
    )
  }

  const renderCustomers = () => {
    return (
      <>
        <div className="mb-6 md:mb-8">
          <h1 className="text-lg md:text-xl font-bold text-black mb-1 md:mb-2">{t('customers.title')}</h1>
          <p className="text-sm md:text-base text-black">{t('customers.subtitle')}</p>
        </div>

        <form
          onSubmit={handleApplyCustomersSearch}
          className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 mb-4 flex flex-col sm:flex-row sm:items-center gap-2.5"
        >
          <div className="relative flex-1">
            <FilterSearchIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={customersSearchInput}
              onChange={(e) => handleCustomersSearchChange(e.target.value)}
              placeholder={t('customers.searchPlaceholder')}
              aria-label={t('customers.searchPlaceholder')}
              className="w-full h-10 border border-gray-300 rounded-lg pl-9 pr-10 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
            />
            {customersSearchInput && (
              <button
                type="button"
                onClick={() => handleCustomersSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded-full text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors cursor-pointer"
                aria-label={t('bookings.form.close')}
              >
                <FilterClearIcon />
              </button>
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
            {(customersSearchInput || customersSearch) && (
              <button
                type="button"
                onClick={handleResetCustomersSearch}
                className="h-10 inline-flex items-center justify-center px-3.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 hover:border-gray-400 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors"
              >
                {t('bookings.resetFilters')}
              </button>
            )}
            <button
              type="submit"
              className={`h-10 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-[#08964c] text-white hover:bg-[#067a3e] text-sm font-semibold whitespace-nowrap cursor-pointer shadow-xs transition-all ${
                customersSearchInput.trim() !== customersSearch ? 'ring-2 ring-emerald-300 ring-offset-1' : ''
              }`}
            >
              <FilterSearchIcon />
              <span>{t('customers.find')}</span>
            </button>
          </div>
        </form>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {customersLoading && <div className="py-3 text-sm text-black">{t('customers.loading')}</div>}
            {!customersLoading && customers.length === 0 && (
              <div className="py-3 text-sm text-black">{t('customers.empty')}</div>
            )}
            {!customersLoading &&
              customers.map((customer, index) => (
                <div key={index} className="border border-gray-200 rounded-xl p-3.5 bg-white space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-sm text-black">
                      {customer.firstName} {customer.lastName}
                    </div>
                    <span className="font-bold text-sm text-[#08964c] whitespace-nowrap">
                      {formatCurrency(customer.totalSpent)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 text-xs">
                    {customer.email && (
                      <a href={`mailto:${customer.email}`} className="text-gray-700 hover:text-[#08964c] break-all">
                        {customer.email}
                      </a>
                    )}
                    {customer.phoneNumber && (
                      <a href={`tel:${customer.phoneNumber}`} className="text-[#08964c] font-medium">
                        {customer.phoneNumber}
                      </a>
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs text-gray-500">
                    <span>
                      {t('customers.table.bookings')}: <strong className="text-black">{customer.bookingsCount}</strong>
                    </span>
                    <span>{customer.lastBooking ? formatDate(customer.lastBooking) : '—'}</span>
                  </div>
                </div>
              ))}
          </div>

          <div className="hidden md:block">
            <table className="w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('customers.table.name')}
                  </th>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider">
                    {t('customers.table.email')} / {t('customers.table.phone')}
                  </th>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('customers.table.bookings')}
                  </th>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('customers.table.totalSpent')}
                  </th>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold text-black uppercase tracking-wider whitespace-nowrap">
                    {t('customers.table.lastBooking')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {customersLoading && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-[16px] text-black" colSpan={5}>
                      {t('customers.loading')}
                    </td>
                  </tr>
                )}
                {!customersLoading && customers.length === 0 && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-[16px] text-black" colSpan={5}>
                      {t('customers.empty')}
                    </td>
                  </tr>
                )}
                {!customersLoading &&
                  customers.map((customer, index) => (
                    <tr key={index} className="bg-white border-b border-gray-100 hover:bg-gray-50 align-top">
                      <td className="px-2.5 py-2.5 text-xs text-black font-medium break-words max-w-[180px]">
                        {customer.firstName} {customer.lastName}
                      </td>
                      <td className="px-2.5 py-2.5 text-xs text-black max-w-[240px]">
                        {customer.email && (
                          <div className="break-all text-gray-800">{customer.email}</div>
                        )}
                        {customer.phoneNumber && (
                          <div className="text-[11px] text-gray-600 mt-0.5">{customer.phoneNumber}</div>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 text-xs text-black whitespace-nowrap">
                        {customer.bookingsCount}
                      </td>
                      <td className="px-2.5 py-2.5 text-xs font-medium text-black whitespace-nowrap">
                        {formatCurrency(customer.totalSpent)}
                      </td>
                      <td className="px-2.5 py-2.5 text-xs text-black whitespace-nowrap">
                        {customer.lastBooking ? formatDate(customer.lastBooking) : '—'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {!customersLoading && customersPagination.total > 0 && (
            <div className="mt-4 pt-4 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-sm text-gray-600">
                {t('bookings.pagination.showing', {
                  from: (customersPagination.page - 1) * customersPagination.limit + 1,
                  to: Math.min(customersPagination.page * customersPagination.limit, customersPagination.total),
                  total: customersPagination.total,
                })}
              </div>
              {customersPagination.totalPages > 1 && (
                <div className="flex items-center gap-1 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={() => setCustomersPage((p) => Math.max(1, p - 1))}
                    disabled={customersPagination.page <= 1}
                    className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 bg-white text-black hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {t('bookings.pagination.previous')}
                  </button>
                  {getVisiblePageNumbers(customersPagination.page, customersPagination.totalPages).map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span key={`cust-ellipsis-${idx}`} className="px-2 py-1.5 text-sm text-gray-500">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setCustomersPage(item)}
                        className={`px-3 py-1.5 text-sm rounded-lg border font-medium ${
                          item === customersPagination.page
                            ? 'bg-[#08964c] text-white border-[#08964c]'
                            : 'bg-white text-black border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {item}
                      </button>
                    ),
                  )}
                  <button
                    type="button"
                    onClick={() => setCustomersPage((p) => Math.min(customersPagination.totalPages, p + 1))}
                    disabled={customersPagination.page >= customersPagination.totalPages}
                    className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 bg-white text-black hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {t('bookings.pagination.next')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </>
    )
  }

  const renderReports = () => {
    if (!reports) {
      return (
        <div className="mb-8">
          <h1 className="text-[16px] font-bold text-black mb-2">{t('reports.title')}</h1>
          <p className="text-[16px] text-black">{t('reports.subtitle')}</p>
          {reportsLoading && <div className="mt-8 text-center text-gray-500">{t('reports.loading')}</div>}
        </div>
      )
    }

    return (
      <>
        <div className="mb-6 md:mb-8">
          <h1 className="text-lg md:text-xl font-bold text-black mb-1 md:mb-2">{t('reports.title')}</h1>
          <p className="text-sm md:text-base text-black">{t('reports.subtitle')}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6 mb-6 md:mb-8">
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
            <h2 className="text-base md:text-lg font-bold text-black mb-3 md:mb-4">{t('reports.revenue.title')}</h2>
            <div className="space-y-3">
              <div>
                <div className="text-[16px] text-black">{t('reports.revenue.total')}</div>
                <div className="text-[16px] font-bold text-black">{formatCurrency(reports.revenue.total)}</div>
              </div>
              <div>
                <div className="text-[16px] text-black">{t('reports.revenue.confirmed')}</div>
                <div className="text-xl font-semibold text-gray-700">{formatCurrency(reports.revenue.confirmed)}</div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
            <h2 className="text-base md:text-lg font-bold text-black mb-3 md:mb-4">{t('reports.bookings.title')}</h2>
            <div className="space-y-3">
              <div>
                <div className="text-[16px] text-black">{t('reports.bookings.total')}</div>
                <div className="text-[16px] font-bold text-black">{reports.bookings.total}</div>
              </div>
              <div>
                <div className="text-[16px] text-black mb-2">{t('reports.bookings.byStatus')}</div>
                <div className="space-y-1">
                  {reports.bookings.byStatus.map((item) => (
                    <div key={item.status} className="flex justify-between text-[16px]">
                      <span className="text-black">{t(`bookings.status.${item.status.toLowerCase()}`)}</span>
                      <span className="font-medium text-black">{item.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
          <h2 className="text-base md:text-lg font-bold text-black mb-3 md:mb-4">{t('reports.topProducts.title')}</h2>
          <div className="overflow-x-auto -mx-4 md:mx-0">
            <div className="inline-block min-w-full align-middle">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase tracking-wider">
                      {t('equipment.table.title')}
                    </th>
                    <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase tracking-wider hidden md:table-cell">
                      {t('equipment.table.type')}
                    </th>
                    <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase tracking-wider">
                      {t('equipment.table.price')}
                    </th>
                    <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase tracking-wider">
                      {t('reports.topProducts.bookings')}
                    </th>
                  </tr>
                </thead>
              <tbody>
                {reports.topProducts.map((product) => (
                  <tr key={product.id} className="bg-white border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-3 text-xs md:text-sm text-black">
                      <div className="font-medium">
                        {t(`equipment.types.${product.type}`)}
                        {(product.type === 'ADULT_CLOTH' || product.type === 'CLOTHES') && product.size && ` (${product.size})`}
                      </div>
                      <div className="text-gray-500 md:hidden mt-1 text-xs">{formatCurrency(product.price)}</div>
                    </td>
                    <td className="px-3 py-3 text-xs md:text-sm text-black hidden md:table-cell">{t(`equipment.types.${product.type}`)}</td>
                    <td className="px-3 py-3 text-xs md:text-sm text-black whitespace-nowrap">{formatCurrency(product.price)}</td>
                    <td className="px-3 py-3 text-xs md:text-sm text-black">{product.bookingsCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      </>
    )
  }

  const renderGuestsCalendar = () => {
    const monthNames = [
      t('guestsCalendar.month1'), t('guestsCalendar.month2'), t('guestsCalendar.month3'), t('guestsCalendar.month4'),
      t('guestsCalendar.month5'), t('guestsCalendar.month6'), t('guestsCalendar.month7'), t('guestsCalendar.month8'),
      t('guestsCalendar.month9'), t('guestsCalendar.month10'), t('guestsCalendar.month11'), t('guestsCalendar.month12'),
    ]
    const appliedRange =
      guestsCalendarApplied.dateFrom || guestsCalendarApplied.dateTo
        ? normalizeFilterDateRange(
            guestsCalendarApplied.dateFrom || guestsCalendarApplied.dateTo,
            guestsCalendarApplied.dateTo || guestsCalendarApplied.dateFrom,
          )
        : null
    const useRange = Boolean(appliedRange?.dateFrom && appliedRange?.dateTo)
    const dateKeys: string[] = []
    if (useRange && appliedRange) {
      const from = new Date(appliedRange.dateFrom + 'T00:00:00.000Z')
      const to = new Date(appliedRange.dateTo + 'T00:00:00.000Z')
      const current = new Date(from)
      let count = 0
      while (current <= to && count < 93) {
        const y = current.getUTCFullYear()
        const m = current.getUTCMonth() + 1
        const d = current.getUTCDate()
        dateKeys.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`)
        current.setUTCDate(current.getUTCDate() + 1)
        count += 1
      }
    } else {
      const daysInMonth = new Date(guestsCalendarApplied.year, guestsCalendarApplied.month, 0).getDate()
      for (let d = 1; d <= daysInMonth; d++) {
        dateKeys.push(
          `${guestsCalendarApplied.year}-${String(guestsCalendarApplied.month).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        )
      }
    }
    const firstDateKey = dateKeys[0]
    const firstDay = firstDateKey
      ? new Date(firstDateKey + 'T00:00:00.000Z').getUTCDay()
      : new Date(guestsCalendarApplied.year, guestsCalendarApplied.month - 1, 1).getDay()
    const hasPendingGuestsCalendarChanges = !areGuestsCalendarFiltersEqual(
      guestsCalendarDraft,
      guestsCalendarApplied,
    )
    const weeks: (string | null)[][] = []
    let week: (string | null)[] = []
    for (let i = 0; i < firstDay; i++) week.push(null)
    for (const key of dateKeys) {
      week.push(key)
      if (week.length === 7) {
        weeks.push(week)
        week = []
      }
    }
    if (week.length) {
      while (week.length < 7) week.push(null)
      weeks.push(week)
    }

    return (
      <>
        <div className="mb-6 md:mb-8">
          <h1 className="text-xl md:text-2xl font-bold text-gray-900 mb-2">{t('guestsCalendar.title')}</h1>
          <p className="text-sm md:text-base text-gray-600">{t('guestsCalendar.subtitle')}</p>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
          <form
            onSubmit={handleApplyGuestsCalendarFilters}
            className="flex flex-wrap items-center gap-3 mb-6"
          >
            <label className="flex items-center gap-2 text-black">
              <span className="text-sm font-medium whitespace-nowrap">{t('guestsCalendar.dateFrom')}</span>
              <input
                type="date"
                value={guestsCalendarDraft.dateFrom}
                onChange={(e) =>
                  setGuestsCalendarDraft((prev) => ({ ...prev, dateFrom: e.target.value }))
                }
                className="h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
              />
            </label>
            <label className="flex items-center gap-2 text-black">
              <span className="text-sm font-medium whitespace-nowrap">{t('guestsCalendar.dateTo')}</span>
              <input
                type="date"
                value={guestsCalendarDraft.dateTo}
                onChange={(e) =>
                  setGuestsCalendarDraft((prev) => ({ ...prev, dateTo: e.target.value }))
                }
                className="h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
              />
            </label>
            <span className="text-sm text-gray-500 hidden sm:inline">{t('guestsCalendar.orMonth')}</span>
            <select
              value={guestsCalendarDraft.month}
              onChange={(e) =>
                setGuestsCalendarDraft((prev) => ({
                  ...prev,
                  dateFrom: '',
                  dateTo: '',
                  month: Number(e.target.value),
                }))
              }
              className="h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
            >
              {monthNames.map((name, i) => (
                <option key={i} value={i + 1}>{name}</option>
              ))}
            </select>
            <select
              value={guestsCalendarDraft.year}
              onChange={(e) =>
                setGuestsCalendarDraft((prev) => ({
                  ...prev,
                  dateFrom: '',
                  dateTo: '',
                  year: Number(e.target.value),
                }))
              }
              className="h-10 border border-gray-300 rounded-lg px-3 text-sm text-black bg-white focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
            >
              {[
                guestsCalendarDraft.year - 2,
                guestsCalendarDraft.year - 1,
                guestsCalendarDraft.year,
                guestsCalendarDraft.year + 1,
                guestsCalendarDraft.year + 2,
              ].map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {(guestsCalendarDraft.dateFrom ||
                guestsCalendarDraft.dateTo ||
                guestsCalendarApplied.dateFrom ||
                guestsCalendarApplied.dateTo) && (
                <button
                  type="button"
                  onClick={handleResetGuestsCalendarDates}
                  className="h-10 inline-flex items-center justify-center px-3.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 hover:border-gray-400 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors"
                >
                  {t('bookings.resetFilters')}
                </button>
              )}
              <button
                type="submit"
                className={`h-10 inline-flex items-center justify-center gap-2 bg-[#08964c] text-white px-5 rounded-lg hover:bg-[#067a3e] text-sm font-semibold whitespace-nowrap cursor-pointer shadow-xs transition-all ${
                  hasPendingGuestsCalendarChanges ? 'ring-2 ring-emerald-300 ring-offset-1' : ''
                }`}
              >
                <FilterSearchIcon />
                <span>{t('guestsCalendar.find')}</span>
              </button>
            </div>
          </form>

          {guestsCalendarLoading ? (
            <div className="text-center py-12 text-gray-500">{t('bookings.loading')}</div>
          ) : (
            <>
              <div className="grid grid-cols-7 gap-1 mb-2 text-center text-xs font-semibold text-gray-600">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((wd) => (
                  <div key={wd}>{t(`guestsCalendar.weekday.${wd.toLowerCase()}`)}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {weeks.flat().map((dateKey, idx) => {
                  if (!dateKey) return <div key={`empty-${idx}`} className="aspect-square" />
                  const guests = guestsCalendarDates?.[dateKey] ?? 0
                  const [, , d] = dateKey.split('-')
                  return (
                    <div
                      key={dateKey}
                      className={`aspect-square border rounded-lg p-1 flex flex-col items-center justify-center cursor-pointer ${
                        guestsCalendarSelectedDate === dateKey
                          ? 'bg-emerald-100 border-[#08964c]'
                          : 'bg-gray-50 border-gray-200'
                      }`}
                      onClick={() => fetchGuestsCalendarDayDetails(dateKey)}
                    >
                      <span className="text-xs text-gray-600">{d}</span>
                      <span className="text-sm font-bold text-black">{guests}</span>
                    </div>
                  )
                })}
              </div>
              <p className="mt-4 text-sm text-gray-600">{t('guestsCalendar.hint')}</p>
            </>
          )}
        </div>

        {guestsCalendarSelectedDate && (
          <div
            className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4"
            onClick={() => {
              setGuestsCalendarSelectedDate(null)
              setGuestsCalendarDayDetails(null)
            }}
          >
            <div
              className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[95vh] overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
                <h2 className="text-base md:text-lg font-semibold text-black">
                  დეტალები: {guestsCalendarSelectedDate}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setGuestsCalendarSelectedDate(null)
                    setGuestsCalendarDayDetails(null)
                  }}
                  className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-black"
                  aria-label={t('bookings.form.close')}
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <div className="p-4 overflow-y-auto flex-1">
                {guestsCalendarDayDetails && (
                  <div className="text-xs md:text-sm text-gray-600 mb-4">
                    სულ სტუმარი: <span className="font-semibold text-black">{guestsCalendarDayDetails.summary.totalGuests}</span>{' '}
                    ({guestsCalendarDayDetails.summary.bookingGuests} დაჯავშნებიდან,{' '}
                    {guestsCalendarDayDetails.summary.lessonGuests} გაკვეთილებიდან)
                  </div>
                )}
                {guestsCalendarDayLoading && (
                  <div className="text-sm text-gray-500 py-8 text-center">{t('bookings.loading')}</div>
                )}
                {!guestsCalendarDayLoading && guestsCalendarDayDetails && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <h3 className="text-sm font-semibold text-black mb-2">დაჯავშნები</h3>
                      {guestsCalendarDayDetails.bookings.length === 0 ? (
                        <p className="text-xs text-gray-500">დაჯავშნები არ არის ამ დღეზე.</p>
                      ) : (
                        <ul className="space-y-2 max-h-64 overflow-auto pr-1">
                          {guestsCalendarDayDetails.bookings.map((b) => (
                            <li
                              key={b.id}
                              className="border border-gray-200 rounded-lg px-3 py-2 text-xs md:text-sm text-black bg-gray-50"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">{b.customer}</span>
                                {b.bookingNumber && (
                                  <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                                    {b.bookingNumber}
                                  </span>
                                )}
                              </div>
                              <div className="text-gray-600 mt-0.5">{b.equipment}</div>
                              {b.numberOfPeople !== null && (
                                <div className="text-gray-600 mt-0.5">
                                  სტუმრები: <span className="font-medium">{b.numberOfPeople}</span>
                                </div>
                              )}
                              <div className="text-gray-500 mt-0.5">
                                სტატუსი: <span className="font-medium">{b.status}</span>
                              </div>
                              <div className="text-gray-500 mt-0.5">
                                ფასი: <span className="font-medium">{formatCurrency(b.totalPrice)}</span>
                              </div>
                              <div className="text-gray-400 mt-0.5">
                                {b.phoneNumber} • {b.email}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-black mb-2">გაკვეთილები</h3>
                      {guestsCalendarDayDetails.lessons.length === 0 ? (
                        <p className="text-xs text-gray-500">გაკვეთილები არ არის ამ დღეზე.</p>
                      ) : (
                        <ul className="space-y-2 max-h-64 overflow-auto pr-1">
                          {guestsCalendarDayDetails.lessons.map((l) => (
                            <li
                              key={l.id}
                              className="border border-gray-200 rounded-lg px-3 py-2 text-xs md:text-sm text-black bg-gray-50"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">{l.customer}</span>
                                {l.bookingNumber && (
                                  <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                                    {l.bookingNumber}
                                  </span>
                                )}
                              </div>
                              <div className="text-gray-600 mt-0.5">{l.description}</div>
                              <div className="text-gray-600 mt-0.5">
                                დრო: {l.startTime} • {l.duration}h
                              </div>
                              {l.teacherName && (
                                <div className="text-gray-600 mt-0.5">ინსტრუქტორი: {l.teacherName}</div>
                              )}
                              <div className="text-gray-500 mt-0.5">
                                სტატუსი: <span className="font-medium">{l.status}</span>
                              </div>
                              <div className="text-gray-500 mt-0.5">
                                ფასი: <span className="font-medium">{formatCurrency(l.totalPrice)}</span>
                              </div>
                              <div className="text-gray-400 mt-0.5">
                                {l.phoneNumber} • {l.email}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </>
    )
  }

  const renderSettings = () => {
    return (
      <>
        <div className="mb-6 md:mb-8">
          <h1 className="text-lg md:text-xl font-bold text-black mb-1 md:mb-2">{t('settings.title')}</h1>
          <p className="text-sm md:text-base text-gray-600">{t('settings.subtitle')}</p>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4">{t('settings.general.title')}</h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-[16px] font-medium text-black mb-2">
                    {t('settings.general.siteName')}
                  </label>
                  <input
                    type="text"
                    defaultValue="SkiRental"
                    className="w-full border border-gray-300 rounded-lg px-4 py-2 text-[16px] text-black"
                  />
                </div>
          
              </div>
            </div>

            <div>
              <h2 className="text-[16px] font-semibold text-black mb-4">{t('lessons.bookingToggle.label')}</h2>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        lessonsEnabled
                          ? 'bg-emerald-100 text-[#08964c]'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {lessonsEnabled
                        ? t('lessons.bookingToggle.enabled')
                        : t('lessons.bookingToggle.disabled')}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-gray-600">
                    {lessonsEnabled
                      ? t('lessons.bookingToggle.enabledDesc')
                      : t('lessons.bookingToggle.disabledDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={lessonsSettingLoading || lessonsSettingSaving}
                  onClick={() => handleToggleLessonsEnabled(!lessonsEnabled)}
                  className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
                    lessonsEnabled
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-[#08964c] hover:bg-[#067a3e]'
                  }`}
                >
                  {lessonsSettingSaving
                    ? t('lessons.bookingToggle.saving')
                    : lessonsEnabled
                      ? t('lessons.bookingToggle.disableBtn')
                      : t('lessons.bookingToggle.enableBtn')}
                </button>
              </div>
              {lessonsSettingError && (
                <p className="mt-2 text-sm text-red-600">{lessonsSettingError}</p>
              )}
              <div className="mt-4">
                <LessonBlockedDatesCard
                  blockedDates={lessonBlockedDates}
                  todayYmd={getTbilisiDateYmd(0)}
                  locale={locale}
                  loading={lessonsSettingLoading}
                  saving={lessonBlockedDatesSaving}
                  error={lessonBlockedDatesError}
                  defaultExpanded
                  onUpdateDates={handleUpdateLessonBlockedDates}
                />
              </div>
            </div>

            <div>
              <h2 className="text-[16px] font-semibold text-black mb-4">
                {t('settings.whatsappReminders.title')}
              </h2>
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center flex-wrap gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          whatsappAutoRemindersEnabled
                            ? 'bg-emerald-100 text-[#08964c]'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {whatsappAutoRemindersEnabled
                          ? t('settings.whatsappReminders.enabled')
                          : t('settings.whatsappReminders.disabled')}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          whatsappConfigured
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {whatsappConfigured
                          ? t('settings.whatsappReminders.configured')
                          : t('settings.whatsappReminders.notConfigured')}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-gray-600">
                      {whatsappAutoRemindersEnabled
                        ? t('settings.whatsappReminders.enabledDesc')
                        : t('settings.whatsappReminders.disabledDesc')}
                    </p>
                    {!whatsappConfigured && (
                      <p className="mt-1 text-xs text-amber-700">
                        {t('settings.whatsappReminders.notConfiguredHint')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={lessonsSettingLoading || whatsappSettingSaving}
                    onClick={() => handleToggleWhatsappReminders(!whatsappAutoRemindersEnabled)}
                    className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-50 whitespace-nowrap ${
                      whatsappAutoRemindersEnabled
                        ? 'bg-red-600 hover:bg-red-700'
                        : 'bg-[#08964c] hover:bg-[#067a3e]'
                    }`}
                  >
                    {whatsappSettingSaving
                      ? t('settings.whatsappReminders.saving')
                      : whatsappAutoRemindersEnabled
                        ? t('settings.whatsappReminders.disableBtn')
                        : t('settings.whatsappReminders.enableBtn')}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-200">
                  <button
                    type="button"
                    disabled={whatsappRunLoading !== null}
                    onClick={() => handleRunWhatsappReminders(true)}
                    className="cursor-pointer rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-100 transition-colors disabled:opacity-50"
                  >
                    {whatsappRunLoading === 'dryRun'
                      ? t('settings.whatsappReminders.running')
                      : t('settings.whatsappReminders.previewBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={whatsappRunLoading !== null || !whatsappConfigured}
                    onClick={() => handleRunWhatsappReminders(false)}
                    className="cursor-pointer rounded-lg bg-[#08964c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#067a3e] transition-colors disabled:opacity-50"
                  >
                    {whatsappRunLoading === 'live'
                      ? t('settings.whatsappReminders.running')
                      : t('settings.whatsappReminders.sendNowBtn')}
                  </button>
                </div>

                {whatsappRunResult?.counts && (
                  <div className="rounded-lg border border-gray-200 bg-white p-3 text-xs text-gray-700 space-y-2">
                    <div className="font-semibold">
                      {t('settings.whatsappReminders.summary', {
                        mode: whatsappRunResult.dryRun ? 'Dry Run' : 'Live Send',
                        matched: whatsappRunResult.counts.matched,
                        sent: whatsappRunResult.counts.sent,
                        dryRun: whatsappRunResult.counts.dryRun,
                        skipped: whatsappRunResult.counts.skipped,
                        failed: whatsappRunResult.counts.failed,
                      })}
                    </div>
                    {whatsappRunResult.items && whatsappRunResult.items.length > 0 && (
                      <div className="max-h-48 overflow-y-auto space-y-1 border-t border-gray-100 pt-2">
                        {whatsappRunResult.items.map((it, idx) => (
                          <div
                            key={`${it.kind}-${it.bookingNumber}-${idx}`}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="truncate">
                              <span className="font-mono font-semibold">{it.bookingNumber}</span>{' '}
                              ({it.kind}, {it.locale}) — {it.customer} ({it.phone})
                            </span>
                            <span
                              className={`font-semibold whitespace-nowrap ${
                                it.status === 'sent'
                                  ? 'text-[#08964c]'
                                  : it.status === 'failed'
                                    ? 'text-red-600'
                                    : it.status === 'skipped'
                                      ? 'text-amber-700'
                                      : 'text-blue-700'
                              }`}
                            >
                              {it.status}
                              {it.error ? `: ${it.error}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {whatsappSettingError && (
                  <p className="text-sm text-red-600">{whatsappSettingError}</p>
                )}
              </div>
            </div>

            <div>
              <h2 className="text-[16px] font-semibold text-black mb-4">{t('settings.notifications.title')}</h2>
              <div className="space-y-4">
                <div className="flex items-center">
                  <input type="checkbox" id="email" className="mr-2" />
                  <label htmlFor="email" className="text-[16px] text-black">
                    {t('settings.notifications.email')}
                  </label>
                </div>
                <div className="flex items-center">
                  <input type="checkbox" id="sms" className="mr-2" />
                  <label htmlFor="sms" className="text-[16px] text-black">
                    {t('settings.notifications.sms')}
                  </label>
                </div>
              </div>
            </div>

            <button className="bg-[#08964c] text-white px-6 py-2 rounded-lg hover:bg-[#067a3e] transition-colors font-medium">
              {t('settings.save')}
            </button>
          </div>
        </div>
      </>
    )
  }

  const renderLessonPricing = () => {
    return (
      <>
        {/* Lesson Pricing Form Modal */}
        {showLessonPricingForm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
              <div className="p-4 sm:p-6">
                <div className="flex items-center justify-between mb-4 md:mb-6">
                  <h2 className="text-lg md:text-xl font-bold text-black">
                    {editingLessonPricing ? t('lessonPricing.edit') : t('lessonPricing.add')}
                  </h2>
                  <button
                    onClick={() => {
                      setShowLessonPricingForm(false)
                      setEditingLessonPricing(null)
                      setLessonPricingFormErrors({})
                      setLessonPricingFormData({ numberOfPeople: '', duration: '', price: '' })
                    }}
                    className="text-gray-500 hover:text-black"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <form onSubmit={handleLessonPricingSubmit} className="space-y-4">
                  <div>
                    <label className="block text-[16px] font-medium text-black mb-1">
                      {t('lessonPricing.form.numberOfPeople')} *
                    </label>
                    <select
                      value={lessonPricingFormData.numberOfPeople}
                      onChange={(e) => setLessonPricingFormData({ ...lessonPricingFormData, numberOfPeople: e.target.value })}
                      className={`w-full border rounded-lg px-4 py-2 text-black ${
                        lessonPricingFormErrors.numberOfPeople ? 'border-red-500' : 'border-gray-300'
                      }`}
                    >
                      <option value="">{t('lessonPricing.form.selectPeople')}</option>
                      <option value="1">1 {t('lessonPricing.people')}</option>
                      <option value="2">2 {t('lessonPricing.peoplePlural')}</option>
                      <option value="3">3 {t('lessonPricing.peoplePlural')}</option>
                      <option value="4">4 {t('lessonPricing.peoplePlural')}</option>
                    </select>
                    {lessonPricingFormErrors.numberOfPeople && (
                      <p className="text-red-500 text-xs mt-1">{lessonPricingFormErrors.numberOfPeople}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[16px] font-medium text-black mb-1">
                      {t('lessonPricing.form.duration')} *
                    </label>
                    <select
                      value={lessonPricingFormData.duration}
                      onChange={(e) => setLessonPricingFormData({ ...lessonPricingFormData, duration: e.target.value })}
                      className={`w-full border rounded-lg px-4 py-2 text-black ${
                        lessonPricingFormErrors.duration ? 'border-red-500' : 'border-gray-300'
                      }`}
                    >
                      <option value="">{t('lessonPricing.form.selectDuration')}</option>
                      <option value="1">1 {t('lessonPricing.hour')}</option>
                      <option value="2">2 {t('lessonPricing.hours')}</option>
                      <option value="3">3 {t('lessonPricing.hours')}</option>
                    </select>
                    {lessonPricingFormErrors.duration && (
                      <p className="text-red-500 text-xs mt-1">{lessonPricingFormErrors.duration}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[16px] font-medium text-black mb-1">
                      {t('lessonPricing.form.price')} *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={lessonPricingFormData.price}
                      onChange={(e) => setLessonPricingFormData({ ...lessonPricingFormData, price: e.target.value })}
                      className={`w-full border rounded-lg px-4 py-2 text-black ${
                        lessonPricingFormErrors.price ? 'border-red-500' : 'border-gray-300'
                      }`}
                    />
                    {lessonPricingFormErrors.price && (
                      <p className="text-red-500 text-xs mt-1">{lessonPricingFormErrors.price}</p>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-4">
                    <button
                      type="submit"
                      className="w-full sm:w-auto bg-[#08964c] text-white px-6 py-2 rounded-lg hover:bg-[#067a3e] transition-colors text-sm md:text-base font-medium"
                    >
                      {t('lessonPricing.save')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowLessonPricingForm(false)
                        setEditingLessonPricing(null)
                        setLessonPricingFormErrors({})
                        setLessonPricingFormData({ numberOfPeople: '', duration: '', price: '' })
                      }}
                      className="w-full sm:w-auto bg-gray-200 text-black px-6 py-2 rounded-lg hover:bg-gray-300 transition-colors text-sm md:text-base"
                    >
                      {t('lessonPricing.cancel')}
                    </button>
                  </div>
                </form>

                {editingBooking && editingBooking.type !== 'lesson' && (
                  <div className="mt-6 space-y-6">
                    <BookingPhotosManager
                      bookingId={editingBooking.id}
                      bookingNumber={editingBooking.bookingNumber}
                      defaultPhase={
                        ['PICKED_UP', 'RETURNED', 'COMPLETED'].includes(editingBooking.status)
                          ? 'RETURN'
                          : 'PICKUP'
                      }
                      onCountsChange={(counts) =>
                        handleBookingPhotoCountsChange(editingBooking.id, counts)
                      }
                    />
                    <BookingAgreementManager
                      entityId={editingBooking.id}
                      apiBaseUrl={`/api/admin/bookings/${editingBooking.id}/agreement`}
                      referenceLabel={editingBooking.bookingNumber}
                      customerName={editingBooking.customer}
                      phoneNumber={editingBooking.phoneNumber}
                      defaultLocale={locale}
                      onAgreementChange={(summary) =>
                        handleBookingAgreementChange(editingBooking.id, summary)
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="mb-6 md:mb-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-lg md:text-xl font-bold text-black mb-1 md:mb-2">{t('lessonPricing.title')}</h1>
              <p className="text-sm md:text-base text-black">{t('lessonPricing.subtitle')}</p>
            </div>
            <button
              onClick={() => {
                setEditingLessonPricing(null)
                setLessonPricingFormData({ numberOfPeople: '', duration: '', price: '' })
                setShowLessonPricingForm(true)
              }}
              className="w-full sm:w-auto bg-[#08964c] text-white px-4 py-2 rounded-lg hover:bg-[#067a3e] transition-colors text-sm md:text-base font-medium"
            >
              {t('lessonPricing.add')}
            </button>
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
          <div className="overflow-x-auto -mx-4 md:mx-0">
            <div className="inline-block min-w-full align-middle">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase tracking-wider">
                      {t('lessonPricing.table.people')}
                    </th>
                    <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase tracking-wider">
                      {t('lessonPricing.table.duration')}
                    </th>
                    <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase tracking-wider">
                      {t('lessonPricing.table.price')}
                    </th>
                    <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase tracking-wider">
                      {t('lessonPricing.table.actions')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lessonPricingLoading && (
                    <tr className="border-b border-gray-100">
                      <td className="py-3 px-4 text-[16px] text-black" colSpan={4}>
                        {t('lessonPricing.loading')}
                      </td>
                    </tr>
                  )}
                  {!lessonPricingLoading && lessonPricing.length === 0 && (
                    <tr className="border-b border-gray-100">
                      <td className="py-3 px-4 text-[16px] text-black" colSpan={4}>
                        {t('lessonPricing.empty')}
                      </td>
                    </tr>
                  )}
                  {!lessonPricingLoading &&
                    lessonPricing.map((item) => (
                      <tr key={item.id} className="bg-white border-b border-gray-100 hover:bg-gray-50">
                        <td className="px-3 py-3 text-xs md:text-sm text-black">
                          {item.numberOfPeople} {item.numberOfPeople === 1 ? t('lessonPricing.people') : t('lessonPricing.peoplePlural')}
                        </td>
                        <td className="px-3 py-3 text-xs md:text-sm text-black">
                          {item.duration} {item.duration === 1 ? t('lessonPricing.hour') : t('lessonPricing.hours')}
                        </td>
                        <td className="px-3 py-3 text-xs md:text-sm text-black">{formatCurrency(item.price)}</td>
                        <td className="px-3 py-3">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <button
                              onClick={() => handleEditLessonPricing(item)}
                              className="w-full sm:w-auto flex text-xs md:text-sm items-center justify-center px-3 md:px-4 py-2 md:py-3 rounded-lg transition-colors bg-[#08964c] text-white hover:bg-[#067a3e]"
                            >
                              {t('lessonPricing.edit')}
                            </button>
                            <button
                              onClick={() => handleDeleteLessonPricing(item.id)}
                              className="w-full sm:w-auto text-red-600 hover:text-red-700 text-xs md:text-sm px-3 py-2 text-center"
                            >
                              {t('lessonPricing.delete')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </>
    )
  }

  const renderTeachers = () => {
    return (
      <>
        <div className="mb-6 md:mb-8">
          <h1 className="text-lg md:text-xl font-bold text-black mb-1 md:mb-2">{t('teachers.title')}</h1>
          <p className="text-sm md:text-base text-black">{t('teachers.subtitle')}</p>
        </div>

        {showTeacherForm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6">
              <h2 className="text-lg font-bold text-black mb-4">
                {editingTeacher ? t('teachers.edit') : t('teachers.add')}
              </h2>
              <form onSubmit={handleTeacherSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-black mb-1">{t('teachers.firstname')} *</label>
                  <input
                    type="text"
                    value={teacherFormData.firstname}
                    onChange={(e) => setTeacherFormData({ ...teacherFormData, firstname: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 text-sm text-black ${
                      teacherFormErrors.firstname ? 'border-red-500' : 'border-gray-300'
                    }`}
                  />
                  {teacherFormErrors.firstname && (
                    <p className="text-red-500 text-xs mt-1">{teacherFormErrors.firstname}</p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-black mb-1">{t('teachers.lastname')} *</label>
                  <input
                    type="text"
                    value={teacherFormData.lastname}
                    onChange={(e) => setTeacherFormData({ ...teacherFormData, lastname: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 text-sm text-black ${
                      teacherFormErrors.lastname ? 'border-red-500' : 'border-gray-300'
                    }`}
                  />
                  {teacherFormErrors.lastname && (
                    <p className="text-red-500 text-xs mt-1">{teacherFormErrors.lastname}</p>
                  )}
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    type="submit"
                    className="flex-1 px-4 py-2 rounded-lg bg-[#08964c] text-white hover:bg-[#067a3e] text-sm font-medium"
                  >
                    {editingTeacher ? t('teachers.save') : t('teachers.add')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTeacherForm(false)
                      setEditingTeacher(null)
                      setTeacherFormData({ firstname: '', lastname: '' })
                      setTeacherFormErrors({})
                    }}
                    className="px-4 py-2 rounded-lg border border-gray-300 text-black hover:bg-gray-50 text-sm"
                  >
                    {t('lessonPricing.cancel')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <div className="mb-4">
          <button
            onClick={() => {
              setEditingTeacher(null)
              setTeacherFormData({ firstname: '', lastname: '' })
              setTeacherFormErrors({})
              setShowTeacherForm(true)
            }}
            className="px-4 py-2 rounded-lg bg-[#08964c] text-white hover:bg-[#067a3e] text-sm font-medium"
          >
            {t('teachers.add')}
          </button>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-100">
              <thead>
                <tr className="bg-gray-50">
                  <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase">{t('teachers.firstname')}</th>
                  <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase">{t('teachers.lastname')}</th>
                  <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase">{t('teachers.lessonsCount')}</th>
                  <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase">{t('teachers.scheduleLink')}</th>
                  <th className="px-3 py-3 text-left text-xs md:text-sm font-semibold text-black uppercase">{t('lessons.table.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {teachersLoading && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-sm text-black" colSpan={5}>{t('teachers.loading')}</td>
                  </tr>
                )}
                {!teachersLoading && teachers.length === 0 && (
                  <tr className="border-b border-gray-100">
                    <td className="py-3 px-4 text-sm text-black" colSpan={5}>{t('teachers.empty')}</td>
                  </tr>
                )}
                {!teachersLoading &&
                  teachers.map((teacher) => (
                    <tr key={teacher.id} className="bg-white border-b border-gray-100 hover:bg-gray-50">
                      <td className="px-3 py-3 text-sm text-black">{teacher.firstname}</td>
                      <td className="px-3 py-3 text-sm text-black">{teacher.lastname}</td>
                      <td className="px-3 py-3 text-sm text-black">{teacher.lessonsCount ?? 0}</td>
                      <td className="px-3 py-3">
                        {teacher.scheduleToken ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopyTeacherScheduleLink(teacher)}
                              className="text-xs px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-[#08964c] hover:bg-emerald-100 font-medium whitespace-nowrap"
                            >
                              {copiedTeacherLinkId === teacher.id
                                ? `✓ ${t('teachers.linkCopied')}`
                                : t('teachers.copyLink')}
                            </button>
                            <a
                              href={`/${locale}/instructor/${teacher.scheduleToken}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-800 hover:bg-gray-100 font-medium whitespace-nowrap"
                            >
                              {t('teachers.openLink')}
                            </a>
                            <button
                              type="button"
                              disabled={rotatingTeacherLinkId === teacher.id}
                              onClick={() => handleResetTeacherScheduleLink(teacher)}
                              className="text-xs px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 disabled:opacity-50 font-medium whitespace-nowrap"
                            >
                              {t('teachers.resetLink')}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleEditTeacher(teacher)}
                            className="text-xs md:text-sm px-3 py-2 rounded-lg bg-[#08964c] text-white hover:bg-[#067a3e]"
                          >
                            {t('lessonPricing.edit')}
                          </button>
                          <button
                            onClick={() => handleDeleteTeacher(teacher.id)}
                            className="text-xs md:text-sm text-red-600 hover:text-red-700"
                          >
                            {t('teachers.delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </>
    )
  }

  const renderPrices = () => {
    // Helper function to convert camelCase to spaced words
    const formatCamelCase = (text: string): string => {
      if (!text) return text
      // Replace camelCase with spaces
      return text
        .replace(/([a-z])([A-Z])/g, '$1 $2') // Add space before capital letters
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2') // Handle consecutive capitals
        .trim()
    }

    const priceKeys = [
      'skiSetStandard', 'skiSetProfessional', 'skiSetKidsStandard',
      'skiStandard', 'skiProfessional', 'skiBootsStandard',
      'snowboardSetStandard', 'snowboardSetKidsStandard', 'snowboardSetProfessional',
      'boardStandard', 'boardProfessional', 'snowboardBootsStandard',
      'gogglesStandard', 'helmetStandard', 'polesStandard', 'glovesStandard',
      'jacket', 'pants', 'sledge', 'instructor', 'repairService'
    ]

    const defaultPrices: Record<string, { type: string; includes: string; price: string }> = {
      skiSetStandard: { type: 'standard', includes: 'includesSkiBootsPoles', price: '50 ₾' },
      skiSetProfessional: { type: 'professional', includes: 'includesSkiBootsPoles', price: '60-150 ₾' },
      skiSetKidsStandard: { type: 'standard', includes: 'includesSkiBootsPoles', price: '40 ₾' },
      skiStandard: { type: 'standard', includes: 'includesSkiOnly', price: '40 ₾' },
      skiProfessional: { type: 'professional', includes: 'includesSkiOnly', price: '70 ₾' },
      skiBootsStandard: { type: 'standard', includes: 'includesBootsOnly', price: '30 ₾' },
      snowboardSetStandard: { type: 'standard', includes: 'includesBoardBoots', price: '70 ₾' },
      snowboardSetKidsStandard: { type: 'standard', includes: 'includesBoardBoots', price: '60 ₾' },
      snowboardSetProfessional: { type: 'professional', includes: 'includesBoardBoots', price: '90-150 ₾' },
      boardStandard: { type: 'standard', includes: 'includesBoardOnly', price: '50 ₾' },
      boardProfessional: { type: 'professional', includes: 'includesBoardOnly', price: '70 ₾' },
      snowboardBootsStandard: { type: 'standard', includes: 'includesBootsOnly', price: '40 ₾' },
      gogglesStandard: { type: 'accessory', includes: 'accessory', price: '10 ₾' },
      helmetStandard: { type: 'accessory', includes: 'accessory', price: '10 ₾' },
      polesStandard: { type: 'accessory', includes: 'accessory', price: '10 ₾' },
      glovesStandard: { type: 'accessory', includes: 'accessory', price: '10 ₾' },
      jacket: { type: 'clothes', includes: 'clothes', price: '20 ₾' },
      pants: { type: 'clothes', includes: 'clothes', price: '20 ₾' },
      sledge: { type: 'forSnow', includes: 'forSnow', price: '30 ₾' },
      instructor: { type: 'forOnePerson', includes: 'forOnePerson', price: '120 ₾' },
      repairService: { type: 'service', includes: 'repairIncludes', price: '120 ₾' }
    }

    const handlePriceChange = (itemKey: string, field: string, value: string) => {
      setEditingPrices(prev => ({
        ...prev,
        [itemKey]: {
          ...(prev[itemKey] || (prices.find(p => p.itemKey === itemKey) || defaultPrices[itemKey as keyof typeof defaultPrices])),
          [field]: value
        }
      }))
    }

    const handleSavePrices = () => {
      const pricesToSave = priceKeys.map(itemKey => {
        const edited = editingPrices[itemKey]
        const existing = prices.find(p => p.itemKey === itemKey)
        const defaultPrice = defaultPrices[itemKey as keyof typeof defaultPrices]
        
        return {
          itemKey,
          type: edited?.type || existing?.type || defaultPrice.type,
          includes: edited?.includes || existing?.includes || defaultPrice.includes,
          price: edited?.price || existing?.price || defaultPrice.price
        }
      })
      
      handlePricesSubmit(pricesToSave)
    }

    return (
      <>
        <div className="mb-6 md:mb-8">
          <h1 className="text-lg md:text-xl font-bold text-black mb-1 md:mb-2">{t('prices.title')}</h1>
          <p className="text-sm md:text-base text-gray-600">{t('prices.subtitle')}</p>
        </div>

        {pricesLoading ? (
          <div className="text-center py-20">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-[#08964c]"></div>
            <p className="mt-4 text-black text-[16px]">{t('prices.loading')}</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-6">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-[#08964c]">
                  <tr>
                    <th className="px-4 py-3 text-left text-white font-semibold text-sm md:text-base">{t('prices.item')}</th>
                    <th className="px-4 py-3 text-left text-white font-semibold text-sm md:text-base">{t('prices.type')}</th>
                    <th className="px-4 py-3 text-left text-white font-semibold text-sm md:text-base">{t('prices.includes')}</th>
                    <th className="px-4 py-3 text-left text-white font-semibold text-sm md:text-base">{t('prices.price')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {priceKeys.map((itemKey) => {
                    const existing = prices.find(p => p.itemKey === itemKey)
                    const defaultPrice = defaultPrices[itemKey as keyof typeof defaultPrices]
                    const edited = editingPrices[itemKey]
                    const current = edited || existing || { itemKey, ...defaultPrice }

                    return (
                      <tr key={itemKey} className="hover:bg-gray-50">
                        <td className="px-4 py-3 text-sm md:text-base text-black font-medium">
                          {t(`prices.${itemKey}`)}
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="text"
                            value={current.type}
                            onChange={(e) => handlePriceChange(itemKey, 'type', e.target.value)}
                            className="w-full border border-gray-300 rounded px-2 py-1 text-sm md:text-base text-black"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="text"
                            value={current.includes}
                            onChange={(e) => handlePriceChange(itemKey, 'includes', e.target.value)}
                            className="w-full border border-gray-300 rounded px-2 py-1 text-sm md:text-base text-black"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="text"
                            value={current.price}
                            onChange={(e) => handlePriceChange(itemKey, 'price', e.target.value)}
                            className="w-full border border-gray-300 rounded px-2 py-1 text-sm md:text-base text-black"
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-6 flex justify-end">
              <button
                onClick={handleSavePrices}
                disabled={submittingPrices}
                className="bg-[#08964c] text-white px-6 py-2 rounded-lg hover:bg-[#067a3e] transition-colors disabled:opacity-50"
              >
                {submittingPrices ? t('prices.saving') : t('prices.save')}
              </button>
            </div>
          </div>
        )}
      </>
    )
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return renderDashboard()
      case 'bookings':
        return renderBookings()
      case 'directVisitors':
        return (
          <DirectVisitorsTab
            autoOpenAdd={directVisitorAutoOpenAdd}
            onAutoOpenAddHandled={() => setDirectVisitorAutoOpenAdd(false)}
            initialSearch={directVisitorInitialSearch}
            onInitialSearchHandled={() => setDirectVisitorInitialSearch('')}
          />
        )
      case 'lessons':
        return renderLessons()
      case 'specials':
        return (
          <SpecialsTab
            onNotificationsRefresh={() => fetchNotifications(false)}
            initialSearch={specialInitialSearch}
            onInitialSearchHandled={() => setSpecialInitialSearch('')}
          />
        )
      case 'equipment':
        return renderEquipment()
      case 'customers':
        return renderCustomers()
      case 'reports':
        return renderReports()
      case 'guestsCalendar':
        return renderGuestsCalendar()
      case 'settings':
        return renderSettings()
      case 'lessonPricing':
        return renderLessonPricing()
      case 'teachers':
        return renderTeachers()
      case 'prices':
        return renderPrices()
      default:
        return renderDashboard()
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 md:flex md:items-stretch">
      {/* Mobile Menu Button */}
      <button
        onClick={() => setSidebarOpen(!sidebarOpen)}
        className="fixed top-[70px] left-4 z-50 md:hidden bg-white p-2 rounded-lg shadow-lg"
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      {/* Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar (compact, sticky below header on desktop with no scrollbar) */}
      <aside
        className={`fixed inset-y-0 left-0 top-16 w-60 bg-white shadow-lg z-40 transition-transform duration-300 flex flex-col overflow-y-auto md:static md:inset-auto md:top-auto md:w-52 lg:w-56 md:shrink-0 md:border-r md:border-gray-200 md:shadow-none md:translate-x-0 md:overflow-visible ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="md:sticky md:top-16 flex flex-col">
          <div className="p-3">
            <Link href="/" className="md:hidden flex items-center space-x-2 mb-4 px-1">
              <span className="text-lg font-bold text-[#08964c]">SkiRental</span>
              <span className="text-xs text-black">{t('adminLabel')}</span>
            </Link>

            <nav className="space-y-1">
              {menuItems.map((item) => {
                let badgeCount = 0
                let badgeClass = 'bg-red-600 text-white'
                if (item.id === 'bookings') {
                  badgeCount = notifications?.pendingBookings ?? 0
                } else if (item.id === 'specials') {
                  badgeCount = notifications?.pendingSpecials ?? 0
                } else if (item.id === 'lessons') {
                  badgeCount = notifications?.pendingLessons ?? 0
                } else if (item.id === 'dashboard') {
                  badgeCount = (notifications?.overdueReturns ?? 0) + (notifications?.unassignedLessons ?? 0)
                  badgeClass = (notifications?.overdueReturns ?? 0) > 0 ? 'bg-red-600 text-white' : 'bg-amber-500 text-white'
                }

                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id)
                      setSidebarOpen(false)
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                      activeTab === item.id
                        ? 'bg-[#08964c] text-white'
                        : 'text-gray-700 hover:bg-emerald-50 hover:text-[#08964c]'
                    }`}
                  >
                    <span className="font-medium text-[13px] leading-tight">{t(item.labelKey)}</span>
                    {badgeCount > 0 && (
                      <span
                        className={`ml-2 shrink-0 px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                          activeTab === item.id ? 'bg-white text-[#08964c]' : badgeClass
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>
          </div>

          <div className="px-3 py-3 border-t border-gray-200 space-y-2">
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                soundEnabled
                  ? 'bg-emerald-50 text-[#08964c] border-emerald-200 hover:bg-emerald-100'
                  : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
              }`}
            >
              <span className="truncate">{soundEnabled ? t('alerts.soundOn') : t('alerts.soundOff')}</span>
              <span className="ml-1.5 shrink-0">{soundEnabled ? '🔔' : '🔕'}</span>
            </button>
            <Link
              href="/"
              className="flex items-center space-x-2 px-2.5 py-1 text-xs font-medium text-black hover:text-[#08964c] transition-colors"
            >
              <span>←</span>
              <span>{t('backToSite')}</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="w-full text-left px-2.5 py-1 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 transition-colors"
            >
              {loggingOut ? t('loggingOut') : t('logout')}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-3 sm:p-4 md:p-5 lg:p-6 pt-14 md:pt-6">
        <GlobalAdminSearch
          onSelectBooking={(bookingNumber, isSpecial) => {
            if (isSpecial) {
              setSpecialInitialSearch(bookingNumber)
              setActiveTab('specials')
              return
            }
            applyBookingsFilterValues({
              ...DEFAULT_BOOKINGS_FILTERS,
              search: bookingNumber,
            })
            setActiveTab('bookings')
          }}
          onSelectLesson={openLessonInLessonsTab}
          onSelectDirectVisitor={(query) => {
            setDirectVisitorInitialSearch(query)
            setActiveTab('directVisitors')
          }}
          onSelectTeacher={(teacherName) => {
            applyLessonsFilterValues({
              ...DEFAULT_LESSONS_FILTERS,
              search: teacherName,
            })
            setActiveTab('lessons')
          }}
        />
        {newBookingBanner && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#08964c] bg-emerald-50 px-4 py-3 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#08964c] animate-pulse" />
              <div>
                <div className="text-sm font-bold text-emerald-950">{t('alerts.newBookingTitle')}</div>
                <div className="text-xs sm:text-sm text-emerald-900">
                  {t('alerts.newBookingDesc', {
                    customer: newBookingBanner.customer,
                    bookingNumber: newBookingBanner.bookingNumber,
                  })}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (newBookingBanner.type === 'lesson') {
                    applyLessonsFilterValues({
                      ...DEFAULT_LESSONS_FILTERS,
                      status: 'PENDING',
                    })
                    setActiveTab('lessons')
                  } else if (newBookingBanner.isSpecial) {
                    setActiveTab('specials')
                  } else {
                    applyBookingsFilterValues({
                      ...DEFAULT_BOOKINGS_FILTERS,
                      status: 'PENDING',
                    })
                    setActiveTab('bookings')
                  }
                  setNewBookingBanner(null)
                }}
                className="px-3 py-1.5 rounded-lg bg-[#08964c] text-white text-xs font-semibold hover:bg-[#067a3e]"
              >
                {t('alerts.viewPending')}
              </button>
              <button
                type="button"
                onClick={() => setNewBookingBanner(null)}
                className="px-2 py-1 text-xs font-medium text-emerald-900 hover:text-black"
                aria-label={t('alerts.dismiss')}
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {success && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-lg bg-[#08964c] px-4 py-3 text-sm font-medium text-white shadow-sm">
            <span>{success}</span>
            <button type="button" onClick={() => setSuccess(null)} className="text-white/80 hover:text-white">
              ✕
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-lg bg-red-600 px-4 py-3 text-sm font-medium text-white shadow-sm">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-white/80 hover:text-white">
              ✕
            </button>
          </div>
        )}

        {renderContent()}

        {/* Booking Photos Modal */}
        {photosModalBooking && (
          <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[95vh] overflow-y-auto">
              <div className="p-4 sm:p-6">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div>
                    <div className="text-base md:text-lg font-bold text-black">
                      {photosModalBooking.customer}
                    </div>
                    {photosModalBooking.bookingNumber && (
                      <div className="font-mono text-xs font-semibold text-[#08964c]">
                        {photosModalBooking.bookingNumber}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPhotosModalBooking(null)}
                    className="text-gray-500 hover:text-black"
                    aria-label={t('bookingPhotos.close')}
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <BookingPhotosManager
                  bookingId={photosModalBooking.id}
                  bookingNumber={photosModalBooking.bookingNumber}
                  defaultPhase={photosModalBooking.defaultPhase}
                  onCountsChange={(counts) =>
                    handleBookingPhotoCountsChange(photosModalBooking.id, counts)
                  }
                />

                <div className="flex justify-end mt-5 pt-3 border-t border-gray-200">
                  <button
                    type="button"
                    onClick={() => setPhotosModalBooking(null)}
                    className="px-4 py-2 rounded-lg bg-gray-200 text-black hover:bg-gray-300 text-sm font-medium"
                  >
                    {t('bookingPhotos.close')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Booking Agreement Modal */}
        {agreementModalBooking && (
          <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[95vh] overflow-y-auto">
              <div className="p-4 sm:p-6">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div>
                    <div className="text-base md:text-lg font-bold text-black">
                      {agreementModalBooking.customer}
                    </div>
                    {agreementModalBooking.bookingNumber && (
                      <div className="font-mono text-xs font-semibold text-[#08964c]">
                        {agreementModalBooking.bookingNumber}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setAgreementModalBooking(null)}
                    className="text-gray-500 hover:text-black"
                    aria-label={t('bookingPhotos.close')}
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <BookingAgreementManager
                  entityId={agreementModalBooking.id}
                  apiBaseUrl={`/api/admin/bookings/${agreementModalBooking.id}/agreement`}
                  referenceLabel={agreementModalBooking.bookingNumber}
                  customerName={agreementModalBooking.customer}
                  phoneNumber={agreementModalBooking.phoneNumber}
                  defaultLocale={locale}
                  onAgreementChange={(summary) =>
                    handleBookingAgreementChange(agreementModalBooking.id, summary)
                  }
                />

                <div className="flex justify-end mt-5 pt-3 border-t border-gray-200">
                  <button
                    type="button"
                    onClick={() => setAgreementModalBooking(null)}
                    className="px-4 py-2 rounded-lg bg-gray-200 text-black hover:bg-gray-300 text-sm font-medium"
                  >
                    {t('bookingPhotos.close')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Instructor Clash Confirmation Modal */}
        {teacherClashModal && (
          <div
            className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4"
            onClick={() => setTeacherClashModal(null)}
          >
            <div
              className="bg-white rounded-xl shadow-xl max-w-md w-full p-5 sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2 text-amber-700 mb-2">
                <span className="text-lg">⚠</span>
                <h2 className="text-lg font-bold text-black">{t('lessons.clash.modalTitle')}</h2>
              </div>
              <p className="text-sm text-gray-700 mb-3">
                {t('lessons.clash.modalDescription', { teacher: teacherClashModal.teacherName })}
              </p>
              <ul className="space-y-2 mb-5 max-h-48 overflow-y-auto">
                {teacherClashModal.clashes.map((c) => (
                  <li
                    key={`${c.id}-${c.teacherId ?? ''}`}
                    className="border border-red-200 bg-red-50 rounded-lg px-3 py-2 text-xs sm:text-sm text-black"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span>{c.customer}</span>
                      {c.bookingNumber && (
                        <span className="font-mono text-xs text-red-700">{c.bookingNumber}</span>
                      )}
                    </div>
                    <div className="text-red-700 text-xs mt-0.5">
                      {c.startTime}–{c.endTime} ({c.duration}h)
                      {c.teacherName && teacherClashModal.teacherName.includes(',')
                        ? ` · ${c.teacherName}`
                        : ''}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex flex-col sm:flex-row gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setTeacherClashModal(null)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-black hover:bg-gray-50 text-sm font-medium"
                >
                  {t('lessons.clash.cancel')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleLessonTeachersChange(
                      teacherClashModal.lessonId,
                      teacherClashModal.pendingTeacherIds,
                      true,
                    )
                  }
                  className="px-4 py-2 rounded-lg bg-[#08964c] text-white hover:bg-[#067a3e] text-sm font-medium"
                >
                  {t('lessons.clash.assignAnyway')}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

export default AdminPage
