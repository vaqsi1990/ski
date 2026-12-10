'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

interface ReviewItem {
  id: string;
  authorName: string;
  authorUrl: string | null;
  profilePhotoUrl: string | null;
  rating: number;
  relativeTime: string;
  text: string;
}

interface GoogleMeta {
  rating: number;
  totalReviews: number;
  googleMapsUrl: string;
}

function truncateReview(
  text: string,
  maxChars = 150
): { preview: string; isLong: boolean } {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) {
    return { preview: normalized, isLong: false };
  }
  const sliced = normalized.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > 100 ? sliced.slice(0, lastSpace) : sliced;
  return { preview: `${cut}…`, isLong: true };
}

function GoogleMark({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.05 21.18 7.21 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.03 14.02A7.19 7.19 0 0 1 4.65 12c0-.7.13-1.38.38-2.02V6.84H1.03A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.03 5.16l4-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.82 1.03 6.84l4 3.14C6.01 6.94 8.76 4.75 12 4.75Z"
      />
    </svg>
  );
}

const GAP_PX = 20;

export default function Testimonials() {
  const t = useTranslations('testimonials');
  const locale = useLocale();
  const trackRef = useRef<HTMLDivElement | null>(null);

  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [meta, setMeta] = useState<GoogleMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [isLiveGoogle, setIsLiveGoogle] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [brokenAvatars, setBrokenAvatars] = useState<Record<string, boolean>>({});

  const hasExpanded = Object.values(expandedIds).some(Boolean);

  const getFallbackReviews = (): ReviewItem[] => [
    {
      id: 'testimonial1',
      authorName: t('testimonial1.name'),
      authorUrl: null,
      profilePhotoUrl: null,
      rating: 5,
      relativeTime: '',
      text: t('testimonial1.text'),
    },
    {
      id: 'testimonial2',
      authorName: t('testimonial2.name'),
      authorUrl: null,
      profilePhotoUrl: null,
      rating: 5,
      relativeTime: '',
      text: t('testimonial2.text'),
    },
    {
      id: 'testimonial3',
      authorName: t('testimonial3.name'),
      authorUrl: null,
      profilePhotoUrl: null,
      rating: 5,
      relativeTime: '',
      text: t('testimonial3.text'),
    },
    {
      id: 'testimonial4',
      authorName: t('testimonial4.name'),
      authorUrl: null,
      profilePhotoUrl: null,
      rating: 5,
      relativeTime: '',
      text: t('testimonial4.text'),
    },
  ];

  useEffect(() => {
    let active = true;

    async function loadReviews() {
      setLoading(true);
      setExpandedIds({});
      setActiveIndex(0);
      try {
        const res = await fetch(`/api/reviews?locale=${encodeURIComponent(locale)}`);
        if (!res.ok) {
          throw new Error('Failed to fetch reviews');
        }
        const data = await res.json();
        const incoming: ReviewItem[] = Array.isArray(data?.reviews) ? data.reviews : [];

        if (!active) return;

        if (incoming.length > 0) {
          setReviews(incoming);
          setIsLiveGoogle(true);
          setMeta({
            rating: typeof data.rating === 'number' ? data.rating : 4.9,
            totalReviews: typeof data.totalReviews === 'number' ? data.totalReviews : incoming.length,
            googleMapsUrl:
              typeof data.googleMapsUrl === 'string' && data.googleMapsUrl
                ? data.googleMapsUrl
                : 'https://maps.google.com/?cid=17433352051075563090',
          });
        } else {
          setReviews(getFallbackReviews());
          setIsLiveGoogle(false);
          setMeta(null);
        }
      } catch {
        if (!active) return;
        setReviews(getFallbackReviews());
        setIsLiveGoogle(false);
        setMeta(null);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadReviews();
    return () => {
      active = false;
    };
  }, [locale]);

  const getStep = useCallback(() => {
    const el = trackRef.current;
    if (!el || !el.firstElementChild) return 360;
    const cardWidth = el.firstElementChild.getBoundingClientRect().width;
    return cardWidth + GAP_PX;
  }, []);

  const scrollPrev = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const step = getStep();
    if (el.scrollLeft <= 4) {
      el.scrollTo({ left: el.scrollWidth - el.clientWidth, behavior: 'smooth' });
    } else {
      el.scrollBy({ left: -step, behavior: 'smooth' });
    }
  }, [getStep]);

  const scrollNext = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const step = getStep();
    if (el.scrollLeft >= el.scrollWidth - el.clientWidth - 4) {
      el.scrollTo({ left: 0, behavior: 'smooth' });
    } else {
      el.scrollBy({ left: step, behavior: 'smooth' });
    }
  }, [getStep]);

  const scrollToIndex = useCallback(
    (idx: number) => {
      const el = trackRef.current;
      if (!el) return;
      const step = getStep();
      el.scrollTo({ left: idx * step, behavior: 'smooth' });
    },
    [getStep]
  );

  const handleScroll = useCallback(() => {
    const el = trackRef.current;
    if (!el || reviews.length === 0) return;
    const step = getStep();
    if (step <= 0) return;
    const rawIdx = Math.round(el.scrollLeft / step);
    const clamped = Math.max(0, Math.min(reviews.length - 1, rawIdx));
    setActiveIndex(clamped);
  }, [getStep, reviews.length]);

  useEffect(() => {
    if (loading || reviews.length <= 1 || isHovered || hasExpanded) return;
    const timer = window.setInterval(() => {
      scrollNext();
    }, 5500);
    return () => window.clearInterval(timer);
  }, [loading, reviews.length, isHovered, hasExpanded, scrollNext]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section
      className="border-t border-neutral-200/80 bg-[#f6f6f4] py-14 sm:py-16"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Header Bar */}
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-bold text-neutral-900 sm:text-3xl">
              {t('title')}
            </h2>
            <div className="mt-2 h-1 w-12 bg-[#08964c]" />

            {meta ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <GoogleMark className="h-5 w-5" />
                <span className="font-bold text-neutral-900">
                  {meta.rating.toFixed(1)}
                </span>
                <div className="flex items-center gap-0.5 text-amber-500" aria-hidden="true">
                  {Array.from({ length: 5 }).map((_, starIdx) => (
                    <svg key={starIdx} className="h-4 w-4 fill-current" viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <a
                  href={meta.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-neutral-600 underline-offset-2 transition-colors hover:text-[#08964c] hover:underline"
                >
                  ({meta.totalReviews} {t('reviewsOnGoogle')})
                </a>
              </div>
            ) : (
              <p className="mt-2 text-sm text-neutral-600 sm:text-base">
                {t('subtitle')}
              </p>
            )}
          </div>

          {/* Custom Prev/Next Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Previous review"
              onClick={scrollPrev}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-700 transition-colors hover:border-[#08964c] hover:text-[#08964c]"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="Next review"
              onClick={scrollNext}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-700 transition-colors hover:border-[#08964c] hover:text-[#08964c]"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>
        </div>

        {/* Carousel / Loading Skeleton */}
        {loading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-52 animate-pulse rounded-xl border border-neutral-200 bg-white p-6"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-neutral-200" />
                  <div className="space-y-2">
                    <div className="h-3.5 w-28 rounded bg-neutral-200" />
                    <div className="h-3 w-20 rounded bg-neutral-100" />
                  </div>
                </div>
                <div className="mt-5 space-y-2.5">
                  <div className="h-3 w-full rounded bg-neutral-100" />
                  <div className="h-3 w-5/6 rounded bg-neutral-100" />
                  <div className="h-3 w-2/3 rounded bg-neutral-100" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div
              ref={trackRef}
              onScroll={handleScroll}
              className="flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {reviews.map((review) => {
                const initial = review.authorName.trim().charAt(0).toUpperCase() || 'G';
                const isExpanded = !!expandedIds[review.id];
                const { preview, isLong } = truncateReview(review.text, 150);
                const starCount = Math.max(1, Math.min(5, Math.round(review.rating)));

                return (
                  <div
                    key={review.id}
                    className="w-full shrink-0 snap-start md:w-[calc(50%-10px)] lg:w-[calc(33.3333%-13.34px)]"
                  >
                    <article className="flex h-full min-h-[220px] flex-col justify-between rounded-xl border border-neutral-200 bg-white p-6">
                      <div>
                        {/* Card Top */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-neutral-100">
                              {review.profilePhotoUrl && !brokenAvatars[review.id] ? (
                                <img
                                  src={review.profilePhotoUrl}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setBrokenAvatars((prev) => ({
                                      ...prev,
                                      [review.id]: true,
                                    }))
                                  }
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center bg-[#08964c]/10 text-sm font-semibold text-[#08964c]">
                                  {initial}
                                </div>
                              )}
                            </div>

                            <div className="min-w-0">
                              {review.authorUrl ? (
                                <a
                                  href={review.authorUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block truncate text-sm font-semibold text-neutral-900 hover:underline"
                                >
                                  {review.authorName}
                                </a>
                              ) : (
                                <span className="block truncate text-sm font-semibold capitalize text-neutral-900">
                                  {review.authorName}
                                </span>
                              )}
                              {review.relativeTime && (
                                <span className="block text-xs text-neutral-500">
                                  {review.relativeTime}
                                </span>
                              )}
                            </div>
                          </div>

                          {isLiveGoogle && <GoogleMark className="h-4 w-4 shrink-0" />}
                        </div>

                        {/* Stars */}
                        <div
                          className="mt-3 flex items-center gap-0.5 text-amber-500"
                          aria-label={`${starCount} out of 5 stars`}
                        >
                          {Array.from({ length: starCount }).map((_, starIdx) => (
                            <svg
                              key={starIdx}
                              className="h-4 w-4 fill-current"
                              viewBox="0 0 20 20"
                              aria-hidden="true"
                            >
                              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                            </svg>
                          ))}
                        </div>

                        {/* Review Text */}
                        {isExpanded ? (
                          <div className="mt-2.5 max-h-44 overflow-y-auto pr-1.5 text-sm leading-relaxed whitespace-pre-line text-neutral-700">
                            {review.text}
                          </div>
                        ) : (
                          <p className="mt-2.5 text-sm leading-relaxed text-neutral-700">
                            {preview}
                          </p>
                        )}

                        {isLong && (
                          <button
                            type="button"
                            onClick={() => toggleExpand(review.id)}
                            className="mt-2.5 inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#08964c] hover:text-[#067a3e] hover:underline"
                          >
                            {isExpanded ? t('showLess') : t('readMore')}
                          </button>
                        )}
                      </div>
                    </article>
                  </div>
                );
              })}
            </div>

            {/* Custom Indicator Dots */}
            {reviews.length > 1 && (
              <div className="mt-6 flex items-center justify-center gap-1.5">
                {reviews.map((rev, idx) => (
                  <button
                    key={rev.id}
                    type="button"
                    aria-label={`Go to review ${idx + 1}`}
                    onClick={() => scrollToIndex(idx)}
                    className={`h-2 cursor-pointer rounded-full transition-all ${
                      activeIndex === idx
                        ? 'w-6 bg-[#08964c]'
                        : 'w-2 bg-neutral-300 hover:bg-neutral-400'
                    }`}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
