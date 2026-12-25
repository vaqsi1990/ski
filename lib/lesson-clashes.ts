export type LessonTimeCandidate = {
  id: string
  bookingNumber?: string | null
  teacherId: string | null
  teacherIds?: string[]
  date: string
  startTime: string
  duration: number
  status: string
  customer?: string
}

export function getCandidateTeacherIds(candidate: {
  teacherId?: string | null
  teacherIds?: string[]
}): string[] {
  if (Array.isArray(candidate.teacherIds)) {
    const seen = new Set<string>()
    const out: string[] = []
    for (const id of candidate.teacherIds) {
      if (id && !seen.has(id)) {
        seen.add(id)
        out.push(id)
      }
    }
    return out
  }
  return candidate.teacherId ? [candidate.teacherId] : []
}

export const ALLOWED_TIME_SLOTS = [
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
] as const

export function isValidSlotStartTime(value: string): boolean {
  return (ALLOWED_TIME_SLOTS as readonly string[]).includes(value)
}

export function getPeakConcurrentLessons(
  slotStart: string,
  durationHours: number,
  dayLessons: Array<{ startTime: string; duration: number; instructorsCount?: number }>,
): number {
  const startMin = parseTimeToMinutes(slotStart)
  if (startMin === null || !Number.isFinite(durationHours) || durationHours <= 0) {
    return 0
  }
  const slices = Math.max(1, Math.ceil(durationHours))
  let peak = 0
  for (let i = 0; i < slices; i++) {
    const sliceStartMin = startMin + i * 60
    const sliceStart = `${String(Math.floor(sliceStartMin / 60)).padStart(2, '0')}:${String(sliceStartMin % 60).padStart(2, '0')}`
    const concurrent = dayLessons.reduce((sum, lesson) => {
      if (!doTimeRangesOverlap(sliceStart, 1, lesson.startTime, lesson.duration)) {
        return sum
      }
      const weight =
        lesson.instructorsCount && lesson.instructorsCount > 1 ? lesson.instructorsCount : 1
      return sum + weight
    }, 0)
    if (concurrent > peak) peak = concurrent
  }
  return peak
}

export type LessonClashInfo = {
  id: string
  bookingNumber: string | null
  customer: string
  startTime: string
  endTime: string
  duration: number
  teacherId?: string
  teacherName?: string
}

export function parseTimeToMinutes(startTime: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(startTime?.trim() ?? '')
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null
  return hours * 60 + minutes
}

export function formatEndTime(startTime: string, duration: number): string {
  const startMin = parseTimeToMinutes(startTime)
  if (startMin === null || !Number.isFinite(duration) || duration <= 0) {
    return startTime
  }
  const endMin = startMin + Math.round(duration * 60)
  const h = Math.floor(endMin / 60)
  const m = endMin % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function doTimeRangesOverlap(
  startA: string,
  durationA: number,
  startB: string,
  durationB: number,
): boolean {
  const startMinA = parseTimeToMinutes(startA)
  const startMinB = parseTimeToMinutes(startB)
  if (
    startMinA === null ||
    startMinB === null ||
    !Number.isFinite(durationA) ||
    !Number.isFinite(durationB) ||
    durationA <= 0 ||
    durationB <= 0
  ) {
    return false
  }
  const endMinA = startMinA + Math.round(durationA * 60)
  const endMinB = startMinB + Math.round(durationB * 60)
  return startMinA < endMinB && startMinB < endMinA
}

export function findLessonClashesForTeacher(
  target: { id: string; date: string; startTime: string; duration: number },
  teacherId: string,
  candidates: LessonTimeCandidate[],
): LessonClashInfo[] {
  if (!teacherId) return []
  const clashes: LessonClashInfo[] = []
  for (const candidate of candidates) {
    if (candidate.id === target.id) continue
    if (candidate.status === 'CANCELLED') continue
    if (!getCandidateTeacherIds(candidate).includes(teacherId)) continue
    if (candidate.date !== target.date) continue
    if (!doTimeRangesOverlap(target.startTime, target.duration, candidate.startTime, candidate.duration)) {
      continue
    }
    clashes.push({
      id: candidate.id,
      bookingNumber: candidate.bookingNumber ?? null,
      customer: candidate.customer?.trim() || '—',
      startTime: candidate.startTime,
      endTime: formatEndTime(candidate.startTime, candidate.duration),
      duration: candidate.duration,
      teacherId,
    })
  }
  return clashes
}

export function computeLessonClashesAndBusyTeachers(
  lesson: {
    id: string
    teacherId?: string | null
    teacherIds?: string[]
    date: string
    startTime: string
    duration: number
    status: string
  },
  candidates: LessonTimeCandidate[],
): {
  clashes: LessonClashInfo[]
  busyTeachers: Record<string, LessonClashInfo[]>
} {
  const assignedIds = getCandidateTeacherIds(lesson)
  const clashes: LessonClashInfo[] = []
  const seenClashes = new Set<string>()
  if (assignedIds.length > 0 && lesson.status !== 'CANCELLED') {
    for (const tid of assignedIds) {
      const teacherClashes = findLessonClashesForTeacher(
        {
          id: lesson.id,
          date: lesson.date,
          startTime: lesson.startTime,
          duration: lesson.duration,
        },
        tid,
        candidates,
      )
      for (const clash of teacherClashes) {
        const key = `${clash.id}:${tid}`
        if (!seenClashes.has(key)) {
          seenClashes.add(key)
          clashes.push(clash)
        }
      }
    }
  }

  const busyTeachers: Record<string, LessonClashInfo[]> = {}
  if (lesson.status !== 'CANCELLED') {
    for (const candidate of candidates) {
      if (candidate.id === lesson.id) continue
      if (candidate.status === 'CANCELLED') continue
      if (candidate.date !== lesson.date) continue
      const candidateTeacherIds = getCandidateTeacherIds(candidate)
      if (candidateTeacherIds.length === 0) continue
      if (!doTimeRangesOverlap(lesson.startTime, lesson.duration, candidate.startTime, candidate.duration)) {
        continue
      }
      for (const tid of candidateTeacherIds) {
        if (!busyTeachers[tid]) {
          busyTeachers[tid] = []
        }
        busyTeachers[tid].push({
          id: candidate.id,
          bookingNumber: candidate.bookingNumber ?? null,
          customer: candidate.customer?.trim() || '—',
          startTime: candidate.startTime,
          endTime: formatEndTime(candidate.startTime, candidate.duration),
          duration: candidate.duration,
          teacherId: tid,
        })
      }
    }
  }

  return { clashes, busyTeachers }
}

export function partitionNonClashingLessonIds(
  targets: LessonTimeCandidate[],
  existingActiveLessons: LessonTimeCandidate[],
): { allowedIds: string[]; skippedIds: string[] } {
  const pool: LessonTimeCandidate[] = existingActiveLessons.filter(
    (l) => l.status !== 'CANCELLED' && getCandidateTeacherIds(l).length > 0,
  )
  const allowedIds: string[] = []
  const skippedIds: string[] = []

  for (const item of targets) {
    const itemTeacherIds = getCandidateTeacherIds(item)
    if (itemTeacherIds.length === 0) {
      allowedIds.push(item.id)
      continue
    }
    const hasClash = itemTeacherIds.some(
      (tid) => findLessonClashesForTeacher(item, tid, pool).length > 0,
    )
    if (hasClash) {
      skippedIds.push(item.id)
    } else {
      allowedIds.push(item.id)
      pool.push({ ...item, teacherIds: itemTeacherIds, status: 'CONFIRMED' })
    }
  }

  return { allowedIds, skippedIds }
}
