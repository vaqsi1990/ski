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
    en: "Gudauri Ski Rental Prices (GEL, EUR, USD, RUB) | Ski Rent Fanatic",
    ka: "გუდაურში თხილამურების გაქირავების ფასები (GEL, EUR, USD, RUB) | Ski Rent Fanatic",
    ru: "Цены на прокат лыж и сноубордов в Гудаури (GEL, EUR, USD, RUB) | Ski Rent Fanatic"
  };

  const descriptions: Record<string, string> = {
    en: "Transparent ski, snowboard, clothing, helmet, sledge, and lesson prices in New Gudauri with live GEL, EUR, USD, and RUB conversion at official NBG exchange rates.",
    ka: "თხილამურების, სნოუბორდების, ტანსაცმლის, აქსესუარებისა და გაკვეთილების გამჭვირვალე ფასები გუდაურში GEL, EUR, USD და RUB ვალუტებში ოფიციალური NBG კურსით.",
    ru: "Прозрачные цены на прокат лыж, сноубордов, одежды, аксессуаров и уроков в Новом Гудаури в GEL, EUR, USD и RUB по официальному курсу НБГ."
  };

  return generateMetadataForPage(
    locale,
    titles[locale] || titles.en,
    descriptions[locale] || descriptions.en,
    '/items'
  );
}

export default async function ItemsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <>
      <StructuredData locale={locale} type="items" scope="page" />
      {children}
    </>
  );
}

