import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import {
  createInstructorScheduleToken,
  rotateTeacherTokenVersion,
} from '@/lib/instructor-schedule-token'

export const dynamic = 'force-dynamic'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    const teacher = await prisma.teacher.findUnique({
      where: { id },
      select: { id: true },
    })
    if (!teacher) {
      return NextResponse.json({ message: 'Instructor not found' }, { status: 404 })
    }

    const nextVersion = await rotateTeacherTokenVersion(teacher.id)
    const scheduleToken = await createInstructorScheduleToken(teacher.id, nextVersion)

    return NextResponse.json({ scheduleToken })
  } catch (error) {
    console.error('Failed to rotate instructor schedule link', error)
    return NextResponse.json({ message: 'Failed to reset schedule link' }, { status: 500 })
  }
}
