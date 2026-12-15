import type { Metadata } from 'next';
import { generateMetadataForPage } from '@/lib/metadata';
import StructuredData from '@/components/StructuredData';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;

  const titles: Record<string, string> = {
    en: 'Gudauri Live Webcam — Ski Rent Fanatic New Gudauri',
    ka: 'გუდაურის ლაივ კამერა — Ski Rent Fanatic ახალი გუდაური',
    ru: 'Онлайн веб-камера Гудаури — Ski Rent Fanatic Новый Гудаури',
  };

  const descriptions: Record<string, string> = {
    en: 'Watch the live mountain & slope weather camera in New Gudauri (Redco IV Block) before renting skis, snowboards, or booking a lesson.',
    ka: 'უყურეთ ახალი გუდაურის (რედკო IV ბლოკი) ლაივ კამერას რეალურ დროში თხილამურების, სნოუბორდის ან გაკვეთილის დაჯავშნამდე.',
    ru: 'Смотрите онлайн веб-камеру Нового Гудаури (Redco IV Блок) в реальном времени перед прокатом лыж, сноуборда или бронированием урока.',
  };

  return generateMetadataForPage(
    locale,
    titles[locale] || titles.en,
    descriptions[locale] || descriptions.en,
    '/live',
  );
}

export default async function LiveLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <>
      <StructuredData locale={locale} type="live" scope="page" />
      {children}
    </>
  );
}
