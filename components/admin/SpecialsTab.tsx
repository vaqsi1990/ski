'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import BookingPhotosManager, {
  type BookingPhotoCounts,
} from '@/components/admin/BookingPhotosManager'
import BookingAgreementManager from '@/components/admin/BookingAgreementManager'
import { arePhotoCountsEqual } from '@/lib/booking-photos'
import { type AdminSortOption, addDaysYmd, getTodayTbilisiYmd } from '@/lib/date-range'
import { formatGelCurrency } from '@/lib/direct-visitors'
import { type AgreementSummary, areAgreementSummariesEqual } from '@/lib/rental-agreement'

type SpecialBookingParticipant = {
  firstName?: string
  lastName?: string
  email?: string
  phoneNumber?: string
  personalId?: string
}

type SpecialBookingDto = {
  id: string
  bookingNumber: string
  customer: string
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
  participants?: SpecialBookingParticipant[] | null
  numberOfPeople?: string | null
  equipment: string
  startDate: string
  endDate: string
  status: string
  paymentStatus: 'PAID' | 'UNPAID'
  totalPrice: number
  photoCounts?: BookingPhotoCounts
  agreement?: AgreementSummary
  createdAt: string
}

type Props = {
  onNotificationsRefresh?: () => void
}

const PAGE_SIZE = 20
const SPECIAL_TYPE_OPTIONS = [
  'STEP_ON',
  'SKI_TOUR',
  'SHORT_CARVING_SKIS',
  'SPLITBOARD_SETUP',
] as const

const BOOKING_STATUS_OPTIONS = [
  'PENDING',
  'CONFIRMED',
  'PICKED_UP',
  'RETURNED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
] as const

function statusBadgeClass(status: string): string {
  if (status === 'CONFIRMED') return 'bg-[#08964c] text-white'
  if (status === 'PICKED_UP') return 'bg-sky-600 text-white'
  if (status === 'RETURNED') return 'bg-teal-600 text-white'
  if (status === 'COMPLETED') return 'bg-emerald-100 text-emerald-900'
  if (status === 'PENDING') return 'bg-amber-500 text-white'
  if (status === 'NO_SHOW') return 'bg-slate-200 text-slate-800'
  if (status === 'CANCELLED') return 'bg-red-100 text-red-800'
  return 'bg-gray-100 text-gray-800'
}

function paymentBadgeClass(paymentStatus: string | null | undefined): string {
  if (paymentStatus === 'PAID') {
    return 'bg-[#08964c] text-white text-[16px] font-semibold'
  }
  return 'bg-red-600 text-white text-[16px] font-semibold'
}

export default function SpecialsTab({ onNotificationsRefresh }: Props) {
  const t = useTranslations('admin')
  const locale = useLocale()
  const todayYmd = getTodayTbilisiYmd()

  const [bookings, setBookings] = useState<SpecialBookingDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [productTypeFilter, setProductTypeFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [paymentFilter, setPaymentFilter] = useState<string>('all')
  const [dateFrom, setDateFrom] = useState<string>('')
  const [dateTo, setDateTo] = useState<string>('')
  const [sort, setSort] = useState<AdminSortOption>('upcoming')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: PAGE_SIZE,
    totalPages: 1,
  })

  const [viewingBooking, setViewingBooking] = useState<SpecialBookingDto | null>(null)
  const [photosModalBooking, setPhotosModalBooking] = useState<SpecialBookingDto | null>(null)
  const [agreementModalBooking, setAgreementModalBooking] = useState<SpecialBookingDto | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const buildQueryString = useCallback(
    (includePagination: boolean) => {
      const params = new URLSearchParams()
      params.set('special', 'only')
      if (productTypeFilter !== 'all') params.set('productType', productTypeFilter)
      if (statusFilter !== 'all') params.set('status', statusFilter)
      if (paymentFilter !== 'all') params.set('paymentStatus', paymentFilter)
      if (dateFrom) params.set('dateFrom', dateFrom)
      if (dateTo) params.set('dateTo', dateTo)
      if (search) params.set('search', search)
      params.set('sort', sort)
      if (includePagination) {
        params.set('page', String(page))
        params.set('limit', String(PAGE_SIZE))
      }
      return params.toString()
    },
    [productTypeFilter, statusFilter, paymentFilter, dateFrom, dateTo, search, sort, page],
  )

  const loadBookings = useCallback(
    async (isCancelled?: () => boolean) => {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch(`/api/admin/bookings?${buildQueryString(true)}`, {
          cache: 'no-store',
        })
        if (!res.ok) {
          throw new Error('Failed to load special bookings')
        }
        const json = await res.json()
        if (isCancelled?.()) return
        setBookings(json.bookings || [])
        if (json.pagination) {
          setPagination(json.pagination)
        }
      } catch (err) {
        if (isCancelled?.()) return
        console.error(err)
        setError(t('specials.loadError'))
      } finally {
        if (!isCancelled?.()) {
          setLoading(false)
        }
      }
    },
    [buildQueryString, t],
  )

  useEffect(() => {
    let cancelled = false
    void loadBookings(() => cancelled)
    return () => {
      cancelled = true
    }
  }, [loadBookings])

  const formatDate = useCallback(
    (value: string | null | undefined) => {
      if (!value) return '—'
      const d = new Date(value)
      if (Number.isNaN(d.getTime())) return value
      return new Intl.DateTimeFormat(locale || undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'Asia/Tbilisi',
      }).format(d)
    },
    [locale],
  )

  const handleStatusChange = async (id: string, newStatus: string) => {
    setError(null)
    setSuccess(null)
    try {
      const res = await fetch(`/api/admin/bookings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.message || 'Failed to update status')

      setBookings((prev) =>
        prev.map((b) => (b.id === id ? { ...b, status: newStatus } : b)),
      )
      setViewingBooking((prev) => (prev && prev.id === id ? { ...prev, status: newStatus } : prev))
      setSuccess(t('bookings.updateSuccess'))
      onNotificationsRefresh?.()
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : 'Failed to update status')
    }
  }

  const handlePaymentStatusChange = async (id: string, paymentStatus: 'PAID' | 'UNPAID') => {
    setError(null)
    setSuccess(null)
    try {
      const res = await fetch(`/api/admin/bookings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentStatus }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.message || 'Failed to update payment status')

      setBookings((prev) =>
        prev.map((b) => (b.id === id ? { ...b, paymentStatus } : b)),
      )
      setViewingBooking((prev) => (prev && prev.id === id ? { ...prev, paymentStatus } : prev))
      setSuccess(t('bookings.paymentStatus.updateSuccess'))
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : 'Failed to update payment status')
    }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm(t('specials.deleteConfirm'))) return
    setError(null)
    setSuccess(null)
    try {
      const res = await fetch(`/api/admin/bookings/${id}`, { method: 'DELETE' })
      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        throw new Error(json.message || 'Failed to delete booking')
      }
      setViewingBooking((prev) => (prev?.id === id ? null : prev))
      setPhotosModalBooking((prev) => (prev?.id === id ? null : prev))
      setAgreementModalBooking((prev) => (prev?.id === id ? null : prev))
      await loadBookings()
      onNotificationsRefresh?.()
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : 'Failed to delete booking')
    }
  }

  const handlePhotoCountsChange = useCallback(
    (bookingId: string, counts: BookingPhotoCounts) => {
      setBookings((prev) => {
        const target = prev.find((b) => b.id === bookingId)
        if (!target || arePhotoCountsEqual(target.photoCounts, counts)) return prev
        return prev.map((b) => (b.id === bookingId ? { ...b, photoCounts: counts } : b))
      })
      setViewingBooking((prev) =>
        prev && prev.id === bookingId && !arePhotoCountsEqual(prev.photoCounts, counts)
          ? { ...prev, photoCounts: counts }
          : prev,
      )
    },
    [],
  )

  const handleAgreementChange = useCallback(
    (bookingId: string, summary: AgreementSummary) => {
      setBookings((prev) => {
        const target = prev.find((b) => b.id === bookingId)
        if (!target || areAgreementSummariesEqual(target.agreement, summary)) return prev
        return prev.map((b) => (b.id === bookingId ? { ...b, agreement: summary } : b))
      })
      setViewingBooking((prev) =>
        prev && prev.id === bookingId && !areAgreementSummariesEqual(prev.agreement, summary)
          ? { ...prev, agreement: summary }
          : prev,
      )
    },
    [],
  )

  const handleExport = async () => {
    try {
      const res = await fetch(`/api/admin/bookings/export?${buildQueryString(false)}`)
      if (!res.ok) throw new Error('Export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `special_bookings_${todayYmd}.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      console.error(err)
      setError(t('bookings.exportError'))
    }
  }

  const hasActiveFilters =
    productTypeFilter !== 'all' ||
    statusFilter !== 'all' ||
    paymentFilter !== 'all' ||
    dateFrom !== '' ||
    dateTo !== '' ||
    sort !== 'upcoming' ||
    searchInput !== ''

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-3xl font-bold text-black">{t('specials.title')}</h1>
          <p className="text-xs md:text-sm text-gray-600 mt-1">{t('specials.subtitle')}</p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold border border-gray-300 bg-white text-black hover:bg-gray-50 self-start sm:self-auto"
        >
          {t('bookings.exportExcel')}
        </button>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-sm text-[#08964c]">
          {success}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-gray-700 mb-1">
              {t('specials.searchLabel')}
            </label>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('bookings.searchPlaceholder')}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-black bg-white focus:outline-none focus:ring-2 focus:ring-[#08964c]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              {t('specials.typeFilter')}
            </label>
            <select
              value={productTypeFilter}
              onChange={(e) => {
                setProductTypeFilter(e.target.value)
                setPage(1)
              }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-black bg-white"
            >
              <option value="all">{t('bookings.all')}</option>
              {SPECIAL_TYPE_OPTIONS.map((typeKey) => (
                <option key={typeKey} value={typeKey}>
                  {t(`equipment.types.${typeKey}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              {t('bookings.filter')}
            </label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPage(1)
              }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-black bg-white"
            >
              <option value="all">{t('bookings.all')}</option>
              {BOOKING_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {t(`bookings.status.${st.toLowerCase()}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              {t('bookings.paymentStatus.label')}
            </label>
            <select
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value)
                setPage(1)
              }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-black bg-white"
            >
              <option value="all">{t('bookings.paymentStatus.all')}</option>
              <option value="UNPAID">{t('bookings.paymentStatus.unpaid')}</option>
              <option value="PAID">{t('bookings.paymentStatus.paid')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              {t('bookings.sortBy')}
            </label>
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as AdminSortOption)
                setPage(1)
              }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-black bg-white"
            >
              <option value="upcoming">{t('bookings.sort.upcoming')}</option>
              <option value="created_desc">{t('bookings.sort.createdDesc')}</option>
              <option value="date_asc">{t('bookings.sort.dateAsc')}</option>
              <option value="date_desc">{t('bookings.sort.dateDesc')}</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(e) => {
                const v = e.target.value
                setDateFrom(v)
                if (v && dateTo && v > dateTo) setDateTo(v)
                setPage(1)
              }}
              className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm text-black bg-white"
              aria-label={t('bookings.dateFrom')}
            />
            <span className="text-xs text-gray-400">–</span>
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => {
                const v = e.target.value
                setDateTo(v)
                if (v && dateFrom && v < dateFrom) setDateFrom(v)
                setPage(1)
              }}
              className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm text-black bg-white"
              aria-label={t('bookings.dateTo')}
            />

            {[
              { key: 'today', label: t('bookings.today'), start: todayYmd, end: todayYmd },
              {
                key: 'tomorrow',
                label: t('bookings.tomorrow'),
                start: addDaysYmd(todayYmd, 1),
                end: addDaysYmd(todayYmd, 1),
              },
              {
                key: 'next7Days',
                label: t('bookings.next7Days'),
                start: todayYmd,
                end: addDaysYmd(todayYmd, 6),
              },
            ].map((preset) => {
              const active = dateFrom === preset.start && dateTo === preset.end
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => {
                    setDateFrom(preset.start)
                    setDateTo(preset.end)
                    setPage(1)
                  }}
                  className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${
                    active
                      ? 'bg-[#08964c] text-white border-[#08964c]'
                      : 'bg-gray-50 text-black border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setProductTypeFilter('all')
                setStatusFilter('all')
                setPaymentFilter('all')
                setDateFrom('')
                setDateTo('')
                setSort('upcoming')
                setSearchInput('')
                setSearch('')
                setPage(1)
              }}
              className="text-xs sm:text-sm px-3 py-1.5 rounded-lg border border-[#08964c] text-[#08964c] hover:bg-emerald-50 font-medium"
            >
              {t('bookings.resetFilters')}
            </button>
          )}
        </div>
      </div>

      {/* List */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-5">
        {loading ? (
          <div className="py-6 text-sm text-gray-600">{t('bookings.loading')}</div>
        ) : bookings.length === 0 ? (
          <div className="py-8 text-center text-sm text-gray-600">{t('specials.empty')}</div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {bookings.map((booking) => (
                <div
                  key={booking.id}
                  className="border border-gray-200 rounded-xl p-3.5 space-y-2.5 bg-white"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                      {booking.bookingNumber}
                    </span>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <select
                        value={booking.paymentStatus || 'UNPAID'}
                        onChange={(e) =>
                          handlePaymentStatusChange(
                            booking.id,
                            e.target.value as 'PAID' | 'UNPAID',
                          )
                        }
                        className={`px-2.5 py-0.5 rounded-full border-0 cursor-pointer ${paymentBadgeClass(booking.paymentStatus)}`}
                      >
                        <option value="UNPAID" className="bg-white text-black text-sm">
                          {t('bookings.paymentStatus.unpaid')}
                        </option>
                        <option value="PAID" className="bg-white text-black text-sm">
                          {t('bookings.paymentStatus.paid')}
                        </option>
                      </select>

                      <select
                        value={booking.status}
                        onChange={(e) => handleStatusChange(booking.id, e.target.value)}
                        className={`text-xs font-medium px-2.5 py-1 rounded-full border-0 ${statusBadgeClass(booking.status)}`}
                      >
                        {BOOKING_STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st} className="bg-white text-black">
                            {t(`bookings.status.${st.toLowerCase()}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="font-semibold text-sm text-black">{booking.customer}</div>
                    <div className="text-xs text-gray-700 mt-0.5">{booking.equipment}</div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-gray-600">
                    <span>
                      {formatDate(booking.startDate)} – {formatDate(booking.endDate)}
                    </span>
                    <span className="font-bold text-sm text-[#08964c]">
                      {formatGelCurrency(booking.totalPrice)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-100">
                    {booking.phoneNumber ? (
                      <a
                        href={`tel:${booking.phoneNumber}`}
                        className="text-xs text-[#08964c] font-medium"
                      >
                        {booking.phoneNumber}
                      </a>
                    ) : (
                      <span className="text-xs text-gray-400">—</span>
                    )}
                    <div className="flex items-center gap-2.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setViewingBooking(booking)}
                        className="font-medium text-gray-700 hover:text-black"
                      >
                        {t('bookings.view')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhotosModalBooking(booking)}
                        className="font-medium text-sky-700 hover:text-sky-800"
                      >
                        📷
                        {booking.photoCounts && booking.photoCounts.total > 0
                          ? ` (${booking.photoCounts.total})`
                          : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAgreementModalBooking(booking)}
                        className={`font-medium ${
                          booking.agreement?.status === 'SIGNED'
                            ? 'text-[#08964c]'
                            : booking.agreement?.status === 'PENDING'
                              ? 'text-amber-700'
                              : 'text-gray-700'
                        }`}
                      >
                        📄
                        {booking.agreement?.status === 'SIGNED'
                          ? ' ✓'
                          : booking.agreement?.status === 'PENDING'
                            ? ' ⏳'
                            : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(booking.id)}
                        className="font-medium text-red-600 hover:text-red-700"
                      >
                        {t('bookings.delete')}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 text-xs font-semibold text-black uppercase tracking-wider">
                    <th className="px-2 py-2.5 whitespace-nowrap">
                      {t('bookings.table.bookingNumber')}
                    </th>
                    <th className="px-2 py-2.5 whitespace-nowrap">
                      {t('bookings.table.customer')}
                    </th>
                    <th className="px-2 py-2.5 whitespace-nowrap">
                      {t('bookings.table.equipment')}
                    </th>
                    <th className="px-2 py-2.5 whitespace-nowrap">
                      {t('bookings.table.date')}
                    </th>
                    <th className="px-2 py-2.5 whitespace-nowrap">
                      {t('bookings.table.price')}
                    </th>
                    <th className="px-2 py-2.5 whitespace-nowrap">
                      {t('bookings.paymentStatus.label')}
                    </th>
                    <th className="px-2 py-2.5 whitespace-nowrap">
                      {t('bookings.table.status')}
                    </th>
                    <th className="px-2 py-2.5 whitespace-nowrap">
                      {t('bookings.table.actions')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((booking) => (
                    <tr
                      key={booking.id}
                      className="border-b border-gray-100 hover:bg-gray-50 align-top"
                    >
                      <td className="px-2 py-2.5 text-xs whitespace-nowrap">
                        <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                          {booking.bookingNumber}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-xs text-black max-w-[180px]">
                        <div className="font-medium break-words">{booking.customer}</div>
                        {booking.phoneNumber && (
                          <div className="text-[11px] text-gray-600 mt-0.5">
                            {booking.phoneNumber}
                          </div>
                        )}
                        {booking.email && (
                          <div className="text-[11px] text-gray-500 break-all">
                            {booking.email}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-xs text-black break-words max-w-[230px]">
                        {booking.equipment}
                      </td>
                      <td className="px-2 py-2.5 text-xs text-black whitespace-nowrap leading-snug">
                        <div>{formatDate(booking.startDate)}</div>
                        {booking.endDate &&
                          formatDate(booking.endDate) !== formatDate(booking.startDate) && (
                            <div className="text-[11px] text-gray-500">
                              → {formatDate(booking.endDate)}
                            </div>
                          )}
                      </td>
                      <td className="px-2 py-2.5 text-xs font-medium text-black whitespace-nowrap">
                        {formatGelCurrency(booking.totalPrice)}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        <select
                          value={booking.paymentStatus || 'UNPAID'}
                          onChange={(e) =>
                            handlePaymentStatusChange(
                              booking.id,
                              e.target.value as 'PAID' | 'UNPAID',
                            )
                          }
                          className={`px-2.5 py-1 rounded-full border-0 cursor-pointer ${paymentBadgeClass(booking.paymentStatus)}`}
                        >
                          <option value="UNPAID" className="bg-white text-black text-sm">
                            {t('bookings.paymentStatus.unpaid')}
                          </option>
                          <option value="PAID" className="bg-white text-black text-sm">
                            {t('bookings.paymentStatus.paid')}
                          </option>
                        </select>
                      </td>
                      <td className="px-2 py-2.5">
                        <select
                          value={booking.status}
                          onChange={(e) => handleStatusChange(booking.id, e.target.value)}
                          className={`text-xs font-medium px-2 py-1 rounded-full border-0 max-w-[132px] ${statusBadgeClass(booking.status)}`}
                        >
                          {BOOKING_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st} className="bg-white text-black">
                              {t(`bookings.status.${st.toLowerCase()}`)}
                            </option>
                          ))}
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
                          <button
                            type="button"
                            onClick={() => setPhotosModalBooking(booking)}
                            className="text-sky-700 hover:text-sky-800 font-medium whitespace-nowrap"
                          >
                            📷 {t('bookingPhotos.buttonLabel')}
                            {booking.photoCounts && booking.photoCounts.total > 0
                              ? ` (${booking.photoCounts.total})`
                              : ''}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAgreementModalBooking(booking)}
                            className={`font-medium whitespace-nowrap ${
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
                            onClick={() => handleDelete(booking.id)}
                            className="text-red-600 hover:text-red-800 font-medium whitespace-nowrap"
                          >
                            {t('bookings.delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-between gap-2 pt-4 mt-4 border-t border-gray-100 text-xs sm:text-sm">
                <span className="text-gray-600">
                  {t('bookings.pagination.pageOf', {
                    page: pagination.page,
                    totalPages: pagination.totalPages,
                  })}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-gray-300 text-black disabled:opacity-40"
                  >
                    {t('bookings.pagination.previous')}
                  </button>
                  <button
                    type="button"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-gray-300 text-black disabled:opacity-40"
                  >
                    {t('bookings.pagination.next')}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* View Special Booking Modal */}
      {viewingBooking && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[95vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
                  {viewingBooking.bookingNumber}
                </span>
                <h2 className="text-lg font-bold text-black">{viewingBooking.customer}</h2>
              </div>
              <button
                type="button"
                onClick={() => setViewingBooking(null)}
                className="text-gray-500 hover:text-black"
                aria-label={t('bookingPhotos.close')}
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <div className="text-xs text-gray-500">{t('bookings.table.phone')}</div>
                <div className="font-medium text-black">{viewingBooking.phoneNumber || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{t('bookings.table.email')}</div>
                <div className="font-medium text-black break-all">{viewingBooking.email || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{t('bookings.form.personalId')}</div>
                <div className="font-medium text-black">{viewingBooking.personalId || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{t('bookings.table.date')}</div>
                <div className="font-medium text-black">
                  {formatDate(viewingBooking.startDate)} – {formatDate(viewingBooking.endDate)}
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{t('bookings.table.price')}</div>
                <div className="font-bold text-[#08964c]">
                  {formatGelCurrency(viewingBooking.totalPrice)}
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-500 mb-1">
                  {t('bookings.paymentStatus.label')}
                </div>
                <select
                  value={viewingBooking.paymentStatus || 'UNPAID'}
                  onChange={(e) =>
                    handlePaymentStatusChange(
                      viewingBooking.id,
                      e.target.value as 'PAID' | 'UNPAID',
                    )
                  }
                  className={`px-3 py-1 rounded-full border-0 cursor-pointer ${paymentBadgeClass(viewingBooking.paymentStatus)}`}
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

            <div>
              <div className="text-xs text-gray-500 mb-1">{t('bookings.table.equipment')}</div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-black">
                {viewingBooking.equipment}
              </div>
            </div>

            <BookingPhotosManager
              bookingId={viewingBooking.id}
              bookingNumber={viewingBooking.bookingNumber}
              defaultPhase={
                ['PICKED_UP', 'RETURNED', 'COMPLETED'].includes(viewingBooking.status)
                  ? 'RETURN'
                  : 'PICKUP'
              }
              onCountsChange={(counts) => handlePhotoCountsChange(viewingBooking.id, counts)}
            />

            <BookingAgreementManager
              entityId={viewingBooking.id}
              apiBaseUrl={`/api/admin/bookings/${viewingBooking.id}/agreement`}
              referenceLabel={viewingBooking.bookingNumber}
              customerName={viewingBooking.customer}
              phoneNumber={viewingBooking.phoneNumber}
              defaultLocale={locale}
              onAgreementChange={(summary) => handleAgreementChange(viewingBooking.id, summary)}
            />

            <div className="flex justify-end pt-3 border-t border-gray-200">
              <button
                type="button"
                onClick={() => setViewingBooking(null)}
                className="px-4 py-2 rounded-lg bg-gray-200 text-black hover:bg-gray-300 text-sm font-medium"
              >
                {t('bookingPhotos.close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photos Modal */}
      {photosModalBooking && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[95vh] overflow-y-auto p-4 sm:p-6">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <div className="text-base md:text-lg font-bold text-black">
                  {photosModalBooking.customer}
                </div>
                <div className="font-mono text-xs font-semibold text-[#08964c]">
                  {photosModalBooking.bookingNumber}
                </div>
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
              defaultPhase={
                ['PICKED_UP', 'RETURNED', 'COMPLETED'].includes(photosModalBooking.status)
                  ? 'RETURN'
                  : 'PICKUP'
              }
              onCountsChange={(counts) => handlePhotoCountsChange(photosModalBooking.id, counts)}
            />
          </div>
        </div>
      )}

      {/* Agreement Modal */}
      {agreementModalBooking && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[95vh] overflow-y-auto p-4 sm:p-6">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <div className="text-base md:text-lg font-bold text-black">
                  {agreementModalBooking.customer}
                </div>
                <div className="font-mono text-xs font-semibold text-[#08964c]">
                  {agreementModalBooking.bookingNumber}
                </div>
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
                handleAgreementChange(agreementModalBooking.id, summary)
              }
            />
          </div>
        </div>
      )}
    </div>
  )
}
