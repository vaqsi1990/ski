'use client'

import React, { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'

type Props = {
  blockedDates: string[]
  todayYmd: string
  locale: string
  loading?: boolean
  saving?: boolean
  error?: string | null
  defaultExpanded?: boolean
  onUpdateDates: (nextDates: string[]) => Promise<void>
}

type YearMonth = { y: number; m: number }

const LOCALE_COPY = {
  en: {
    months: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
    weekdays: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
    today: 'Today',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
  },
  ka: {
    months: [
      'იანვარი',
      'თებერვალი',
      'მარტი',
      'აპრილი',
      'მაისი',
      'ივნისი',
      'ივლისი',
      'აგვისტო',
      'სექტემბერი',
      'ოქტომბერი',
      'ნოემბერი',
      'დეკემბერი',
    ],
    weekdays: ['ორ', 'სა', 'ოთ', 'ხუ', 'პა', 'შა', 'კვ'],
    today: 'დღეს',
    prevMonth: 'წინა თვე',
    nextMonth: 'შემდეგი თვე',
  },
  ru: {
    months: [
      'Январь',
      'Февраль',
      'Март',
      'Апрель',
      'Май',
      'Июнь',
      'Июль',
      'Август',
      'Сентябрь',
      'Октябрь',
      'Ноябрь',
      'Декабрь',
    ],
    weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
    today: 'Сегодня',
    prevMonth: 'Предыдущий месяц',
    nextMonth: 'Следующий месяц',
  },
} as const

function parseYmd(value: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  return { y, m, d }
}

function formatYmd(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

function firstWeekdayMon0(y: number, m: number): number {
  const sun0 = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  return (sun0 + 6) % 7
}

function addMonths(y: number, m: number, delta: number): YearMonth {
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 }
}

export default function LessonBlockedDatesCard({
  blockedDates,
  todayYmd,
  locale,
  loading = false,
  saving = false,
  error = null,
  defaultExpanded = false,
  onUpdateDates,
}: Props) {
  const t = useTranslations('admin')
  const [expanded, setExpanded] = useState(defaultExpanded)

  const copy =
    locale === 'ka' ? LOCALE_COPY.ka : locale === 'ru' ? LOCALE_COPY.ru : LOCALE_COPY.en

  const todayParts = useMemo(() => parseYmd(todayYmd), [todayYmd])
  const [viewMonth, setViewMonth] = useState<YearMonth>(() => {
    if (todayParts) return { y: todayParts.y, m: todayParts.m }
    const now = new Date()
    return { y: now.getUTCFullYear(), m: now.getUTCMonth() + 1 }
  })

  const sortedBlockedDates = useMemo(
    () => Array.from(new Set(blockedDates)).sort((a, b) => a.localeCompare(b)),
    [blockedDates],
  )
  const blockedSet = useMemo(() => new Set(sortedBlockedDates), [sortedBlockedDates])
  const upcomingBlockedDates = useMemo(
    () => sortedBlockedDates.filter((d) => d >= todayYmd),
    [sortedBlockedDates, todayYmd],
  )

  const formatDisplayDate = (ymd: string): string => {
    const parts = parseYmd(ymd)
    if (!parts) return ymd
    const date = new Date(Date.UTC(parts.y, parts.m - 1, parts.d))
    return new Intl.DateTimeFormat(locale || undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(date)
  }

  const toggleDate = async (ymd: string) => {
    if (loading || saving) return
    const isBlocked = blockedSet.has(ymd)
    if (!isBlocked && ymd < todayYmd) return
    const next = isBlocked
      ? sortedBlockedDates.filter((d) => d !== ymd)
      : [...sortedBlockedDates, ymd].sort((a, b) => a.localeCompare(b))
    await onUpdateDates(next)
  }

  const handleClearAll = async () => {
    if (loading || saving || sortedBlockedDates.length === 0) return
    if (!confirm(t('lessons.blockedDates.clearAllConfirm'))) return
    await onUpdateDates([])
  }

  const totalDays = daysInMonth(viewMonth.y, viewMonth.m)
  const leadingBlanks = firstWeekdayMon0(viewMonth.y, viewMonth.m)

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center flex-wrap gap-2">
            <h2 className="text-sm md:text-base font-bold text-black">
              {t('lessons.blockedDates.title')}
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                upcomingBlockedDates.length > 0
                  ? 'bg-red-100 text-red-700'
                  : 'bg-gray-100 text-gray-600'
              }`}
            >
              {upcomingBlockedDates.length > 0
                ? t('lessons.blockedDates.countBadge', { count: upcomingBlockedDates.length })
                : t('lessons.blockedDates.none')}
            </span>
            {saving && (
              <span className="text-xs font-medium text-gray-500">
                {t('lessons.bookingToggle.saving')}
              </span>
            )}
          </div>
          <p className="text-xs text-gray-600 mt-0.5">{t('lessons.blockedDates.subtitle')}</p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="cursor-pointer self-start sm:self-auto px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-xs sm:text-sm font-semibold text-black hover:bg-gray-50 transition-colors whitespace-nowrap"
        >
          {expanded ? t('lessons.blockedDates.hide') : t('lessons.blockedDates.manage')}
        </button>
      </div>

      {!expanded && upcomingBlockedDates.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {upcomingBlockedDates.map((ymd) => (
            <span
              key={ymd}
              className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-800"
            >
              {formatDisplayDate(ymd)}
              <button
                type="button"
                disabled={loading || saving}
                onClick={() => toggleDate(ymd)}
                aria-label={ymd}
                className="cursor-pointer ml-0.5 leading-none text-red-600 hover:text-red-900 disabled:opacity-50"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {expanded && (
        <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Monthly Calendar */}
          <div className="max-w-sm">
            <div className="flex items-center justify-between gap-2 mb-3">
              <button
                type="button"
                aria-label={copy.prevMonth}
                onClick={() => setViewMonth((prev) => addMonths(prev.y, prev.m, -1))}
                className="cursor-pointer flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-base font-semibold text-gray-700 hover:bg-gray-50"
              >
                ‹
              </button>
              <div className="text-sm font-bold text-black">
                {copy.months[viewMonth.m - 1]} {viewMonth.y}
              </div>
              <button
                type="button"
                aria-label={copy.nextMonth}
                onClick={() => setViewMonth((prev) => addMonths(prev.y, prev.m, 1))}
                className="cursor-pointer flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-base font-semibold text-gray-700 hover:bg-gray-50"
              >
                ›
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center mb-1">
              {copy.weekdays.map((dayName) => (
                <div
                  key={dayName}
                  className="py-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400"
                >
                  {dayName}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: leadingBlanks }).map((_, idx) => (
                <div key={`blank-${idx}`} className="h-9" aria-hidden="true" />
              ))}
              {Array.from({ length: totalDays }).map((_, idx) => {
                const day = idx + 1
                const ymd = formatYmd(viewMonth.y, viewMonth.m, day)
                const isBlocked = blockedSet.has(ymd)
                const isPast = ymd < todayYmd
                const isToday = ymd === todayYmd
                const isDisabled = loading || saving || (isPast && !isBlocked)

                let cellClass = 'text-gray-800 hover:bg-red-50 hover:text-red-700'
                if (isBlocked) {
                  cellClass = 'bg-red-600 text-white font-bold hover:bg-red-700 shadow-xs'
                } else if (isPast) {
                  cellClass = 'cursor-not-allowed text-gray-300'
                } else if (isToday) {
                  cellClass = 'ring-1 ring-[#08964c] text-[#08964c] font-semibold hover:bg-red-50 hover:text-red-700'
                }

                return (
                  <button
                    key={ymd}
                    type="button"
                    disabled={isDisabled}
                    aria-pressed={isBlocked}
                    aria-label={ymd}
                    onClick={() => toggleDate(ymd)}
                    className={`cursor-pointer flex h-9 w-full items-center justify-center rounded-lg text-xs sm:text-sm tabular-nums transition-colors disabled:opacity-60 ${cellClass}`}
                  >
                    {day}
                  </button>
                )
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              {todayParts && (
                <button
                  type="button"
                  onClick={() => setViewMonth({ y: todayParts.y, m: todayParts.m })}
                  className="cursor-pointer rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-[#08964c] hover:bg-emerald-100"
                >
                  {copy.today}
                </button>
              )}
              <p className="text-[11px] text-gray-500 leading-snug text-right">
                {t('lessons.blockedDates.hint')}
              </p>
            </div>
          </div>

          {/* Blocked Dates List */}
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-gray-500">
                {t('lessons.blockedDates.upcomingBlocked')} ({sortedBlockedDates.length})
              </h3>
              {sortedBlockedDates.length > 0 && (
                <button
                  type="button"
                  disabled={loading || saving}
                  onClick={handleClearAll}
                  className="cursor-pointer text-xs font-semibold text-red-600 hover:text-red-700 underline disabled:opacity-50"
                >
                  {t('lessons.blockedDates.clearAll')}
                </button>
              )}
            </div>

            {sortedBlockedDates.length === 0 ? (
              <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50 px-4 py-6 text-xs sm:text-sm text-gray-500">
                {t('lessons.blockedDates.empty')}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {sortedBlockedDates.map((ymd) => {
                  const isPast = ymd < todayYmd
                  return (
                    <span
                      key={ymd}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        isPast
                          ? 'border-gray-200 bg-gray-100 text-gray-600'
                          : 'border-red-200 bg-red-50 text-red-800'
                      }`}
                    >
                      {formatDisplayDate(ymd)}
                      <button
                        type="button"
                        disabled={loading || saving}
                        onClick={() => toggleDate(ymd)}
                        aria-label={ymd}
                        className="cursor-pointer leading-none text-red-600 hover:text-red-900 disabled:opacity-50"
                      >
                        ×
                      </button>
                    </span>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
