'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'

export type MobileDateInputProps = {
  id?: string
  value: string
  min?: string
  max?: string
  disabledDates?: string[]
  onChange: (value: string) => void
  placeholder?: string
  hasError?: boolean
  disabled?: boolean
  locale?: string
  todayYmd?: string
  initialMonthYmd?: string
  rangeStart?: string
  rangeEnd?: string
  align?: 'left' | 'right'
}

type YmdParts = { y: number; m: number; d: number }
type YearMonth = { y: number; m: number }

type CalendarLocaleCopy = {
  months: readonly string[]
  shortMonths: readonly string[]
  weekdays: readonly string[]
  today: string
  clear: string
  close: string
  prevMonth: string
  nextMonth: string
}

const LOCALE_COPY: Record<'en' | 'ka' | 'ru', CalendarLocaleCopy> = {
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
    shortMonths: [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ],
    weekdays: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
    today: 'Today',
    clear: 'Clear',
    close: 'Close',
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
    shortMonths: [
      'იან',
      'თებ',
      'მარ',
      'აპრ',
      'მაი',
      'ივნ',
      'ივლ',
      'აგვ',
      'სექ',
      'ოქტ',
      'ნოე',
      'დეკ',
    ],
    weekdays: ['ორ', 'სა', 'ოთ', 'ხუ', 'პა', 'შა', 'კვ'],
    today: 'დღეს',
    clear: 'გასუფთავება',
    close: 'დახურვა',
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
    shortMonths: [
      'янв',
      'фев',
      'мар',
      'апр',
      'май',
      'июн',
      'июл',
      'авг',
      'сен',
      'окт',
      'ноя',
      'дек',
    ],
    weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
    today: 'Сегодня',
    clear: 'Очистить',
    close: 'Закрыть',
    prevMonth: 'Предыдущий месяц',
    nextMonth: 'Следующий месяц',
  },
}

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function resolveLocaleCopy(locale?: string): CalendarLocaleCopy {
  if (locale === 'ka' || locale === 'ru') return LOCALE_COPY[locale]
  return LOCALE_COPY.en
}

function parseYmd(value?: string | null): YmdParts | null {
  if (!value) return null
  const match = YMD_RE.exec(value.trim())
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null
  const check = new Date(Date.UTC(y, m - 1, d))
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null
  }
  return { y, m, d }
}

function formatYmd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

function firstWeekdayMon0(y: number, m: number): number {
  return (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
}

function addMonths(y: number, m: number, delta: number): YearMonth {
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1))
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1 }
}

function compareYearMonth(a: YearMonth, b: YearMonth): number {
  if (a.y !== b.y) return a.y - b.y
  return a.m - b.m
}

function clampYearMonth(
  target: YearMonth,
  minYm: YearMonth | null,
  maxYm: YearMonth | null,
): YearMonth {
  if (minYm && compareYearMonth(target, minYm) < 0) return minYm
  if (maxYm && compareYearMonth(target, maxYm) > 0) return maxYm
  return target
}

export default function MobileDateInput({
  id,
  value,
  min,
  max,
  disabledDates,
  onChange,
  placeholder = 'YYYY-MM-DD',
  hasError = false,
  disabled = false,
  locale,
  todayYmd,
  initialMonthYmd,
  rangeStart,
  rangeEnd,
  align = 'left',
}: MobileDateInputProps) {
  const copy = resolveLocaleCopy(locale)
  const containerRef = useRef<HTMLDivElement>(null)

  const minParts = useMemo(() => parseYmd(min), [min])
  const maxParts = useMemo(() => parseYmd(max), [max])
  const disabledDateSet = useMemo(() => new Set(disabledDates ?? []), [disabledDates])
  const minYm = useMemo<YearMonth | null>(
    () => (minParts ? { y: minParts.y, m: minParts.m } : null),
    [minParts],
  )
  const maxYm = useMemo<YearMonth | null>(
    () => (maxParts ? { y: maxParts.y, m: maxParts.m } : null),
    [maxParts],
  )

  const [open, setOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState<YearMonth>(() => {
    const anchor =
      parseYmd(value) ??
      parseYmd(initialMonthYmd) ??
      parseYmd(min) ??
      parseYmd(todayYmd)
    if (anchor) {
      return clampYearMonth({ y: anchor.y, m: anchor.m }, minYm, maxYm)
    }
    return { y: 2026, m: 1 }
  })

  useEffect(() => {
    if (!open) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target
      if (
        containerRef.current &&
        target instanceof Node &&
        !containerRef.current.contains(target)
      ) {
        setOpen(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown, { passive: true })

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
    }
  }, [open])

  const parsedValue = useMemo(() => parseYmd(value), [value])
  const displayLabel = parsedValue
    ? `${parsedValue.d} ${copy.shortMonths[parsedValue.m - 1]} ${parsedValue.y}`
    : ''

  const toggleOpen = () => {
    if (disabled) return
    if (!open) {
      const anchor =
        parseYmd(value) ??
        parseYmd(initialMonthYmd) ??
        parseYmd(min) ??
        parseYmd(todayYmd)
      const fallbackNow = new Date()
      const baseYm: YearMonth = anchor
        ? { y: anchor.y, m: anchor.m }
        : {
            y: fallbackNow.getUTCFullYear(),
            m: fallbackNow.getUTCMonth() + 1,
          }
      setViewMonth(clampYearMonth(baseYm, minYm, maxYm))
    }
    setOpen((prev) => !prev)
  }

  const prevMonthYm = addMonths(viewMonth.y, viewMonth.m, -1)
  const nextMonthYm = addMonths(viewMonth.y, viewMonth.m, 1)
  const canGoPrev = !minYm || compareYearMonth(prevMonthYm, minYm) >= 0
  const canGoNext = !maxYm || compareYearMonth(nextMonthYm, maxYm) <= 0

  const totalDays = daysInMonth(viewMonth.y, viewMonth.m)
  const leadingBlanks = firstWeekdayMon0(viewMonth.y, viewMonth.m)

  const canPickToday = Boolean(
    todayYmd &&
      parseYmd(todayYmd) &&
      (!min || todayYmd >= min) &&
      (!max || todayYmd <= max) &&
      !disabledDateSet.has(todayYmd),
  )

  const hasValidRange = Boolean(
    rangeStart &&
      rangeEnd &&
      parseYmd(rangeStart) &&
      parseYmd(rangeEnd) &&
      rangeEnd >= rangeStart,
  )

  const selectDate = (ymd: string) => {
    onChange(ymd)
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={placeholder}
        onClick={toggleOpen}
        className={`flex min-h-[46px] w-full cursor-pointer touch-manipulation items-center justify-between rounded-xl border bg-white px-4 py-2.5 text-left text-base transition-colors focus:border-[#08964c] focus:ring-1 focus:ring-[#08964c]/30 focus:outline-none sm:text-sm ${
          hasError ? 'border-red-500' : open ? 'border-[#08964c] ring-1 ring-[#08964c]/30' : 'border-slate-200'
        } ${disabled ? 'cursor-not-allowed bg-slate-100 opacity-60' : ''}`}
      >
        <span
          className={`truncate tabular-nums ${
            displayLabel ? 'font-medium text-slate-900' : 'text-slate-400'
          }`}
        >
          {displayLabel || placeholder}
        </span>
        <svg
          className="ml-2 h-4 w-4 shrink-0 text-slate-500"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
          <line x1="16" x2="16" y1="2" y2="6" />
          <line x1="8" x2="8" y1="2" y2="6" />
          <line x1="3" x2="21" y1="10" y2="10" />
        </svg>
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-[60] bg-black/35 sm:hidden"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          <div
            role="dialog"
            aria-modal="true"
            aria-label={placeholder}
            className={`fixed inset-x-4 top-1/2 z-[70] mx-auto max-w-[340px] -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:top-full sm:z-[60] sm:mt-2 sm:w-[312px] sm:translate-y-0 sm:shadow-xl ${
              align === 'right' ? 'sm:right-0 sm:left-auto' : 'sm:left-0'
            }`}
          >
            {/* Month Header */}
            <div className="mb-3 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={!canGoPrev}
                aria-label={copy.prevMonth}
                onClick={() => canGoPrev && setViewMonth(prevMonthYm)}
                className="flex h-9 w-9 cursor-pointer touch-manipulation items-center justify-center rounded-lg border border-slate-200 bg-white text-base font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-35"
              >
                ‹
              </button>

              <div className="text-sm font-bold text-slate-900">
                {copy.months[viewMonth.m - 1]} {viewMonth.y}
              </div>

              <button
                type="button"
                disabled={!canGoNext}
                aria-label={copy.nextMonth}
                onClick={() => canGoNext && setViewMonth(nextMonthYm)}
                className="flex h-9 w-9 cursor-pointer touch-manipulation items-center justify-center rounded-lg border border-slate-200 bg-white text-base font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-35"
              >
                ›
              </button>
            </div>

            {/* Weekday Row */}
            <div className="mb-1 grid grid-cols-7 gap-1 text-center">
              {copy.weekdays.map((dayName) => (
                <div
                  key={dayName}
                  className="py-1 text-[11px] font-semibold tracking-wide text-slate-400 uppercase"
                >
                  {dayName}
                </div>
              ))}
            </div>

            {/* Day Grid */}
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: leadingBlanks }).map((_, idx) => (
                <div key={`blank-${idx}`} className="h-10" aria-hidden="true" />
              ))}

              {Array.from({ length: totalDays }).map((_, idx) => {
                const day = idx + 1
                const ymd = formatYmd(viewMonth.y, viewMonth.m, day)
                const isOutOfBounds = Boolean((min && ymd < min) || (max && ymd > max))
                const isBlockedDate = disabledDateSet.has(ymd)
                const isDisabled = isOutOfBounds || isBlockedDate
                const isSelected = value === ymd
                const isRangeEdge =
                  hasValidRange && (ymd === rangeStart || ymd === rangeEnd)
                const isInRange =
                  hasValidRange &&
                  ymd > (rangeStart as string) &&
                  ymd < (rangeEnd as string)
                const isToday = Boolean(todayYmd && ymd === todayYmd)

                let cellStyle = 'text-slate-800 hover:bg-emerald-50 hover:text-[#08964c]'
                if (isBlockedDate && !isOutOfBounds) {
                  cellStyle = 'cursor-not-allowed bg-red-50/70 text-red-300 line-through'
                } else if (isDisabled) {
                  cellStyle = 'cursor-not-allowed text-slate-300'
                } else if (isSelected || isRangeEdge) {
                  cellStyle = 'bg-[#08964c] font-bold text-white shadow-xs'
                } else if (isInRange) {
                  cellStyle = 'bg-emerald-50 font-semibold text-[#067a3e] hover:bg-emerald-100'
                } else if (isToday) {
                  cellStyle =
                    'ring-1 ring-[#08964c]/60 font-semibold text-[#08964c] hover:bg-emerald-50'
                }

                return (
                  <button
                    key={ymd}
                    type="button"
                    disabled={isDisabled}
                    aria-label={ymd}
                    aria-pressed={isSelected}
                    onClick={() => !isDisabled && selectDate(ymd)}
                    className={`flex h-10 w-full cursor-pointer touch-manipulation items-center justify-center rounded-lg text-sm tabular-nums transition-colors ${cellStyle}`}
                  >
                    {day}
                  </button>
                )
              })}
            </div>

            {/* Footer Controls */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
              <div className="flex items-center gap-2">
                {canPickToday && todayYmd && (
                  <button
                    type="button"
                    onClick={() => selectDate(todayYmd)}
                    className="cursor-pointer touch-manipulation rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-[#08964c] transition-colors hover:bg-emerald-100"
                  >
                    {copy.today}
                  </button>
                )}
                {value && (
                  <button
                    type="button"
                    onClick={() => selectDate('')}
                    className="cursor-pointer touch-manipulation rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  >
                    {copy.clear}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                className="cursor-pointer touch-manipulation rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 sm:hidden"
              >
                {copy.close}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
