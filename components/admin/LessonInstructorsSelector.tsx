'use client'

import React from 'react'
import { useTranslations } from 'next-intl'
import type { LessonClashInfo } from '@/lib/lesson-clashes'
import type { BasicTeacher } from '@/lib/lesson-teachers'

type Props = {
  assignedTeachers: BasicTeacher[]
  allTeachers: BasicTeacher[]
  busyTeachers?: Record<string, LessonClashInfo[]>
  clashes?: LessonClashInfo[]
  isUnassigned: boolean
  disabled?: boolean
  compact?: boolean
  onChange: (nextTeacherIds: string[]) => void
}

export default function LessonInstructorsSelector({
  assignedTeachers,
  allTeachers,
  busyTeachers,
  clashes,
  isUnassigned,
  disabled = false,
  compact = false,
  onChange,
}: Props) {
  const t = useTranslations('admin')

  const assignedIds = assignedTeachers.map((teacher) => teacher.id)
  const assignedIdSet = new Set(assignedIds)
  const clashingTeacherIdSet = new Set(
    (clashes ?? [])
      .map((c) => c.teacherId)
      .filter((tid): tid is string => Boolean(tid)),
  )
  const availableTeachers = allTeachers.filter((teacher) => !assignedIdSet.has(teacher.id))
  const hasAnyClash = Boolean(clashes && clashes.length > 0)

  const handleAdd = (teacherId: string) => {
    if (!teacherId || assignedIdSet.has(teacherId)) return
    onChange([...assignedIds, teacherId])
  }

  const handleRemove = (teacherId: string) => {
    onChange(assignedIds.filter((id) => id !== teacherId))
  }

  return (
    <div className={compact ? 'space-y-1 max-w-[190px]' : 'space-y-1.5'}>
      {assignedTeachers.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {assignedTeachers.map((teacher) => {
            const fullName = `${teacher.firstname} ${teacher.lastname}`.trim()
            const hasTeacherClash =
              clashingTeacherIdSet.size > 0
                ? clashingTeacherIdSet.has(teacher.id)
                : hasAnyClash
            return (
              <span
                key={teacher.id}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-medium leading-tight ${
                  hasTeacherClash
                    ? 'border-red-300 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-950'
                }`}
              >
                <span className="break-words">{fullName}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => handleRemove(teacher.id)}
                  title={t('lessons.removeInstructor')}
                  aria-label={`${t('lessons.removeInstructor')}: ${fullName}`}
                  className={`ml-0.5 leading-none rounded px-0.5 transition-colors disabled:opacity-50 ${
                    hasTeacherClash
                      ? 'text-red-600 hover:bg-red-100 hover:text-red-900'
                      : 'text-emerald-700 hover:bg-emerald-100 hover:text-emerald-950'
                  }`}
                >
                  ×
                </button>
              </span>
            )
          })}
        </div>
      )}

      {(availableTeachers.length > 0 || assignedTeachers.length === 0) && (
        <select
          value=""
          disabled={disabled}
          onChange={(e) => handleAdd(e.target.value)}
          className={`w-full border rounded px-2 py-1 text-xs text-black disabled:opacity-60 ${
            assignedTeachers.length === 0
              ? hasAnyClash
                ? 'border-red-400 bg-white'
                : isUnassigned
                  ? 'border-amber-400 bg-amber-50/60'
                  : 'border-gray-300 bg-white'
              : 'border-gray-300 bg-white'
          }`}
          title={
            assignedTeachers.length === 0
              ? t('lessons.assignInstructor')
              : t('lessons.addInstructor')
          }
        >
          <option value="">
            {assignedTeachers.length === 0
              ? `— ${t('lessons.noInstructor')}`
              : `+ ${t('lessons.addInstructor')}`}
          </option>
          {availableTeachers.map((teacher) => {
            const busy = busyTeachers?.[teacher.id]
            const busySuffix =
              busy && busy.length > 0
                ? ` (⚠ ${t('lessons.clash.busyWith', { time: `${busy[0].startTime}–${busy[0].endTime}` })})`
                : ''
            return (
              <option key={teacher.id} value={teacher.id}>
                {teacher.firstname} {teacher.lastname}
                {busySuffix}
              </option>
            )
          })}
        </select>
      )}
    </div>
  )
}
