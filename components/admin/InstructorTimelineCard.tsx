'use client'

import React, { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { parseTimeToMinutes } from '@/lib/lesson-clashes'

export type TimelineLesson = {
  id: string
  bookingNumber: string
  customer: string
  lessonType: string
  level: string
  language: string
  numberOfPeople: number
  duration: number
  startTime: string
  endTime: string
  teacherId?: string | null
  teacherIds?: string[]
  teachers?: Array<{ id: string; firstname: string; lastname: string }>
  teacherName?: string | null
  status: string
  clashes?: Array<{ id: string; teacherId?: string }>
}

type Props = {
  teachers: Array<{ id: string; firstname: string; lastname: string }>
  todayDate?: string
  tomorrowDate?: string
  todayLessons: TimelineLesson[]
  tomorrowLessons: TimelineLesson[]
  loading?: boolean
  onOpenLesson: (bookingNumber: string) => void
}

const START_HOUR = 10
const END_HOUR = 18
const START_MINUTES = START_HOUR * 60
const END_MINUTES = END_HOUR * 60
const TOTAL_MINUTES = END_MINUTES - START_MINUTES
const HOUR_MARKS = [10, 11, 12, 13, 14, 15, 16, 17]

function getBarStyle(startTime: string, duration: number): { left: string; width: string } {
  const rawStart = parseTimeToMinutes(startTime) ?? START_MINUTES
  const rawEnd = rawStart + Math.max(0.5, duration) * 60
  const clampedStart = Math.max(START_MINUTES, Math.min(END_MINUTES, rawStart))
  const clampedEnd = Math.max(clampedStart + 30, Math.min(END_MINUTES, rawEnd))
  const left = ((clampedStart - START_MINUTES) / TOTAL_MINUTES) * 100
  const width = ((clampedEnd - clampedStart) / TOTAL_MINUTES) * 100
  return { left: `${left}%`, width: `${width}%` }
}

function getLessonBarClasses(status: string, hasClashes: boolean): string {
  const clashRing = hasClashes ? ' ring-2 ring-red-500 border-red-500' : ''
  if (status === 'CONFIRMED') {
    return `bg-emerald-100 border-emerald-400 text-emerald-950 hover:bg-emerald-200${clashRing}`
  }
  if (status === 'COMPLETED') {
    return `bg-sky-100 border-sky-400 text-sky-950 hover:bg-sky-200${clashRing}`
  }
  return `bg-amber-100 border-amber-400 text-amber-950 hover:bg-amber-200${clashRing}`
}

export default function InstructorTimelineCard({
  teachers,
  todayDate,
  tomorrowDate,
  todayLessons,
  tomorrowLessons,
  loading = false,
  onOpenLesson,
}: Props) {
  const t = useTranslations('admin')
  const [dayTab, setDayTab] = useState<'today' | 'tomorrow'>('today')

  const activeLessons = dayTab === 'today' ? todayLessons : tomorrowLessons
  const activeDate = dayTab === 'today' ? todayDate : tomorrowDate

  const rows = useMemo(() => {
    const byTeacher = new Map<string, TimelineLesson[]>()
    const unassigned: TimelineLesson[] = []

    for (const lesson of activeLessons) {
      const assignedIds =
        Array.isArray(lesson.teacherIds) && lesson.teacherIds.length > 0
          ? lesson.teacherIds
          : Array.isArray(lesson.teachers) && lesson.teachers.length > 0
            ? lesson.teachers.map((item) => item.id)
            : lesson.teacherId
              ? [lesson.teacherId]
              : []
      if (assignedIds.length === 0) {
        unassigned.push(lesson)
      } else {
        for (const tid of new Set(assignedIds)) {
          const list = byTeacher.get(tid) ?? []
          list.push(lesson)
          byTeacher.set(tid, list)
        }
      }
    }

    const sortedTeachers = [...teachers].sort((a, b) =>
      `${a.firstname} ${a.lastname}`.localeCompare(`${b.firstname} ${b.lastname}`),
    )

    const result: Array<{
      id: string
      label: string
      isUnassigned: boolean
      lessons: TimelineLesson[]
      totalHours: number
    }> = []

    if (unassigned.length > 0) {
      result.push({
        id: '__unassigned__',
        label: t('timeline.unassigned'),
        isUnassigned: true,
        lessons: unassigned,
        totalHours: unassigned.reduce((sum, l) => sum + l.duration, 0),
      })
    }

    for (const teacher of sortedTeachers) {
      const list = byTeacher.get(teacher.id) ?? []
      result.push({
        id: teacher.id,
        label: `${teacher.firstname} ${teacher.lastname}`.trim(),
        isUnassigned: false,
        lessons: list,
        totalHours: list.reduce((sum, l) => sum + l.duration, 0),
      })
    }

    return result
  }, [activeLessons, teachers, t])

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-5 mb-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 pb-3 border-b border-gray-100">
        <div>
          <h2 className="text-sm md:text-base font-bold text-black">
            {t('timeline.title')}
            {activeDate ? (
              <span className="ml-2 text-xs font-medium text-gray-500">{activeDate}</span>
            ) : null}
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">{t('timeline.subtitle')}</p>
        </div>

        <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setDayTab('today')}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
              dayTab === 'today'
                ? 'bg-white text-[#08964c] shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            {t('dashboard.todayTab')} ({todayLessons.length})
          </button>
          <button
            type="button"
            onClick={() => setDayTab('tomorrow')}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
              dayTab === 'tomorrow'
                ? 'bg-white text-[#08964c] shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            {t('dashboard.tomorrowTab')} ({tomorrowLessons.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-gray-500 py-6">{t('lessons.loading')}</div>
      ) : teachers.length === 0 && activeLessons.length === 0 ? (
        <div className="text-sm text-gray-500 py-6">{t('timeline.noTeachers')}</div>
      ) : (
        <div className="overflow-x-auto pb-1">
          <div className="min-w-[680px]">
            {/* Hour Header */}
            <div className="flex items-end mb-2">
              <div className="w-44 shrink-0 pr-3 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                {t('timeline.instructor')}
              </div>
              <div className="flex-1 grid grid-cols-8 border-b border-gray-200 pb-1">
                {HOUR_MARKS.map((hour) => (
                  <div key={hour} className="text-[11px] font-medium text-gray-500 pl-1 border-l border-gray-200 first:border-l-0">
                    {`${String(hour).padStart(2, '0')}:00`}
                  </div>
                ))}
              </div>
            </div>

            {/* Rows */}
            <div className="space-y-1.5">
              {rows.map((row) => (
                <div
                  key={row.id}
                  className={`flex items-stretch rounded-lg border ${
                    row.isUnassigned
                      ? 'border-amber-300 bg-amber-50/40'
                      : 'border-gray-100 bg-gray-50/40'
                  }`}
                >
                  <div className="w-44 shrink-0 px-2.5 py-2 flex items-center justify-between gap-2 border-r border-gray-200/80">
                    <span
                      className={`text-xs font-semibold truncate ${
                        row.isUnassigned ? 'text-amber-900' : 'text-gray-900'
                      }`}
                      title={row.label}
                    >
                      {row.label}
                    </span>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                        row.totalHours > 0
                          ? row.isUnassigned
                            ? 'bg-amber-200 text-amber-950'
                            : 'bg-emerald-100 text-[#08964c]'
                          : 'bg-gray-200/70 text-gray-600'
                      }`}
                    >
                      {row.totalHours > 0
                        ? `${row.totalHours}${t('timeline.hoursShort')}`
                        : t('timeline.free')}
                    </span>
                  </div>

                  <div className="flex-1 relative min-h-[44px]">
                    {/* Vertical hour gridlines */}
                    <div className="absolute inset-0 grid grid-cols-8 pointer-events-none">
                      {HOUR_MARKS.map((hour, idx) => (
                        <div
                          key={hour}
                          className={idx === 0 ? '' : 'border-l border-dashed border-gray-200'}
                        />
                      ))}
                    </div>

                    {row.lessons.length === 0 ? (
                      <div className="relative z-10 h-full flex items-center px-3 text-[11px] text-gray-400">
                        {t('timeline.emptyDay')}
                      </div>
                    ) : (
                      <div className="relative z-10 h-[44px]">
                        {row.lessons.map((lesson) => {
                          const hasClashes = Boolean(
                            lesson.clashes?.some((c) => !c.teacherId || c.teacherId === row.id),
                          )
                          const pos = getBarStyle(lesson.startTime, lesson.duration)
                          const firstName = lesson.customer.split(' ')[0] || lesson.customer
                          const shortType = lesson.lessonType === 'SKI' ? 'Ski' : 'SB'
                          return (
                            <button
                              key={lesson.id}
                              type="button"
                              onClick={() => onOpenLesson(lesson.bookingNumber)}
                              style={{ left: pos.left, width: pos.width }}
                              title={`${lesson.startTime}–${lesson.endTime} · ${lesson.customer} · ${shortType} (${lesson.numberOfPeople}) [${lesson.bookingNumber}]`}
                              className={`absolute top-1 bottom-1 px-1.5 rounded-md border text-left transition-colors overflow-hidden cursor-pointer ${getLessonBarClasses(lesson.status, hasClashes)}`}
                            >
                              <div className="text-[10px] font-bold leading-tight truncate">
                                {lesson.startTime} {firstName}
                              </div>
                              <div className="text-[10px] leading-tight opacity-85 truncate">
                                {shortType} · {lesson.numberOfPeople}p{hasClashes ? ' ⚠' : ''}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
