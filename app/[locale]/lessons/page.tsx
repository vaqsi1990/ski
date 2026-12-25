import React, { Suspense } from 'react'
import { getTodayTbilisiYmd } from '@/lib/date-range'
import {
  fetchNbgExchangeRates,
  getInitialLessonPricing,
  getInitialProducts,
} from '@/lib/booking-initial-data'
import { getLessonBlockedDates, isLessonsBookingEnabled } from '@/lib/app-settings'
import BookingClient from '../booking/BookingClient'

export const dynamic = 'force-dynamic'

export default async function LessonsPage() {
  const [
    initialProducts,
    initialLessonPricing,
    initialExchangeData,
    initialLessonsEnabled,
    initialBlockedLessonDates,
  ] = await Promise.all([
    getInitialProducts(),
    getInitialLessonPricing(),
    fetchNbgExchangeRates(),
    isLessonsBookingEnabled(),
    getLessonBlockedDates(),
  ])

  return (
    <Suspense fallback={null}>
      <BookingClient
        initialProducts={initialProducts}
        initialLessonPricing={initialLessonPricing}
        initialExchangeData={initialExchangeData}
        initialTodayYmd={getTodayTbilisiYmd()}
        initialLessonsEnabled={initialLessonsEnabled}
        initialBlockedLessonDates={initialBlockedLessonDates}
        defaultIncludeLesson
        lessonFirst
      />
    </Suspense>
  )
}
