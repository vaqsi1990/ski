'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Link, usePathname } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import LanguageSwitcher from './LanguageSwitcher';

export default function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const t = useTranslations('header');
  const pathname = usePathname();

  const navItems = [
    { href: '/' as const, label: t('home') },
    { href: '/items' as const, label: t('equipment') },
    { href: '/live' as const, label: t('liveCamera') },
    { href: '/about' as const, label: t('about') },
    { href: '/questions' as const, label: t('questions') },
  ];

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  if (pathname?.startsWith('/agreement')) {
    return null;
  }

  return (
    <header className="sticky top-0 z-50 h-16 border-b border-neutral-200 bg-white print:hidden">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link
          href="/"
          className="flex items-center gap-2.5 focus:outline-none"
          onClick={() => setMobileMenuOpen(false)}
        >
          <Image
            src="/logo2.png"
            alt="Ski Rent Fanatic"
            width={38}
            height={38}
            className="h-9 w-9 object-contain"
            priority
          />
          <span className="text-base font-bold tracking-tight text-neutral-900">
            SKI RENT FANATIC
          </span>
        </Link>

        {/* Desktop Navigation */}
        <nav aria-label="Primary" className="hidden h-full items-center gap-7 md:flex">
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex h-full items-center border-b-2 text-sm transition-colors ${
                  active
                    ? 'border-[#08964c] font-semibold text-[#08964c]'
                    : 'border-transparent font-medium text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Desktop Actions */}
        <div className="hidden items-center gap-3 md:flex">
          <LanguageSwitcher />
          <Link
            href="/booking"
            className="rounded-lg bg-[#08964c] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e]"
          >
            {t('bookNow')}
          </Link>
        </div>

        {/* Mobile Controls */}
        <div className="flex items-center gap-2 md:hidden">
          <LanguageSwitcher />
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-700 transition-colors hover:bg-neutral-50"
          >
            {mobileMenuOpen ? (
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            ) : (
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="4" x2="20" y1="6" y2="6" />
                <line x1="4" x2="20" y1="12" y2="12" />
                <line x1="4" x2="20" y1="18" y2="18" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 top-16 z-40 md:hidden">
          <div
            className="fixed inset-0 top-16 bg-black/35"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative ml-auto flex h-[calc(100dvh-4rem)] w-72 max-w-[85vw] flex-col justify-between border-l border-neutral-200 bg-white p-5 shadow-xl">
            <nav aria-label="Mobile" className="flex flex-col gap-1">
              {navItems.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`rounded-lg px-3.5 py-2.5 text-base transition-colors ${
                      active
                        ? 'bg-neutral-100 font-semibold text-[#08964c]'
                        : 'font-medium text-neutral-700 hover:bg-neutral-50'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="border-t border-neutral-200 pt-4">
              <Link
                href="/booking"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full rounded-lg bg-[#08964c] px-4 py-3 text-center text-base font-semibold text-white transition-colors hover:bg-[#067a3e]"
              >
                {t('bookNow')}
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
