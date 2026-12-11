"use client";

import React, { useEffect, useRef } from "react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";

export default function Hero() {
  const t = useTranslations("hero");
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.defaultMuted = true;
    video.muted = true;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.setAttribute("webkit-playsinline", "true");
    video.setAttribute("x-webkit-airplay", "deny");

    const tryPlay = () => {
      if (!video.paused) return;
      video.muted = true;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          // Ignore autoplay rejection (e.g. iOS Low Power Mode); gesture listener will retry
        });
      }
    };

    if (video.readyState === 0) {
      video.load();
    }
    tryPlay();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        tryPlay();
      }
    };

    const onUserGesture = () => {
      tryPlay();
    };

    video.addEventListener("loadeddata", tryPlay);
    video.addEventListener("canplay", tryPlay);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("touchstart", onUserGesture, { passive: true, once: true });
    window.addEventListener("pointerdown", onUserGesture, { passive: true, once: true });
    window.addEventListener("click", onUserGesture, { passive: true, once: true });

    return () => {
      video.removeEventListener("loadeddata", tryPlay);
      video.removeEventListener("canplay", tryPlay);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("touchstart", onUserGesture);
      window.removeEventListener("pointerdown", onUserGesture);
      window.removeEventListener("click", onUserGesture);
    };
  }, []);

  return (
    <section className="relative h-[78svh] min-h-[520px] max-h-[850px] w-full overflow-hidden bg-neutral-900 sm:h-[80vh] sm:min-h-[600px]">
      <img
        src="/images/hero.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
      />
      <video
        ref={videoRef}
        src="/ski.mp4"
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        poster="/images/hero.jpg"
        disablePictureInPicture
        controls={false}
        aria-label={t("alt")}
        className="hero-video pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
      />

      {/* Directional scrim for contrast on bright snow frames without dimming the skier */}
      <div className="absolute inset-0 bg-black/15" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/35 to-transparent" />

      <div className="relative z-10 mx-auto flex h-full max-w-7xl items-center px-4 sm:px-6 lg:px-8">
        <div className="max-w-xl text-white drop-shadow-sm">
          <p className="text-sm font-medium tracking-wide text-white/90">
            {t("badge")}
          </p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
            {t("title")}
          </h1>
          <p className="mt-3 text-base text-white/90 sm:text-lg">
            {t("subtitle")}
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/items"
              className="rounded-lg bg-[#08964c] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e] sm:text-base"
            >
              {t("cta")}
            </Link>
            <Link
              href="/lessons"
              className="rounded-lg border border-white/70 bg-black/25 px-6 py-3 text-sm font-semibold text-white backdrop-blur-[2px] transition-colors hover:bg-white hover:text-neutral-900 sm:text-base"
            >
              {t("lessonsCta")}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
