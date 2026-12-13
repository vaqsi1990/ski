import { NextResponse } from 'next/server'
import { fetchNbgExchangeRates } from '@/lib/booking-initial-data'

export async function GET() {
  try {
    const payload = await fetchNbgExchangeRates(6000)
    if (!payload) {
      return NextResponse.json(
        { error: 'Required NBG currencies missing from payload' },
        { status: 502 },
      )
    }

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    })
  } catch (error) {
    console.error('Failed to fetch NBG exchange rates:', error)
    return NextResponse.json(
      { error: 'Failed to load NBG exchange rates' },
      { status: 502 },
    )
  }
}
