import type { Metadata } from 'next'
import { generateMetadataForPage } from '@/lib/metadata'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params

  const titles: Record<string, string> = {
    en: 'Check Booking Status | Ski Rent Fanatic Gudauri',
    ka: 'ჯავშნის სტატუსის შემოწმება | Ski Rent Fanatic გუდაური',
    ru: 'Проверить статус бронирования | Ski Rent Fanatic Гудаури',
  }

  const descriptions: Record<string, string> = {
    en: 'Look up your Ski Rent Fanatic Gudauri equipment or lesson booking status.',
    ka: 'შეამოწმეთ თქვენი აღჭურვილობის ან გაკვეთილის ჯავშნის სტატუსი Ski Rent Fanatic გუდაურში.',
    ru: 'Проверьте статус вашего бронирования снаряжения или урока в Ski Rent Fanatic Гудаури.',
  }

  const metadata = generateMetadataForPage(
    locale,
    titles[locale] || titles.en,
    descriptions[locale] || descriptions.en,
    '/booking/status',
  )

  return {
    ...metadata,
    robots: {
      index: false,
      follow: false,
    },
  }
}

export default function BookingStatusLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
