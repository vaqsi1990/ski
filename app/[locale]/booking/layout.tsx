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
    en: "Book Ski & Snowboard Gear Online in Gudauri | Ski Rent Fanatic",
    ka: "დაჯავშნეთ თხილამურები და სნოუბორდი ონლაინ გუდაურში | Ski Rent Fanatic",
    ru: "Онлайн-бронирование лыж и сноубордов в Гудаури | Ski Rent Fanatic"
  };

  const descriptions: Record<string, string> = {
    en: "Reserve your ski set, snowboard, winter clothing, and accessories online for pickup in New Gudauri (Redco IV Block) with zero wait at the slopes.",
    ka: "დაჯავშნეთ თხილამურების კომპლექტი, სნოუბორდი, ტანსაცმელი და აქსესუარები ონლაინ ახალ გუდაურში (რედკო IV ბლოკი) რიგების გარეშე ასაღებად.",
    ru: "Забронируйте комплект лыж, сноуборда, одежду и аксессуары онлайн заранее — заберите готовое снаряжение в Новом Гудаури (Redco IV Блок) без очереди."
  };

  return generateMetadataForPage(
    locale,
    titles[locale] || titles.en,
    descriptions[locale] || descriptions.en,
    '/booking'
  );
}

export default async function BookingLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <>
      <StructuredData locale={locale} type="booking" scope="page" />
      {children}
    </>
  );
}

