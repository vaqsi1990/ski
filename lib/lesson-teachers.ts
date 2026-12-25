export type BasicTeacher = {
  id: string
  firstname: string
  lastname: string
}

export type LessonTeacherJoin = {
  teacher: BasicTeacher
}

export const LESSON_TEACHERS_INCLUDE = {
  lessonTeachers: {
    include: {
      teacher: {
        select: { id: true, firstname: true, lastname: true },
      },
    },
    orderBy: { createdAt: 'asc' as const },
  },
  teacher: {
    select: { id: true, firstname: true, lastname: true },
  },
} as const

export function extractLessonTeachers(lesson: {
  lessonTeachers?: ReadonlyArray<LessonTeacherJoin> | null
  teacher?: BasicTeacher | null
}): BasicTeacher[] {
  const seen = new Set<string>()
  const result: BasicTeacher[] = []

  if (Array.isArray(lesson.lessonTeachers) && lesson.lessonTeachers.length > 0) {
    for (const join of lesson.lessonTeachers) {
      const t = join?.teacher
      if (t && t.id && !seen.has(t.id)) {
        seen.add(t.id)
        result.push({
          id: t.id,
          firstname: t.firstname,
          lastname: t.lastname,
        })
      }
    }
    return result
  }

  if (lesson.teacher && lesson.teacher.id) {
    return [
      {
        id: lesson.teacher.id,
        firstname: lesson.teacher.firstname,
        lastname: lesson.teacher.lastname,
      },
    ]
  }

  return []
}

export function extractLessonTeacherIds(lesson: {
  lessonTeachers?: ReadonlyArray<{ teacherId: string }> | null
  teacherId?: string | null
}): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  if (Array.isArray(lesson.lessonTeachers) && lesson.lessonTeachers.length > 0) {
    for (const join of lesson.lessonTeachers) {
      if (join?.teacherId && !seen.has(join.teacherId)) {
        seen.add(join.teacherId)
        result.push(join.teacherId)
      }
    }
    return result
  }

  if (lesson.teacherId) {
    return [lesson.teacherId]
  }

  return []
}

export function formatTeacherNames(teachers: ReadonlyArray<BasicTeacher>): string | null {
  const joined = teachers
    .map((t) => `${t.firstname} ${t.lastname}`.trim())
    .filter(Boolean)
    .join(', ')
  return joined || null
}
