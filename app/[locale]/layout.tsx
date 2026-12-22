import { NextIntlClientProvider } from 'next-intl'
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from 'next/navigation'
import {routing} from '@/i18n/routing';
import Header from '@/components/Header'
import { Geist, Geist_Mono } from "next/font/google"
import "../globals.css"
import type { Metadata } from 'next'
import { generateMetadataForPage } from '@/lib/metadata'
import Footer from '@/components/Footer';
import FloatingWhatsApp from '@/components/FloatingWhatsApp';
import StructuredData from '@/components/StructuredData';

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
})

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
})

const CSS_RECOVERY_SCRIPT = `
(function () {
  function recoverCss() {
    try {
      var loaded = getComputedStyle(document.documentElement)
        .getPropertyValue('--app-css-loaded')
        .trim();
      if (loaded === '1') return;

      var key = '__srf_css_retry';
      var now = Date.now();
      var last = Number(sessionStorage.getItem(key) || '0');
      if (now - last < 60000) return;

      var link = document.querySelector('link[rel="stylesheet"][href*="/_next/static/"]');
      if (!link || !link.href) return;

      sessionStorage.setItem(key, String(now));
      var href = link.href;
      fetch(href, { cache: 'reload', credentials: 'same-origin' })
        .then(function (r) {
          var ct = r.headers.get('content-type') || '';
          if (r.ok && ct.indexOf('text/css') !== -1) {
            var retry = document.createElement('link');
            retry.rel = 'stylesheet';
            retry.href = href + (href.indexOf('?') === -1 ? '?' : '&') + '_r=' + now;
            document.head.appendChild(retry);
          } else if (r.status === 404 || ct.indexOf('text/css') === -1) {
            window.location.reload();
          }
        })
        .catch(function () {});
    } catch (e) {}
  }

  if (document.readyState === 'complete') {
    recoverCss();
  } else {
    window.addEventListener('load', recoverCss, { once: true });
  }
})();
`;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// SEO metadata translations
const metadataTranslations: Record<string, Record<string, { title: string; description: string }>> = {
  en: {
    default: {
      title: "Ski Rent Fanatic Gudauri — Premium Ski & Snowboard Rental in New Gudauri",
      description: "Ski and snowboard rental on the ground floor of Redco IV Block, New Gudauri — steps from the main gondola. Daily waxed gear from 50 GEL, ski clothing & certified lessons."
    }
  },
  ka: {
    default: {
      title: "Ski Rent Fanatic გუდაური — თხილამურებისა და სნოუბორდების გაქირავება ახალ გუდაურში",
      description: "თხილამურების და სნოუბორდების გაქირავება ახალ გუდაურში, რედკო IV ბლოკის პირველ სართულზე — მთავარ გონდოლასთან. კომპლექტები 50 ₾-დან და სერტიფიცირებული ინსტრუქტორები."
    }
  },
  ru: {
    default: {
      title: "Ski Rent Fanatic Гудаури — Прокат лыж и сноубордов в Новом Гудаури",
      description: "Прокат горных лыж и сноубордов в Новом Гудаури, Redco IV Блок — в двух шагах от главной гондолы. Комплекты от 50 GEL/день, экипировка и сертифицированные инструкторы."
    }
  }
}

export async function generateMetadata(
  { params }: { params: Promise<{ locale: string }> }
): Promise<Metadata> {
  const { locale } = await params;
  
  if (!routing.locales.includes(locale as any)) {
    return {};
  }

  const translations = metadataTranslations[locale]?.default || metadataTranslations.en.default;
  
  // Default metadata for home page - individual pages will override
  const metadata = generateMetadataForPage(locale, translations.title, translations.description, '/');
  
  // Add icons metadata
  return {
    ...metadata,
    icons: {
      icon: [
        { url: '/logo2.png', type: 'image/png' },
      ],
      apple: '/logo2.png',
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;  params: Promise<{locale: string}>;

}) {

  const {locale} = await params;

  // Validate that the locale is supported
  if (!routing.locales.includes(locale as any)) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = await getMessages()

  // Locale is already using proper ISO 639-1 language codes (ka, en, ru)
  const htmlLang = locale;

  return (
    <html lang={htmlLang}>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <StructuredData locale={locale} type="home" scope="global" />
        <script dangerouslySetInnerHTML={{ __html: CSS_RECOVERY_SCRIPT }} />
        <NextIntlClientProvider messages={messages}>
          <Header />
          {children}
          <Footer />
          <FloatingWhatsApp />
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
