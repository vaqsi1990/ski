import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import {
  createInstructorScheduleToken,
  getTeacherTokenVersionsMap,
} from '@/lib/instructor-schedule-token'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const [teachers, versionsMap] = await Promise.all([
      prisma.teacher.findMany({
        orderBy: [{ firstname: 'asc' }, { lastname: 'asc' }],
        include: {
          _count: { select: { lessonTeachers: true } },
        },
      }),
      getTeacherTokenVersionsMap(),
    ])
    const mappedTeachers = await Promise.all(
      teachers.map(async (t) => ({
        id: t.id,
        firstname: t.firstname,
        lastname: t.lastname,
        lessonsCount: t._count.lessonTeachers,
        scheduleToken: await createInstructorScheduleToken(t.id, versionsMap.get(t.id) ?? '1'),
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      })),
    )
    return NextResponse.json({
      teachers: mappedTeachers,
    })
  } catch (error) {
    console.error('Failed to fetch teachers', error)
    return NextResponse.json({ message: 'Failed to fetch teachers' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const body = await request.json()
    const { firstname, lastname } = body

    if (!firstname?.trim() || !lastname?.trim()) {
      return NextResponse.json({ message: 'First name and last name are required' }, { status: 400 })
    }

    const teacher = await prisma.teacher.create({
      data: {
        firstname: firstname.trim(),
        lastname: lastname.trim(),
      },
    })

    const scheduleToken = await createInstructorScheduleToken(teacher.id, '1')

    return NextResponse.json({
      id: teacher.id,
      firstname: teacher.firstname,
      lastname: teacher.lastname,
      scheduleToken,
      createdAt: teacher.createdAt.toISOString(),
      updatedAt: teacher.updatedAt.toISOString(),
    })
  } catch (error) {
    console.error('Failed to create teacher', error)
    return NextResponse.json({ message: 'Failed to create teacher' }, { status: 500 })
  }
}
