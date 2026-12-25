'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  buildLessonReminderMessage,
  buildWhatsAppUrl,
  normalizeWhatsAppLocale,
} from '@/lib/whatsapp'

type ScheduleLesson = {
  id: string
  bookingNumber: string
  date: string
  startTime: string
  endTime: string
  duration: number
  lessonType: string
  level: string
  language: string
  numberOfPeople: number
  customer: string
  phoneNumber: string
  status: string
}

type SchedulePayload = {
  teacher: {
    firstname: string
    lastname: string
  }
  todayYmd: string
  tomorrowYmd: string
  endYmd: string
  lessons: ScheduleLesson[]
}

function statusBadgeClasses(status: string): string {
  if (status === 'CONFIRMED') return 'bg-emerald-100 text-[#08964c]'
  if (status === 'COMPLETED') return 'bg-sky-100 text-sky-800'
  return 'bg-amber-100 text-amber-800'
}

export default function InstructorScheduleClient({ token }: { token: string }) {
  const t = useTranslations('instructorSchedule')
  const [data, setData] = useState<SchedulePayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [activeTab, setActiveTab] = useState<'today' | 'tomorrow' | 'upcoming'>('today')

  const loadSchedule = useCallback(async () => {
    setLoading(true)
    setError(false)
    try {
      const res = await fetch(`/api/instructor-schedule/${encodeURIComponent(token)}`, {
        cache: 'no-store',
      })
      if (!res.ok) {
        setError(true)
        setData(null)
        return
      }
      const json = (await res.json()) as SchedulePayload
      setData(json)
    } catch {
      setError(true)
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    loadSchedule()
  }, [loadSchedule])

  const todayLessons = useMemo(
    () => (data ? data.lessons.filter((l) => l.date === data.todayYmd) : []),
    [data],
  )
  const tomorrowLessons = useMemo(
    () => (data ? data.lessons.filter((l) => l.date === data.tomorrowYmd) : []),
    [data],
  )
  const allUpcomingLessons = data?.lessons ?? []

  const visibleLessons =
    activeTab === 'today'
      ? todayLessons
      : activeTab === 'tomorrow'
        ? tomorrowLessons
        : allUpcomingLessons

  const teacherName = data ? `${data.teacher.firstname} ${data.teacher.lastname}`.trim() : ''

  const emptyMessage =
    activeTab === 'today'
      ? t('emptyToday')
      : activeTab === 'tomorrow'
        ? t('emptyTomorrow')
        : t('emptyUpcoming')

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-gray-600">{t('loading')}</div>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border border-gray-200 p-6 text-center space-y-2">
          <div className="text-3xl">🔒</div>
          <h1 className="text-lg font-bold text-gray-900">{t('invalidTitle')}</h1>
          <p className="text-sm text-gray-600">{t('invalidDesc')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-12">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#08964c]">
              {t('subtitle')}
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-gray-900 truncate">
              {teacherName}
            </h1>
          </div>
          <button
            type="button"
            onClick={loadSchedule}
            disabled={loading}
            className="shrink-0 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:bg-gray-100 disabled:opacity-50"
          >
            ↻ {t('refresh')}
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-4 space-y-4">
        <div className="grid grid-cols-3 gap-1.5 bg-white p-1 rounded-xl border border-gray-200 shadow-xs">
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className={`py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'today'
                ? 'bg-[#08964c] text-white'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            {t('today')} ({todayLessons.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tomorrow')}
            className={`py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'tomorrow'
                ? 'bg-[#08964c] text-white'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            {t('tomorrow')} ({tomorrowLessons.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('upcoming')}
            className={`py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'upcoming'
                ? 'bg-[#08964c] text-white'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            {t('next7Days')} ({allUpcomingLessons.length})
          </button>
        </div>

        {visibleLessons.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center text-sm text-gray-500">
            {emptyMessage}
          </div>
        ) : (
          <div className="space-y-3">
            {visibleLessons.map((lesson) => {
              const waLocale = normalizeWhatsAppLocale(lesson.language)
              const waUrl = buildWhatsAppUrl(
                lesson.phoneNumber,
                buildLessonReminderMessage({
                  locale: waLocale,
                  customerName: lesson.customer,
                  dateYmd: lesson.date,
                  startTime: lesson.startTime,
                  endTime: lesson.endTime,
                  lessonType: lesson.lessonType,
                  teacherName,
                  bookingNumber: lesson.bookingNumber,
                }),
              )
              const statusKey = lesson.status.toLowerCase()
              const typeKey = lesson.lessonType === 'SKI' ? 'ski' : 'snowboard'
              const levelKey = lesson.level.toLowerCase()
              const langKey = lesson.language.toLowerCase()
              return (
                <div
                  key={lesson.id}
                  className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-bold text-gray-900">
                          {lesson.startTime}–{lesson.endTime}
                        </span>
                        <span className="text-xs font-medium text-gray-500">
                          ({lesson.duration} {lesson.duration === 1 ? t('hour') : t('hours')})
                        </span>
                      </div>
                      {activeTab === 'upcoming' && (
                        <div className="text-xs font-medium text-gray-500 mt-0.5">{lesson.date}</div>
                      )}
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusBadgeClasses(lesson.status)}`}>
                      {t(`status.${statusKey}`)}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="text-sm font-bold text-black">{lesson.customer}</div>
                    <div className="text-xs text-gray-700">
                      {t(`type.${typeKey}`)} · {t(`level.${levelKey}`)} · {t(`language.${langKey}`)} ·{' '}
                      {lesson.numberOfPeople} {lesson.numberOfPeople === 1 ? t('person') : t('people')}
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-[#08964c]">
                      {lesson.bookingNumber}
                    </div>
                  </div>

                  {lesson.phoneNumber && (
                    <div className="flex items-center gap-2 pt-2 border-t border-gray-100">
                      <a
                        href={`tel:${lesson.phoneNumber}`}
                        className="flex-1 text-center py-2 px-3 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:bg-gray-50"
                      >
                        📞 {t('call')}
                      </a>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 text-center py-2 px-3 rounded-lg bg-[#08964c] text-white text-xs font-semibold hover:bg-[#067a3e]"
                        >
                          💬 {t('whatsapp')}
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}
