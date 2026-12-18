import type { Metadata } from 'next'
import AgreementSigningClient from '@/components/AgreementSigningClient'

export const metadata: Metadata = {
  title: 'Rental Agreement | Ski Rent Fanatic',
  robots: {
    index: false,
    follow: false,
  },
}

export default async function AgreementPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  return <AgreementSigningClient token={token} />
}
