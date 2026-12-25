import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    const body = await request.json()
    const { firstname, lastname } = body

    const updateData: { firstname?: string; lastname?: string } = {}
    if (firstname !== undefined) {
      const cleanFirst = String(firstname).trim()
      if (!cleanFirst) {
        return NextResponse.json({ message: 'First name cannot be empty' }, { status: 400 })
      }
      updateData.firstname = cleanFirst
    }
    if (lastname !== undefined) {
      const cleanLast = String(lastname).trim()
      if (!cleanLast) {
        return NextResponse.json({ message: 'Last name cannot be empty' }, { status: 400 })
      }
      updateData.lastname = cleanLast
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ message: 'No fields to update' }, { status: 400 })
    }

    const teacher = await prisma.teacher.update({
      where: { id },
      data: updateData,
    })

    return NextResponse.json({
      id: teacher.id,
      firstname: teacher.firstname,
      lastname: teacher.lastname,
      updatedAt: teacher.updatedAt.toISOString(),
    })
  } catch (error) {
    console.error('Failed to update teacher', error)
    return NextResponse.json({ message: 'Failed to update teacher' }, { status: 500 })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    await prisma.$transaction(async (tx) => {
      const affectedLessons = await tx.lesson.findMany({
        where: { teacherId: id },
        select: { id: true },
      })

      await tx.teacher.delete({
        where: { id },
      })

      for (const lesson of affectedLessons) {
        const nextJoin = await tx.lessonTeacher.findFirst({
          where: { lessonId: lesson.id },
          orderBy: { createdAt: 'asc' },
          select: { teacherId: true },
        })
        await tx.lesson.update({
          where: { id: lesson.id },
          data: { teacherId: nextJoin?.teacherId ?? null },
        })
      }
    })
    return NextResponse.json({ message: 'Teacher deleted successfully' })
  } catch (error) {
    console.error('Failed to delete teacher', error)
    return NextResponse.json({ message: 'Failed to delete teacher' }, { status: 500 })
  }
}
