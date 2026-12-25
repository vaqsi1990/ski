import type { Metadata } from 'next'
import InstructorScheduleClient from '@/components/InstructorScheduleClient'

export const metadata: Metadata = {
  title: 'Instructor Schedule | Ski Rent Fanatic',
  robots: {
    index: false,
    follow: false,
  },
}

export default async function InstructorSchedulePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  return <InstructorScheduleClient token={token} />
}
