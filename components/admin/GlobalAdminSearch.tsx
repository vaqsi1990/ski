'use client'

import React, { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'

type SearchResults = {
  bookings: Array<{
    id: string
    bookingNumber: string
    customer: string
    phoneNumber: string
    startDate: string
    status: string
    paymentStatus: string
    isSpecial: boolean
  }>
  lessons: Array<{
    id: string
    bookingNumber: string
    customer: string
    phoneNumber: string
    date: string
    startTime: string
    status: string
    teacherName: string | null
  }>
  directVisitors: Array<{
    id: string
    customerName: string
    phoneNumber: string
    visitDate: string
    status: string
    totalPrice: number
  }>
  teachers: Array<{
    id: string
    name: string
    lessonsCount: number
  }>
}

type Props = {
  onSelectBooking: (bookingNumber: string, isSpecial: boolean) => void
  onSelectLesson: (bookingNumber: string) => void
  onSelectDirectVisitor: (query: string) => void
  onSelectTeacher: (teacherName: string) => void
}

const EMPTY_RESULTS: SearchResults = {
  bookings: [],
  lessons: [],
  directVisitors: [],
  teachers: [],
}

export default function GlobalAdminSearch({
  onSelectBooking,
  onSelectLesson,
  onSelectDirectVisitor,
  onSelectTeacher,
}: Props) {
  const t = useTranslations('admin')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const requestIdRef = useRef(0)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        setOpen(true)
      } else if (e.key === 'Escape') {
        setOpen(false)
        inputRef.current?.blur()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setResults(EMPTY_RESULTS)
      setLoading(false)
      return
    }

    const requestId = ++requestIdRef.current
    setLoading(true)
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/search?q=${encodeURIComponent(trimmed)}`, {
          cache: 'no-store',
        })
        if (!res.ok) throw new Error('Search failed')
        const data = (await res.json()) as SearchResults
        if (requestId === requestIdRef.current) {
          setResults(data)
        }
      } catch {
        if (requestId === requestIdRef.current) {
          setResults(EMPTY_RESULTS)
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false)
        }
      }
    }, 250)

    return () => window.clearTimeout(timer)
  }, [query])

  const trimmed = query.trim()
  const hasAnyResults =
    results.bookings.length > 0 ||
    results.lessons.length > 0 ||
    results.directVisitors.length > 0 ||
    results.teachers.length > 0

  const closeAndReset = () => {
    setOpen(false)
    setQuery('')
    setResults(EMPTY_RESULTS)
  }

  return (
    <div ref={containerRef} className="relative mb-4">
      <div className="relative flex items-center">
        <svg
          className="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z"
          />
        </svg>
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          placeholder={t('globalSearch.placeholder')}
          aria-label={t('globalSearch.placeholder')}
          className="w-full bg-white border border-gray-200 focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100 rounded-xl pl-9 pr-20 py-2.5 text-sm text-black shadow-xs outline-none transition-all"
        />
        <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-[11px] font-medium text-gray-500 absolute right-3 pointer-events-none">
          {t('globalSearch.shortcutHint')}
        </span>
      </div>

      {open && trimmed.length >= 2 && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white border border-gray-200 rounded-xl shadow-xl z-40 max-h-[70vh] overflow-y-auto divide-y divide-gray-100">
          {loading ? (
            <div className="px-4 py-4 text-sm text-gray-500">{t('globalSearch.loading')}</div>
          ) : !hasAnyResults ? (
            <div className="px-4 py-4 text-sm text-gray-500">{t('globalSearch.empty')}</div>
          ) : (
            <>
              {results.bookings.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    {t('globalSearch.bookings')}
                  </div>
                  {results.bookings.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectBooking(item.bookingNumber, item.isSpecial)
                        closeAndReset()
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-emerald-50 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-semibold text-[#08964c]">
                            {item.bookingNumber}
                          </span>
                          <span className="text-sm font-semibold text-gray-900 truncate">
                            {item.customer}
                          </span>
                          {item.isSpecial && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-semibold">
                              Special
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-gray-500 truncate">
                          {item.startDate} · {item.phoneNumber || '—'} · {item.status}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-[#08964c]">
                        {t('globalSearch.open')} →
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.lessons.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    {t('globalSearch.lessons')}
                  </div>
                  {results.lessons.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectLesson(item.bookingNumber)
                        closeAndReset()
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-emerald-50 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-semibold text-[#08964c]">
                            {item.bookingNumber}
                          </span>
                          <span className="text-sm font-semibold text-gray-900 truncate">
                            {item.customer}
                          </span>
                        </div>
                        <div className="text-xs text-gray-500 truncate">
                          {item.date} {item.startTime} · {item.teacherName || t('dashboard.unassigned')} · {item.status}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-[#08964c]">
                        {t('globalSearch.open')} →
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.directVisitors.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    {t('globalSearch.directVisitors')}
                  </div>
                  {results.directVisitors.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectDirectVisitor(item.customerName)
                        closeAndReset()
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-emerald-50 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-gray-900 truncate">
                          {item.customerName}
                        </div>
                        <div className="text-xs text-gray-500 truncate">
                          {item.visitDate} · {item.phoneNumber || '—'} · {item.status}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-[#08964c]">
                        {t('globalSearch.open')} →
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.teachers.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    {t('globalSearch.teachers')}
                  </div>
                  {results.teachers.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTeacher(item.name)
                        closeAndReset()
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-emerald-50 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-gray-900 truncate">
                          {item.name}
                        </div>
                        <div className="text-xs text-gray-500">
                          {item.lessonsCount} {t('teachers.lessonsCount').toLowerCase()}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-[#08964c]">
                        {t('globalSearch.open')} →
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
