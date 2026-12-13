import React, { Suspense } from 'react'
import { getTodayTbilisiYmd } from '@/lib/date-range'
import {
  fetchNbgExchangeRates,
  getInitialLessonPricing,
  getInitialProducts,
} from '@/lib/booking-initial-data'
import BookingClient from '../booking/BookingClient'

export const dynamic = 'force-dynamic'

export default async function LessonsPage() {
  const [initialProducts, initialLessonPricing, initialExchangeData] = await Promise.all([
    getInitialProducts(),
    getInitialLessonPricing(),
    fetchNbgExchangeRates(),
  ])

  return (
    <Suspense fallback={null}>
      <BookingClient
        initialProducts={initialProducts}
        initialLessonPricing={initialLessonPricing}
        initialExchangeData={initialExchangeData}
        initialTodayYmd={getTodayTbilisiYmd()}
        defaultIncludeLesson
        lessonFirst
      />
    </Suspense>
  )
}
