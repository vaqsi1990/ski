import Hero from "@/components/Hero";
import Weather from "@/components/Weather";
import LiveCamera from "@/components/LiveCamera";
import Equipment from "@/components/Equipment";
import BrandsShowcase from "@/components/BrandsShowcase";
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
    en: "Ski Rent Fanatic Gudauri — Salomon, Burton, Bataleon & Jones Rental",
    ka: "Ski Rent Fanatic გუდაური — Salomon, Burton, Bataleon და Jones გაქირავება",
    ru: "Ski Rent Fanatic Гудаури — Прокат Salomon, Burton, Bataleon и Jones"
  };

  const descriptions: Record<string, string> = {
    en: "Rent Salomon, Burton (including Step On), Bataleon, and Jones skis, snowboards, splitboards, boots, winter clothing, and book certified instructors in New Gudauri (Redco IV Block), steps from the main gondola.",
    ka: "იქირავეთ Salomon, Burton (Step On), Bataleon და Jones თხილამურები, სნოუბორდები, სპლიტბორდები, ტანსაცმელი და დაჯავშნეთ ინსტრუქტორის გაკვეთილები ახალ გუდაურში (რედკო IV ბლოკი), გონდოლასთან.",
    ru: "Аренда лыж, сноубордов и сплитбордов Salomon, Burton (включая Step On), Bataleon и Jones, одежды и уроки с инструкторами в Новом Гудаури (Redco IV Блок) у главной гондолы."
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
      <BrandsShowcase />
      <Equipment />
      <BookingSteps />
      <Services />
      <Testimonials />

      <Map />
    </main>
  );
}
