'use client'

import React, { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import BookingStatusEditor, {
  type StatusLookupResult,
} from '@/components/BookingStatusEditor'
import { formatItemSpecsSummary } from '@/lib/item-specs'

function statusBadgeStyle(status: string): string {
  if (status === 'CONFIRMED' || status === 'COMPLETED') {
    return 'bg-[#08964c] text-white'
  }
  if (status === 'PICKED_UP' || status === 'RETURNED') {
    return 'bg-[#08964c] text-white'
  }
  if (status === 'CANCELLED' || status === 'NO_SHOW') {
    return 'bg-red-100 text-red-700'
  }
  return 'bg-amber-100 text-amber-800'
}

function BookingStatusContent() {
  const searchParams = useSearchParams()
  const initialRef = searchParams.get('ref') || ''
  const locale = useLocale()
  const tStatus = useTranslations('bookingFlow.statusPage')
  const tFlow = useTranslations('bookingFlow')
  const tEquipment = useTranslations('admin.equipment.types')
  const tLessons = useTranslations('lessons')

  const [refCode, setRefCode] = useState(initialRef)
  const [contact, setContact] = useState('')
  const [verifiedContact, setVerifiedContact] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [result, setResult] = useState<StatusLookupResult | null>(null)

  useEffect(() => {
    if (initialRef) setRefCode(initialRef)
  }, [initialRef])

  const fetchBookingStatus = async (refValue: string, contactValue: string) => {
    const cleanRef = refValue.trim().toUpperCase()
    const cleanContact = contactValue.trim()
    const qs = new URLSearchParams({
      ref: cleanRef,
      contact: cleanContact,
    })
    const res = await fetch(`/api/bookings/status?${qs.toString()}`, {
      cache: 'no-store',
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      if (res.status === 404) {
        throw new Error(tStatus('notFound'))
      }
      throw new Error(data.message || tStatus('notFound'))
    }
    return data as StatusLookupResult
  }

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaveSuccess(null)
    setIsEditing(false)
    setConfirmingCancel(false)
    setCancelling(false)
    setCancelError(null)
    setResult(null)

    if (!refCode.trim() || !contact.trim()) {
      setError(tStatus('notFound'))
      return
    }

    setLoading(true)
    try {
      const cleanContact = contact.trim()
      const data = await fetchBookingStatus(refCode, cleanContact)
      setResult(data)
      setVerifiedContact(cleanContact)
    } catch (err) {
      setError(err instanceof Error ? err.message : tStatus('notFound'))
    } finally {
      setLoading(false)
    }
  }

  const handleLocked = async (lockMessage: string) => {
    setIsEditing(false)
    setSaveSuccess(null)
    setError(lockMessage || tStatus('editLockedError'))
    if (result && verifiedContact) {
      try {
        const refreshed = await fetchBookingStatus(result.bookingNumber, verifiedContact)
        setResult(refreshed)
      } catch {
        // Keep existing result displayed alongside error notice
      }
    }
  }

  const handleConfirmCancel = async () => {
    if (!result || !verifiedContact || cancelling) return
    setCancelling(true)
    setCancelError(null)
    setSaveSuccess(null)

    try {
      const res = await fetch('/api/bookings/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cancel',
          ref: result.bookingNumber,
          contact: verifiedContact,
        }),
      })
      const data = await res.json().catch(() => ({}))

      if (res.status === 409) {
        setConfirmingCancel(false)
        setCancelError(
          data?.code === 'ALREADY_CANCELLED'
            ? tStatus('alreadyCancelledError')
            : tStatus('cancelNotAllowedError'),
        )
        try {
          const refreshed = await fetchBookingStatus(result.bookingNumber, verifiedContact)
          setResult(refreshed)
        } catch {
          // Keep existing result displayed alongside error notice
        }
        return
      }

      if (!res.ok) {
        setCancelError(data?.message || tStatus('cancelFailedError'))
        return
      }

      setResult(data as StatusLookupResult)
      setConfirmingCancel(false)
      setIsEditing(false)
      setCancelError(null)
      setError(null)
      setSaveSuccess(tStatus('cancelSuccess'))
    } catch {
      setCancelError(tStatus('cancelFailedError'))
    } finally {
      setCancelling(false)
    }
  }

  const formatDateOnly = (iso: string) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return iso
    return d.toISOString().slice(0, 10)
  }

  return (
    <div className="min-h-[75vh] bg-slate-50 py-12 sm:py-16">
      <div className="mx-auto max-w-2xl px-4 sm:px-6">
        <div className="text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {tStatus('title')}
          </h1>
          <p className="mt-2.5 text-sm text-slate-500 sm:text-base">
            {tStatus('subtitle')}
          </p>
        </div>

        <form
          onSubmit={handleLookup}
          className="mt-8 space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs sm:p-8"
        >
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              {tStatus('referenceLabel')} *
            </label>
            <input
              type="text"
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder={tStatus('referencePlaceholder')}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 font-mono text-sm uppercase text-slate-900 focus:border-[#08964c] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              {tStatus('contactLabel')} *
            </label>
            <input
              type="text"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder={tStatus('contactPlaceholder')}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 focus:border-[#08964c] focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full cursor-pointer rounded-xl bg-[#08964c] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#067a3e] disabled:opacity-50"
          >
            {loading ? tStatus('checking') : tStatus('submit')}
          </button>
        </form>

        {result && (
          <div className="mt-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="text-xs text-slate-500">{tStatus('referenceLabel')}</div>
                <div className="font-mono text-xl font-bold text-slate-900">
                  {result.bookingNumber}
                </div>
              </div>
              <span
                className={`rounded-full px-3.5 py-1 text-xs font-semibold ${statusBadgeStyle(
                  result.status,
                )}`}
              >
                {tStatus(`statuses.${result.status}`)}
              </span>
            </div>

            {saveSuccess && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-[#067a3e]">
                {saveSuccess}
              </div>
            )}

            {cancelError && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {cancelError}
              </div>
            )}

            {(() => {
              const canCancel = Boolean(
                result.canCancel &&
                  (result.status === 'PENDING' || result.status === 'CONFIRMED'),
              )

              return (
                <>
                  {result.status === 'PENDING' && result.canEdit ? (
                    !isEditing && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">
                        <p className="text-xs font-medium text-amber-900 sm:text-sm">
                          {tStatus('canEditNote')}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSaveSuccess(null)
                              setError(null)
                              setCancelError(null)
                              setConfirmingCancel(false)
                              setIsEditing(true)
                            }}
                            className="cursor-pointer rounded-xl bg-[#08964c] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#067a3e] sm:text-sm"
                          >
                            {tStatus('editBooking')}
                          </button>
                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => {
                                setSaveSuccess(null)
                                setCancelError(null)
                                setConfirmingCancel(true)
                              }}
                              className="cursor-pointer rounded-xl border border-red-300 bg-white px-4 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-50 sm:text-sm"
                            >
                              {tStatus('cancelBooking')}
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  ) : result.status === 'CONFIRMED' ? (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-xs text-slate-600 sm:text-sm">
                        {tStatus('lockedConfirmedNote')}
                      </p>
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => {
                            setSaveSuccess(null)
                            setCancelError(null)
                            setConfirmingCancel(true)
                          }}
                          className="cursor-pointer rounded-xl border border-red-300 bg-white px-4 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-50 sm:text-sm"
                        >
                          {tStatus('cancelBooking')}
                        </button>
                      )}
                    </div>
                  ) : result.status === 'CANCELLED' ? (
                    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:text-sm">
                      {tStatus('cancelledNote')}
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:text-sm">
                      {tStatus('lockedOtherNote')}
                    </div>
                  )}

                  {confirmingCancel && canCancel && !isEditing && (
                    <div className="mt-4 rounded-xl border border-red-200 bg-red-50/70 p-4">
                      <h3 className="text-sm font-bold text-red-900">
                        {tStatus('cancelConfirmTitle')}
                      </h3>
                      <p className="mt-1 text-xs text-red-800/90 sm:text-sm">
                        {tStatus('cancelConfirmBody')}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={cancelling}
                          onClick={() => {
                            setConfirmingCancel(false)
                            setCancelError(null)
                          }}
                          className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
                        >
                          {tStatus('keepBooking')}
                        </button>
                        <button
                          type="button"
                          disabled={cancelling}
                          onClick={handleConfirmCancel}
                          className="cursor-pointer rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-red-700 disabled:opacity-50 sm:text-sm"
                        >
                          {cancelling ? tStatus('cancelling') : tStatus('confirmCancel')}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )
            })()}

            {isEditing && result.status === 'PENDING' && result.canEdit ? (
              <BookingStatusEditor
                booking={result}
                verifiedContact={verifiedContact}
                locale={locale}
                onSaved={(updated, nextContact) => {
                  setResult(updated)
                  setVerifiedContact(nextContact)
                  setContact(nextContact)
                  setIsEditing(false)
                  setError(null)
                  setSaveSuccess(tStatus('editSuccess'))
                }}
                onLocked={handleLocked}
                onCancel={() => {
                  setIsEditing(false)
                  setError(null)
                }}
              />
            ) : (
              <div className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">{tStatus('customer')}</span>
                  <span className="font-semibold text-slate-900">{result.customerName}</span>
                </div>

                {result.guests && result.guests.length > 1 && (
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-slate-500">{tFlow('guestsListTitle')}</span>
                    <span className="text-right font-medium text-slate-900">
                      {result.guests.join(', ')}
                    </span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span className="text-slate-500">{tFlow('rentalDuration')}</span>
                  <span className="font-semibold text-slate-900">
                    {formatDateOnly(result.startDate)}
                    {result.kind === 'booking' &&
                    formatDateOnly(result.endDate) !== formatDateOnly(result.startDate)
                      ? ` – ${formatDateOnly(result.endDate)}`
                      : ''}
                    {result.startTime ? ` • ${result.startTime}` : ''}
                  </span>
                </div>

                {result.kind === 'booking' && result.items.length > 0 && (
                  <div className="border-t border-slate-100 pt-3">
                    <div className="text-slate-500">{tStatus('itemsTitle')}</div>
                    <ul className="mt-1.5 space-y-1">
                      {result.items.map((item) => {
                        const specsText = formatItemSpecsSummary(item.details)
                        return (
                          <li key={item.id} className="font-medium text-slate-900">
                            <div>
                              {item.quantity}× {tEquipment(item.type) || item.type.replace(/_/g, ' ')}
                              {item.type === 'PROFESSIONAL_SNOWBOARD_SET'
                                ? ` (${item.price} ₾)`
                                : ''}
                              {item.description ? ` (${item.description})` : ''}
                              {!specsText && item.size ? ` — ${item.size}` : ''}
                            </div>
                            {specsText && (
                              <div className="mt-0.5 text-xs font-normal text-slate-500">
                                {specsText}
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}

                {result.kind === 'lesson' && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <div className="flex justify-between">
                      <span className="text-slate-500">{tStatus('lessonTitle')}</span>
                      <span className="font-medium text-slate-900">
                        {result.lessonType === 'SNOWBOARD'
                          ? tLessons('snowboard')
                          : tLessons('ski')}{' '}
                        ({result.duration}h, {result.numberOfPeople}p)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">{tStatus('instructor')}</span>
                      <span className="font-medium text-slate-900">
                        {result.teacherName || tStatus('unassigned')}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-bold text-slate-900">
                  <span>{tFlow('estimatedTotal')}</span>
                  <span className="text-[#08964c] tabular-nums">{result.totalPrice} ₾</span>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500">
              <span>{tStatus('needHelp')}</span>
              <a
                href={`https://wa.me/995577614151?text=${encodeURIComponent(
                  `Hi Ski Rent Fanatic! Question about booking ${result.bookingNumber}.`,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#08964c] hover:underline"
              >
                {tFlow('whatsappButton')} →
              </a>
            </div>
          </div>
        )}

        <div className="mt-6 text-center">
          <Link href="/booking" className="text-sm font-medium text-[#08964c] hover:underline">
            ← {tFlow('bookAnother')}
          </Link>
        </div>
      </div>
    </div>
  )
}

export default function BookingStatusPage() {
  return (
    <Suspense fallback={null}>
      <BookingStatusContent />
    </Suspense>
  )
}
