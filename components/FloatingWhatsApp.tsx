'use client';

import React from 'react';
import { useTranslations } from 'next-intl';
import { usePathname } from '@/i18n/navigation';

const WHATSAPP_NUMBER = '995577614151';

export default function FloatingWhatsApp() {
  const pathname = usePathname();
  const tFlow = useTranslations('bookingFlow');

  if (pathname?.startsWith('/admin') || pathname?.startsWith('/agreement')) {
    return null;
  }

  const hasMobileStickyCheckout =
    pathname === '/booking' || pathname === '/lessons';

  return (
    <a
      href={`https://wa.me/${WHATSAPP_NUMBER}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={tFlow('whatsappFloatLabel')}
      className={`fixed right-4 z-40 inline-flex items-center gap-2 rounded-full bg-[#08964c] px-4 py-3 text-sm font-semibold text-white shadow-lg ring-1 ring-black/10 transition-all hover:scale-105 hover:bg-[#067a3e] focus:outline-none focus:ring-2 focus:ring-[#08964c] focus:ring-offset-2 lg:bottom-5 lg:right-5 ${
        hasMobileStickyCheckout ? 'bottom-24' : 'bottom-5'
      }`}
    >
      <svg
        className="h-5 w-5 shrink-0 fill-current"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.26-1.38c1.45.79 3.08 1.21 4.78 1.21h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2zm5.77 14.12c-.24.68-1.41 1.3-1.95 1.38-.5.07-1.13.1-1.82-.12-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.17-4.94-4.36-.14-.19-1.18-1.57-1.18-3 0-1.43.75-2.13 1.01-2.42.27-.29.58-.36.77-.36.19 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.12.59.17.29.75 1.24 1.61 2 1.11.99 2.04 1.29 2.33 1.44.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.39-.24.65-.14.27.1 1.69.8 1.98.94.29.14.48.22.55.34.07.12.07.7-.17 1.38z" />
      </svg>
      <span className="hidden sm:inline">{tFlow('whatsappFloatLabel')}</span>
    </a>
  );
}
