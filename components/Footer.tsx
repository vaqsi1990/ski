'use client';

import React from 'react';
import Image from 'next/image';
import { Link, usePathname } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';

export default function Footer() {
  const t = useTranslations('footer');
  const tHeader = useTranslations('header');
  const pathname = usePathname();
  const currentYear = new Date().getFullYear();

  if (pathname?.startsWith('/agreement')) {
    return null;
  }

  return (
    <footer className="border-t border-neutral-800 bg-neutral-900 text-neutral-300 print:hidden">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand Column */}
          <div className="space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <Image
                src="/logo2.png"
                alt="Ski Rent Fanatic"
                width={36}
                height={36}
                className="h-9 w-9 object-contain"
              />
              <span className="text-base font-bold tracking-tight text-white">
                SKI RENT FANATIC
              </span>
            </Link>

            <p className="text-sm leading-relaxed text-neutral-400">
              {t('description')}
            </p>

            <div className="flex items-center gap-2 pt-1">
              <a
                href="https://www.facebook.com/skirentgudauriinstructor"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-800 bg-neutral-800/60 text-neutral-300 transition-colors hover:bg-neutral-700 hover:text-white"
              >
                <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24">
                  <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c5.05-.5 9-4.76 9-9.95z" />
                </svg>
              </a>
              <a
                href="https://www.instagram.com/gudauri_ski_rental_fanatic?utm_source=ig_web_button_share_sheet&igsh=ZDNlZDc0MzIxNw=="
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-800 bg-neutral-800/60 text-neutral-300 transition-colors hover:bg-neutral-700 hover:text-white"
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
              </a>
              <a
                href="https://wa.me/995577614151"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-800 bg-neutral-800/60 text-neutral-300 transition-colors hover:bg-[#08964c] hover:text-white"
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                </svg>
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white">
              {t('quickLinks')}
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link href="/" className="text-neutral-400 transition-colors hover:text-white">
                  {tHeader('home')}
                </Link>
              </li>
              <li>
                <Link href="/items" className="text-neutral-400 transition-colors hover:text-white">
                  {tHeader('equipment')}
                </Link>
              </li>
              <li>
                <Link href="/live" className="text-neutral-400 transition-colors hover:text-white">
                  {tHeader('liveCamera')}
                </Link>
              </li>
              <li>
                <Link href="/about" className="text-neutral-400 transition-colors hover:text-white">
                  {tHeader('about')}
                </Link>
              </li>
              <li>
                <Link href="/lessons" className="text-neutral-400 transition-colors hover:text-white">
                  {t('service4')}
                </Link>
              </li>
              <li>
                <Link href="/booking/status" className="text-neutral-400 transition-colors hover:text-white">
                  {t('checkBooking')}
                </Link>
              </li>
            </ul>
          </div>

          {/* Services */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white">
              {t('services')}
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link href="/booking?type=SKI" className="text-neutral-400 transition-colors hover:text-white">
                  {t('service1')}
                </Link>
              </li>
              <li>
                <Link href="/booking?type=SKI" className="text-neutral-400 transition-colors hover:text-white">
                  {t('service2')}
                </Link>
              </li>
              <li>
                <Link href="/booking?type=ACCESSORY" className="text-neutral-400 transition-colors hover:text-white">
                  {t('service3')}
                </Link>
              </li>
              <li>
                <Link href="/lessons" className="text-neutral-400 transition-colors hover:text-white">
                  {t('service4')}
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white">
              {t('contact')}
            </h3>
            <ul className="mt-4 space-y-3 text-sm text-neutral-400">
              <li>
                <a
                  href="https://www.google.com/maps?cid=17433352051075563090"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-white"
                >
                  {t('location')}
                </a>
              </li>
              <li>
                <a
                  href="https://www.google.com/maps?cid=1962422409187090486"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-white"
                >
                  {t('location2')}
                </a>
              </li>
              <li>
                <a href="tel:+995577614151" className="transition-colors hover:text-white">
                  {t('phone')}
                </a>
              </li>
              <li>
                <a href="mailto:Fanatic.ski@yahoo.com" className="break-all transition-colors hover:text-white">
                  {t('email')}
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-neutral-800 pt-6 text-xs text-neutral-500 sm:flex-row">
          <p>
            © {currentYear} Ski Rent Fanatic. {t('copyright')}
          </p>
          <p>Gudauri, Georgia</p>
        </div>
      </div>
    </footer>
  );
}
