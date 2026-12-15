import { setRequestLocale } from 'next-intl/server';
import Weather from '@/components/Weather';
import LiveCamera from '@/components/LiveCamera';

export default async function LivePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <main className="min-h-screen bg-[#fcfcfb]">
      <Weather />
      <LiveCamera variant="page" />
    </main>
  );
}
