'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import MobileDateInput from '@/components/MobileDateInput'
import { getTodayTbilisiYmd } from '@/lib/date-range'
import { formatGelCurrency, type VisitorStatsRange, type VisitorStatsResponse } from '@/lib/direct-visitors'

type Props = {
  refreshKey?: number
  defaultRange?: VisitorStatsRange
  onOpenDirectVisitors?: () => void
}

const RANGE_OPTIONS: VisitorStatsRange[] = ['today', 'week', 'month', 'all', 'custom']

export default function VisitorSourceStatsCard({
  refreshKey = 0,
  defaultRange = 'month',
  onOpenDirectVisitors,
}: Props) {
  const t = useTranslations('admin')
  const locale = useLocale()
  const todayYmd = getTodayTbilisiYmd()

  const [range, setRange] = useState<VisitorStatsRange>(defaultRange)
  const [draftCustomFrom, setDraftCustomFrom] = useState('')
  const [draftCustomTo, setDraftCustomTo] = useState('')
  const [appliedCustomFrom, setAppliedCustomFrom] = useState('')
  const [appliedCustomTo, setAppliedCustomTo] = useState('')
  const [customApplyVersion, setCustomApplyVersion] = useState(0)
  const [stats, setStats] = useState<VisitorStatsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestIdRef = useRef(0)

  const formatCurrency = useCallback(
    (amount: number) => formatGelCurrency(amount),
    [],
  )

  const handleApplyCustomDates = (e?: React.FormEvent) => {
    e?.preventDefault()
    let from = draftCustomFrom
    let to = draftCustomTo
    if (from && to && from > to) {
      ;[from, to] = [to, from]
    }
    setDraftCustomFrom(from)
    setDraftCustomTo(to)
    setAppliedCustomFrom(from)
    setAppliedCustomTo(to)
    setCustomApplyVersion((v) => v + 1)
  }

  const handleClearCustomDates = () => {
    setDraftCustomFrom('')
    setDraftCustomTo('')
    setAppliedCustomFrom('')
    setAppliedCustomTo('')
    setCustomApplyVersion((v) => v + 1)
  }

  const loadStats = useCallback(async () => {
    const requestId = ++requestIdRef.current
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({ range })
      if (range === 'custom') {
        if (appliedCustomFrom) params.set('dateFrom', appliedCustomFrom)
        if (appliedCustomTo) params.set('dateTo', appliedCustomTo)
      }
      const res = await fetch(`/api/admin/visitor-stats?${params.toString()}`, {
        cache: 'no-store',
      })
      if (!res.ok) {
        throw new Error('Failed to load visitor stats')
      }
      const data: VisitorStatsResponse = await res.json()
      if (requestId !== requestIdRef.current) return
      setStats(data)
    } catch (err) {
      if (requestId !== requestIdRef.current) return
      console.error(err)
      setError(t('visitorStats.loadError'))
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }, [range, appliedCustomFrom, appliedCustomTo, t])

  useEffect(() => {
    loadStats()
  }, [loadStats, refreshKey, customApplyVersion])

  const hasPendingCustomChanges =
    draftCustomFrom !== appliedCustomFrom || draftCustomTo !== appliedCustomTo

  const totalPeople = stats?.total.people ?? 0
  const websitePercent = stats?.website.percent ?? 0
  const directPercent = stats?.direct.percent ?? 0

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base md:text-lg font-bold text-black">{t('visitorStats.title')}</h2>
            {onOpenDirectVisitors && (
              <button
                type="button"
                onClick={onOpenDirectVisitors}
                className="text-xs font-semibold text-[#08964c] hover:text-[#067a3e] hover:underline"
              >
                {t('visitorStats.manageDirect')} →
              </button>
            )}
          </div>
          <p className="text-xs md:text-sm text-gray-600 mt-0.5">{t('visitorStats.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setRange(opt)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors border ${
                range === opt
                  ? 'bg-[#08964c] text-white border-[#08964c]'
                  : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-emerald-50 hover:text-[#08964c]'
              }`}
            >
              {t(`visitorStats.ranges.${opt}`)}
            </button>
          ))}
        </div>
      </div>

      {range === 'custom' && (
        <form
          onSubmit={handleApplyCustomDates}
          className="flex flex-wrap items-end gap-3 mb-4 p-3 rounded-lg bg-gray-50 border border-gray-200"
        >
          <div className="min-w-[165px] flex-1 sm:flex-initial sm:w-48">
            <span className="block text-xs font-medium text-gray-700 mb-1">
              {t('visitorStats.from')}
            </span>
            <MobileDateInput
              value={draftCustomFrom}
              onChange={setDraftCustomFrom}
              rangeStart={draftCustomFrom}
              rangeEnd={draftCustomTo}
              locale={locale}
              todayYmd={todayYmd}
              placeholder={t('visitorStats.selectDate')}
            />
          </div>
          <div className="min-w-[165px] flex-1 sm:flex-initial sm:w-48">
            <span className="block text-xs font-medium text-gray-700 mb-1">
              {t('visitorStats.to')}
            </span>
            <MobileDateInput
              value={draftCustomTo}
              onChange={setDraftCustomTo}
              rangeStart={draftCustomFrom}
              rangeEnd={draftCustomTo}
              align="right"
              locale={locale}
              todayYmd={todayYmd}
              placeholder={t('visitorStats.selectDate')}
            />
          </div>
          <div className="flex items-center gap-2 sm:ml-auto">
            {(draftCustomFrom || draftCustomTo || appliedCustomFrom || appliedCustomTo) && (
              <button
                type="button"
                onClick={handleClearCustomDates}
                className="min-h-[46px] inline-flex items-center justify-center px-4 rounded-xl border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 hover:border-gray-400 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors"
              >
                {t('visitorStats.clearDates')}
              </button>
            )}
            <button
              type="submit"
              className={`min-h-[46px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#08964c] text-white hover:bg-[#067a3e] text-sm font-semibold whitespace-nowrap cursor-pointer shadow-xs transition-all ${
                hasPendingCustomChanges ? 'ring-2 ring-emerald-300 ring-offset-1' : ''
              }`}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <span>{t('visitorStats.find')}</span>
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Stacked Percentage Bar */}
      <div className="mb-4">
        {loading && !stats ? (
          <div className="h-3 w-full rounded-full bg-gray-100 animate-pulse" />
        ) : totalPeople === 0 ? (
          <div className="rounded-lg bg-gray-50 border border-dashed border-gray-200 px-3 py-2.5 text-xs text-gray-500 text-center">
            {t('visitorStats.empty')}
          </div>
        ) : (
          <>
            <div className="h-3.5 w-full rounded-full overflow-hidden bg-gray-100 flex">
              {websitePercent > 0 && (
                <div
                  className="bg-[#08964c] h-full transition-all duration-300"
                  style={{ width: `${websitePercent}%` }}
                  title={`${t('visitorStats.websiteLabel')}: ${websitePercent}%`}
                />
              )}
              {directPercent > 0 && (
                <div
                  className="bg-sky-600 h-full transition-all duration-300"
                  style={{ width: `${directPercent}%` }}
                  title={`${t('visitorStats.directLabel')}: ${directPercent}%`}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#08964c]" />
                <span className="font-medium text-gray-800">
                  {t('visitorStats.websiteLabel')}:{' '}
                  <strong className="text-black">{websitePercent}%</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-sky-600" />
                <span className="font-medium text-gray-800">
                  {t('visitorStats.directLabel')}:{' '}
                  <strong className="text-black">{directPercent}%</strong>
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* 3 Comparison Stat Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4">
        {/* Website Card */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#08964c]">
              {t('visitorStats.websiteLabel')}
            </span>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#08964c] text-white">
              {loading && !stats ? '—' : `${websitePercent}%`}
            </span>
          </div>
          <div className="text-2xl font-bold text-black">
            {loading && !stats ? '—' : stats?.website.people ?? 0}{' '}
            <span className="text-xs font-medium text-gray-600">{t('visitorStats.peopleUnit')}</span>
          </div>
          <div className="text-xs text-gray-600 mt-1.5 space-y-0.5">
            <div>
              {t('visitorStats.rentalsAndLessons', {
                rentals: stats?.website.rentalsPeople ?? 0,
                lessons: stats?.website.lessonsPeople ?? 0,
              })}
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-emerald-200/70">
              <span>
                {t('visitorStats.ordersCount', { count: stats?.website.orders ?? 0 })}
              </span>
              <span className="font-semibold text-black">
                {formatCurrency(stats?.website.revenue ?? 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Direct Visitors Card */}
        <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3.5">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-sky-700">
              {t('visitorStats.directLabel')}
            </span>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-sky-600 text-white">
              {loading && !stats ? '—' : `${directPercent}%`}
            </span>
          </div>
          <div className="text-2xl font-bold text-black">
            {loading && !stats ? '—' : stats?.direct.people ?? 0}{' '}
            <span className="text-xs font-medium text-gray-600">{t('visitorStats.peopleUnit')}</span>
          </div>
          <div className="text-xs text-gray-600 mt-1.5 space-y-0.5">
            <div>{t('visitorStats.directSubtitle')}</div>
            <div className="flex items-center justify-between pt-1 border-t border-sky-200/70">
              <span>
                {t('visitorStats.ordersCount', { count: stats?.direct.orders ?? 0 })}
              </span>
              <span className="font-semibold text-black">
                {formatCurrency(stats?.direct.revenue ?? 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Total Card */}
        <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-gray-700">
              {t('visitorStats.totalLabel')}
            </span>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-gray-800 text-white">
              100%
            </span>
          </div>
          <div className="text-2xl font-bold text-black">
            {loading && !stats ? '—' : stats?.total.people ?? 0}{' '}
            <span className="text-xs font-medium text-gray-600">{t('visitorStats.peopleUnit')}</span>
          </div>
          <div className="text-xs text-gray-600 mt-1.5 space-y-0.5">
            <div>{t('visitorStats.combinedSubtitle')}</div>
            <div className="flex items-center justify-between pt-1 border-t border-gray-200">
              <span>
                {t('visitorStats.ordersCount', { count: stats?.total.orders ?? 0 })}
              </span>
              <span className="font-semibold text-[#08964c]">
                {formatCurrency(stats?.total.revenue ?? 0)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
