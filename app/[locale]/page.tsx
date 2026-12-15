import Hero from "@/components/Hero";
import Weather from "@/components/Weather";
import LiveCamera from "@/components/LiveCamera";
import Equipment from "@/components/Equipment";
import BookingSteps from "@/components/BookingSteps";
import Services from "@/components/Services";
import Testimonials from "@/components/Testimonials";
import Map from "@/components/Map";
import StructuredData from "@/components/StructuredData";
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { generateMetadataForPage } from '@/lib/metadata';

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params;

  const titles: Record<string, string> = {
    en: "Ski Rent Fanatic Gudauri — Ski & Snowboard Rental in New Gudauri",
    ka: "Ski Rent Fanatic გუდაური — თხილამურებისა და სნოუბორდების გაქირავება ახალ გუდაურში",
    ru: "Ski Rent Fanatic Гудаури — Прокат лыж и сноубордов в Новом Гудаури"
  };

  const descriptions: Record<string, string> = {
    en: "Rent premium skis, snowboards, boots, winter clothing, and book certified instructors in New Gudauri (Redco IV Block), steps from the main gondola. Online booking & NBG currency prices.",
    ka: "იქირავეთ პრემიუმ თხილამურები, სნოუბორდები, ფეხსაცმელი, ტანსაცმელი და დაჯავშნეთ ინსტრუქტორის გაკვეთილები ახალ გუდაურში (რედკო IV ბლოკი), გონდოლასთან. ონლაინ დაჯავშნა და NBG კურსი.",
    ru: "Аренда горных лыж, сноубордов, ботинок, одежды и уроки с инструкторами в Новом Гудаури (Redco IV Блок) рядом с главной гондолой. Онлайн-бронирование и цены по курсу НБГ."
  };

  return generateMetadataForPage(
    locale,
    titles[locale] || titles.en,
    descriptions[locale] || descriptions.en,
    '/'
  );
}

export default async function Home({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <main className="min-h-screen bg-[#fcfcfb]">
      <link rel="preload" as="image" href="/images/ski-poster.jpg" fetchPriority="high" />
      <StructuredData locale={locale} type="home" scope="page" />
      <Hero />
      <Weather />
      {/* <LiveCamera variant="section" /> */}
      <Equipment />
      <BookingSteps />
      <Services />
      <Testimonials />

      <Map />
    </main>
  );
}
