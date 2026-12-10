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
    en: "Ski & Snowboard Lessons in Gudauri | Ski Rent Fanatic",
    ka: "თხილამურებისა და სნოუბორდის გაკვეთილები გუდაურში | Ski Rent Fanatic",
    ru: "Уроки катания на лыжах и сноуборде в Гудаури | Ski Rent Fanatic"
  };

  const descriptions: Record<string, string> = {
    en: "Book private or group ski and snowboard lessons in Gudauri with certified English, Russian, and Georgian-speaking instructors starting from 120 GEL/hour.",
    ka: "დაჯავშნეთ ინდივიდუალური და ჯგუფური თხილამურებისა და სნოუბორდის გაკვეთილები გუდაურში სერტიფიცირებულ ინსტრუქტორებთან 120 ₾-დან საათში.",
    ru: "Забронируйте индивидуальные и групповые уроки лыж и сноуборда в Гудаури с сертифицированными инструкторами (русский, английский, грузинский) от 120 GEL/час."
  };

  return generateMetadataForPage(
    locale,
    titles[locale] || titles.en,
    descriptions[locale] || descriptions.en,
    '/lessons'
  );
}

export default async function LessonsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <>
      <StructuredData locale={locale} type="lessons" scope="page" />
      {children}
    </>
  );
}

