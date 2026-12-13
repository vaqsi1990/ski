import React from 'react'
import { getTodayTbilisiYmd } from '@/lib/date-range'
import {
  fetchNbgExchangeRates,
  getInitialLessonPricing,
} from '@/lib/booking-initial-data'
import LessonsClient from './LessonsClient'

export const dynamic = 'force-dynamic'

export default async function LessonsPage() {
  const [initialPricing, initialExchangeData] = await Promise.all([
    getInitialLessonPricing(),
    fetchNbgExchangeRates(),
  ])

  return (
    <LessonsClient
      initialPricing={initialPricing}
      initialExchangeData={initialExchangeData}
      initialTodayYmd={getTodayTbilisiYmd()}
    />
  )
}
