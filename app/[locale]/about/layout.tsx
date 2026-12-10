import type { Metadata } from 'next';
import { generateMetadataForPage } from '@/lib/metadata';
import StructuredData from '@/components/StructuredData';

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params;
  
  const titles: Record<string, string> = {
    en: "About Ski Rent Fanatic — New Gudauri Redco IV Ski Rental Shop",
    ka: "ჩვენს შესახებ — Ski Rent Fanatic ახალი გუდაური (რედკო IV ბლოკი)",
    ru: "О нас — Прокат Ski Rent Fanatic в Новом Гудаури (Redco IV Блок)"
  };

  const descriptions: Record<string, string> = {
    en: "Meet the Ski Rent Fanatic team in New Gudauri, Redco IV Block. Well-maintained skis, snowboards, custom boot fitting, winter apparel, and slope-side ski instruction.",
    ka: "გაიცანით Ski Rent Fanatic-ის გუნდი ახალ გუდაურში, რედკო IV ბლოკში. მოვლილი თხილამურები, სნოუბორდები, ფეხსაცმლის შერჩევა, ტანსაცმელი და სასრიალოს გვერდით სერვისი.",
    ru: "Познакомьтесь с командой Ski Rent Fanatic в Новом Гудаури, корпус Redco IV. Обслуженные лыжи и сноуборды, подбор ботинок, горнолыжная одежда и сервис у самой трассы."
  };

  return generateMetadataForPage(
    locale,
    titles[locale] || titles.en,
    descriptions[locale] || descriptions.en,
    '/about'
  );
}

export default async function AboutLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <>
      <StructuredData locale={locale} type="about" scope="page" />
      {children}
    </>
  );
}

