"use client";

import React from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";

const BRANDS = [
  {
    key: "salomon",
    name: "SALOMON",
    logo: "/logos/salomon.png",
  },
  {
    key: "burton",
    name: "BURTON",
    logo: "/logos/Our-Logo-2.svg",
  },
  {
    key: "bataleon",
    name: "BATALEON",
    logo: "/logos/bataleon.png",
  },
  {
    key: "jones",
    name: "JONES",
    logo: "/logos/jones.png",
  },
] as const;

export default function BrandsShowcase() {
  const t = useTranslations("brands");

  return (
    <section
      aria-labelledby="trusted-brands-heading"
      className="border-y border-neutral-200/80 bg-white py-12 sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="inline-block rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#08964c]">
              {t("badge")}
            </span>
            <h2
              id="trusted-brands-heading"
              className="mt-2.5 text-2xl font-bold text-neutral-900 sm:text-3xl"
            >
              {t("title")}
            </h2>
            <div className="mt-2 h-1 w-12 bg-[#08964c]" />
          </div>

          <p className="max-w-xl text-sm text-neutral-600 sm:text-base">
            {t("subtitle")}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {BRANDS.map((brand) => (
            <div
              key={brand.key}
              className="group flex flex-col overflow-hidden rounded-2xl border border-neutral-200/80 bg-white p-5 transition-all duration-300 hover:-translate-y-1 hover:border-neutral-300 hover:shadow-lg"
            >
              {/* Brand Logo */}
              <div className="flex h-32 w-full items-center justify-center rounded-xl bg-neutral-50 p-5 transition-colors duration-300 group-hover:bg-neutral-100 sm:h-36">
                <Image
                  src={brand.logo}
                  alt={`${brand.name} ski and snowboard rental in Gudauri`}
                  width={260}
                  height={120}
                  unoptimized
                  className="h-auto max-h-24 w-auto max-w-full object-contain transition-transform duration-300 group-hover:scale-105"
                />
              </div>

              {/* Brand Information */}
              <div className="flex flex-1 flex-col pt-5">
                <h3 className="text-lg font-bold tracking-tight text-neutral-900 transition-colors group-hover:text-neutral-700">
                  {brand.name}
                </h3>

                <p className="mt-2 flex-1 text-sm leading-relaxed text-neutral-600">
                  {t(`items.${brand.key}.description`)}
                </p>
              </div>
            </div>
          ))}
        </div>

       
      </div>
    </section>
  );
}
