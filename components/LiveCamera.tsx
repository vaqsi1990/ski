'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';

type StreamState = 'connecting' | 'live' | 'paused' | 'offline';

interface LiveCameraProps {
  variant?: 'section' | 'page';
}

interface CameraStatusResponse {
  configured: boolean;
  online: boolean;
  running: boolean;
  viewers: number;
  lastFrameAt: number | null;
  fps: number;
  error: string | null;
}

export default function LiveCamera({ variant = 'section' }: LiveCameraProps) {
  const t = useTranslations('liveCamera');
  const containerRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const [inView, setInView] = useState(variant === 'page');
  const [tabVisible, setTabVisible] = useState(true);
  const [manualPaused, setManualPaused] = useState(false);
  const [streamState, setStreamState] = useState<StreamState>('connecting');
  const [streamKey, setStreamKey] = useState(() => Date.now());
  const [offlineReason, setOfflineReason] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (variant === 'page') {
      setInView(true);
      return;
    }

    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true);
          } else {
            setInView(false);
          }
        }
      },
      { rootMargin: '200px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [variant]);

  useEffect(() => {
    const onVisibilityChange = () => {
      const visible = document.visibilityState === 'visible';
      setTabVisible(visible);
      if (visible && !manualPaused && streamState !== 'offline') {
        setStreamState('connecting');
        setStreamKey(Date.now());
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [manualPaused, streamState]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const fetchOfflineStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/camera/status', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as CameraStatusResponse;
      setOfflineReason(data.error || null);
    } catch {
      // Fallback to translated default offline message
    }
  }, []);

  const shouldStream = inView && tabVisible && !manualPaused && streamState !== 'offline';

  const handleStreamLoad = () => {
    setOfflineReason(null);
    setStreamState('live');
  };

  const handleStreamError = () => {
    setStreamState('offline');
    void fetchOfflineStatus();
  };

  const handleRetry = () => {
    setOfflineReason(null);
    setManualPaused(false);
    setStreamState('connecting');
    setStreamKey(Date.now());
  };

  const handleRefresh = () => {
    setOfflineReason(null);
    setManualPaused(false);
    setStreamState('connecting');
    setStreamKey(Date.now());
  };

  const handleTogglePause = () => {
    if (manualPaused) {
      setManualPaused(false);
      setOfflineReason(null);
      setStreamState('connecting');
      setStreamKey(Date.now());
    } else {
      setManualPaused(true);
      setStreamState('paused');
    }
  };

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen errors if blocked by browser policy
    }
  };

  const isSection = variant === 'section';

  return (
    <section
      ref={sectionRef}
      className={
        isSection
          ? 'border-b border-neutral-200 bg-[#fcfcfb] py-12 sm:py-16'
          : 'bg-[#fcfcfb] py-10 sm:py-14'
      }
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-[#08964c]">
              <span
                className={`h-2 w-2 rounded-full ${
                  streamState === 'live'
                    ? 'animate-pulse bg-red-500'
                    : streamState === 'connecting'
                      ? 'animate-pulse bg-amber-500'
                      : 'bg-neutral-400'
                }`}
              />
              <span>{t('badge')}</span>
            </div>
            {isSection ? (
              <h2 className="mt-2.5 text-2xl font-bold text-neutral-900 sm:text-3xl">
                {t('title')}
              </h2>
            ) : (
              <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
                {t('title')}
              </h1>
            )}
            <div className="mt-2 h-1 w-12 bg-[#08964c]" />
            <p className="mt-2.5 max-w-2xl text-sm text-neutral-600 sm:text-base">
              {t('subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isSection ? (
              <Link
                href="/live"
                className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-800 transition-colors hover:border-[#08964c] hover:text-[#08964c]"
              >
                <span>{t('openFullPage')}</span>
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
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </Link>
            ) : (
              <>
                <Link
                  href="/booking"
                  className="inline-flex items-center rounded-lg bg-[#08964c] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e]"
                >
                  {t('bookGearCta')}
                </Link>
                <Link
                  href="/items"
                  className="inline-flex items-center rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-800 transition-colors hover:bg-neutral-50"
                >
                  {t('checkPricesCta')}
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Player Card */}
        <div
          ref={containerRef}
          className="overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-950 shadow-sm"
        >
          <div className="relative aspect-video w-full bg-neutral-950">
            {shouldStream && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={streamKey}
                src={`/api/camera/stream?t=${streamKey}`}
                alt={t('title')}
                onLoad={handleStreamLoad}
                onError={handleStreamError}
                className={`h-full w-full object-contain transition-opacity duration-300 ${
                  streamState === 'live' ? 'opacity-100' : 'opacity-0'
                }`}
              />
            )}

            {/* Top Overlay Bar */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-black/65 via-black/25 to-transparent p-3 sm:p-4">
              <div className="pointer-events-auto flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold tracking-wide text-white backdrop-blur-sm ${
                    streamState === 'live'
                      ? 'bg-red-600/90'
                      : streamState === 'connecting'
                        ? 'bg-amber-600/90'
                        : 'bg-neutral-700/90'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      streamState === 'live'
                        ? 'animate-pulse bg-white'
                        : 'bg-white/75'
                    }`}
                  />
                  {t('liveLabel')}
                </span>
                <span className="hidden rounded-full bg-black/50 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur-sm sm:inline-block">
                  {t('locationTag')}
                </span>
              </div>

              {/* Player Controls */}
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleTogglePause}
                  aria-label={manualPaused ? t('resume') : t('pause')}
                  title={manualPaused ? t('resume') : t('pause')}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-black/55 px-2.5 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/80"
                >
                  {manualPaused ? (
                    <>
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <polygon points="5 3 19 12 5 21 5 3" />
                      </svg>
                      <span className="hidden sm:inline">{t('resume')}</span>
                    </>
                  ) : (
                    <>
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <rect x="6" y="4" width="4" height="16" />
                        <rect x="14" y="4" width="4" height="16" />
                      </svg>
                      <span className="hidden sm:inline">{t('pause')}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleRefresh}
                  aria-label={t('refresh')}
                  title={t('refresh')}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-black/55 px-2.5 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/80"
                >
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                    <path d="M16 16h5v5" />
                  </svg>
                  <span className="hidden sm:inline">{t('refresh')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  aria-label={isFullscreen ? t('exitFullscreen') : t('fullscreen')}
                  title={isFullscreen ? t('exitFullscreen') : t('fullscreen')}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-black/55 px-2.5 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/80"
                >
                  {isFullscreen ? (
                    <svg
                      className="h-3.5 w-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                      <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                      <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                      <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                    </svg>
                  ) : (
                    <svg
                      className="h-3.5 w-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M15 3h6v6" />
                      <path d="M9 21H3v-6" />
                      <path d="M21 3l-7 7" />
                      <path d="M3 21l7-7" />
                    </svg>
                  )}
                  <span className="hidden sm:inline">
                    {isFullscreen ? t('exitFullscreen') : t('fullscreen')}
                  </span>
                </button>
              </div>
            </div>

            {/* Connecting Overlay */}
            {streamState === 'connecting' && !manualPaused && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950/75 px-4 text-center text-white">
                <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/25 border-t-[#08964c]" />
                <p className="text-sm font-medium text-white/90">{t('connecting')}</p>
              </div>
            )}

            {/* Paused Overlay */}
            {manualPaused && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950/85 px-4 text-center text-white">
                <p className="text-sm text-neutral-300">{t('pausedNote')}</p>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#08964c] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e]"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                  <span>{t('resume')}</span>
                </button>
              </div>
            )}

            {/* Offline Overlay */}
            {streamState === 'offline' && !manualPaused && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950/90 px-6 text-center text-white">
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900 text-neutral-300">
                  <svg
                    className="h-6 w-6"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" />
                    <path d="m2 2 20 20" />
                    <path d="M10.66 5H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10" />
                  </svg>
                </div>
                <div className="max-w-md space-y-1">
                  <p className="text-base font-semibold text-white">{t('offlineTitle')}</p>
                  <p className="text-xs text-neutral-400 sm:text-sm">
                    {offlineReason || t('offlineSubtitle')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRetry}
                  className="mt-1 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#08964c] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e]"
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
                    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                    <path d="M16 16h5v5" />
                  </svg>
                  <span>{t('retry')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
