import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { generateMetadataForPage } from '@/lib/metadata';
import StructuredData from '@/components/StructuredData';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;

  const titles: Record<string, string> = {
    en: 'FAQ — Ski Rent Fanatic Gudauri | Ski Rental, Prices & Lessons',
    ka: 'ხშირად დასმული კითხვები — Ski Rent Fanatic გუდაური',
    ru: 'Частые вопросы — Ski Rent Fanatic Гудаури | Прокат и уроки',
  };

  const descriptions: Record<string, string> = {
    en: 'Answers to common questions about Ski Rent Fanatic in New Gudauri (Redco IV Block): equipment pickup, boots & clothing rental, ski lessons, pay on site, and free cancellation.',
    ka: 'პასუხები ხშირად დასმულ კითხვებზე Ski Rent Fanatic-ის შესახებ ახალ გუდაურში (რედკო IV ბლოკი): ფასები, აღჭურვილობის გაცემა, გაკვეთილები და გაუქმების პირობები.',
    ru: 'Ответы на частые вопросы о прокате Ski Rent Fanatic в Новом Гудаури (Redco IV Блок): выдача снаряжения, одежда, уроки с инструктором, оплата на месте и отмена брони.',
  };

  return generateMetadataForPage(
    locale,
    titles[locale] || titles.en,
    descriptions[locale] || descriptions.en,
    '/questions',
  );
}

export default async function QuestionsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const tFaq = await getTranslations({ locale, namespace: 'faq' });

  const faqItems = (['1', '2', '3', '4', '5'] as const).map((k) => ({
    question: tFaq(`q${k}`),
    answer: tFaq(`a${k}`),
  }));

  return (
    <>
      <StructuredData locale={locale} type="questions" scope="page" faqItems={faqItems} />
      {children}
    </>
  );
}
