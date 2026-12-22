'use client'

import React, { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { motion } from 'framer-motion'
import Image from 'next/image'

const galleryImages = [
  '/images/about/1.jpg',
  '/images/about/2.jpg',
  '/images/about/3.jpg',
  '/images/about/4.jpg',
]

const AboutPage = () => {
  const t = useTranslations('about')
  const [activeImageIndex, setActiveImageIndex] = useState<number | null>(null)
  const [isVideoPlaying, setIsVideoPlaying] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    if (activeImageIndex === null) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveImageIndex(null)
      } else if (e.key === 'ArrowRight') {
        setActiveImageIndex((prev) =>
          prev === null ? null : (prev + 1) % galleryImages.length
        )
      } else if (e.key === 'ArrowLeft') {
        setActiveImageIndex((prev) =>
          prev === null ? null : (prev - 1 + galleryImages.length) % galleryImages.length
        )
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [activeImageIndex])

  const renderExpandBadge = () => (
    <span className="absolute bottom-3 right-3 w-9 h-9 rounded-full bg-white/90 backdrop-blur-sm text-slate-900 shadow-sm flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M4 8V4m0 0h4M4 4l5 5m11-5h-4m4 0v4m0-4l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"
        />
      </svg>
    </span>
  )

  return (
    <div className="min-h-screen bg-slate-50 py-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="text-center"
        >
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-slate-900 mb-4">
            {t('title')}
          </h1>
          <div className="w-16 h-1 bg-[#08964c] rounded-full mx-auto" />
        </motion.div>

        {/* Introduction */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.4 }}
          className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 sm:p-8 space-y-4 text-slate-600 text-base sm:text-lg leading-relaxed"
        >
          <p>{t('intro1')}</p>
          <p>{t('intro2')}</p>
          <p className="font-medium text-slate-800">{t('intro3')}</p>
        </motion.div>

        {/* 2-Column Info Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Services */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.4 }}
            className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm"
          >
            <h2 className="text-xl font-bold text-slate-900 mb-4">
              {t('servicesTitle')}
            </h2>
            <ul className="space-y-2.5 text-slate-600 text-base">
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('service1')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('service2')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('service3')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('service4')}</span>
              </li>
            </ul>
          </motion.div>

          {/* Clothing */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.4, delay: 0.05 }}
            className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm"
          >
            <h2 className="text-xl font-bold text-slate-900 mb-4">
              {t('clothingTitle')}
            </h2>
            <ul className="space-y-2.5 text-slate-600 text-base">
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('clothing1')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('clothing2')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('clothing3')}</span>
              </li>
            </ul>
          </motion.div>

          {/* Accessories */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.4 }}
            className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm"
          >
            <h2 className="text-xl font-bold text-slate-900 mb-4">
              {t('accessoriesTitle')}
            </h2>
            <ul className="space-y-2.5 text-slate-600 text-base">
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('accessory1')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('accessory2')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('accessory3')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('accessory4')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('accessory5')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('accessory6')}</span>
              </li>
            </ul>
          </motion.div>

          {/* Children */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.4, delay: 0.05 }}
            className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm"
          >
            <h2 className="text-xl font-bold text-slate-900 mb-3">
              {t('childrenTitle')}
            </h2>
            <p className="text-slate-600 text-base leading-relaxed mb-4">
              {t('childrenIntro')}
            </p>
            <ul className="space-y-2.5 text-slate-600 text-base">
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('children1')}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#08964c] font-bold">•</span>
                <span>{t('children2')}</span>
              </li>
            </ul>
          </motion.div>

          {/* School */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.4 }}
            className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm"
          >
            <h2 className="text-xl font-bold text-slate-900 mb-3">
              {t('schoolTitle')}
            </h2>
            <p className="text-slate-600 text-base leading-relaxed">
              {t('schoolDescription')}
            </p>
          </motion.div>

          {/* Tours */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.4, delay: 0.05 }}
            className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm"
          >
            <h2 className="text-xl font-bold text-slate-900 mb-3">
              {t('toursTitle')}
            </h2>
            <p className="text-slate-600 text-base leading-relaxed">
              {t('toursDescription')}
            </p>
          </motion.div>
        </div>

        {/* Conclusion Banner */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.4 }}
          className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-6 sm:p-8 text-center"
        >
          <p className="text-slate-900 text-xl sm:text-2xl font-bold">
            {t('conclusion')}
          </p>
        </motion.div>

        {/* Gallery Section */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.4 }}
          className="space-y-6"
        >
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-center">
            {t('galleryTitle')}
          </h2>

          {/* Editorial Bento Photo Collage */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Featured Left Photo */}
            <button
              type="button"
              onClick={() => setActiveImageIndex(0)}
              aria-label="Open gallery image 1"
              style={{ position: 'relative', overflow: 'hidden' }}
              className="md:col-span-7 relative group overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow duration-300 aspect-[16/10] md:aspect-auto md:h-[420px] bg-slate-100 text-left cursor-pointer"
            >
              <Image
                src={galleryImages[0]}
                alt="Gallery image 1"
                fill
                className="object-cover group-hover:scale-105 transition-transform duration-500"
                sizes="(max-width: 768px) 100vw, 58vw"
                unoptimized
              />
              <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/20 transition-colors duration-300" />
              {renderExpandBadge()}
            </button>

            {/* Right Bento Stack */}
            <div className="md:col-span-5 grid grid-cols-2 md:grid-rows-2 gap-4 md:h-[420px]">
              {/* Top Wide Photo */}
              <button
                type="button"
                onClick={() => setActiveImageIndex(1)}
                aria-label="Open gallery image 2"
                style={{ position: 'relative', overflow: 'hidden' }}
                className="col-span-2 relative group overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow duration-300 aspect-[16/10] md:aspect-auto md:h-full bg-slate-100 text-left cursor-pointer"
              >
                <Image
                  src={galleryImages[1]}
                  alt="Gallery image 2"
                  fill
                  className="object-cover group-hover:scale-105 transition-transform duration-500"
                  sizes="(max-width: 768px) 100vw, 42vw"
                  unoptimized
                />
                <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/20 transition-colors duration-300" />
                {renderExpandBadge()}
              </button>

              {/* Bottom Left Photo */}
              <button
                type="button"
                onClick={() => setActiveImageIndex(2)}
                aria-label="Open gallery image 3"
                style={{ position: 'relative', overflow: 'hidden' }}
                className="relative group overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow duration-300 aspect-[4/3] md:aspect-auto md:h-full bg-slate-100 text-left cursor-pointer"
              >
                <Image
                  src={galleryImages[2]}
                  alt="Gallery image 3"
                  fill
                  className="object-cover group-hover:scale-105 transition-transform duration-500"
                  sizes="(max-width: 768px) 50vw, 21vw"
                  unoptimized
                />
                <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/20 transition-colors duration-300" />
                {renderExpandBadge()}
              </button>

              {/* Bottom Right Photo */}
              <button
                type="button"
                onClick={() => setActiveImageIndex(3)}
                aria-label="Open gallery image 4"
                style={{ position: 'relative', overflow: 'hidden' }}
                className="relative group overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow duration-300 aspect-[4/3] md:aspect-auto md:h-full bg-slate-100 text-left cursor-pointer"
              >
                <Image
                  src={galleryImages[3]}
                  alt="Gallery image 4"
                  fill
                  className="object-cover group-hover:scale-105 transition-transform duration-500"
                  sizes="(max-width: 768px) 50vw, 21vw"
                  unoptimized
                />
                <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/20 transition-colors duration-300" />
                {renderExpandBadge()}
              </button>
            </div>
          </div>

          {/* Video Showcase */}
          <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 shadow-sm bg-slate-950">
            <div className="aspect-video relative w-full">
              <video
                ref={videoRef}
                src="/images/about/video1.mp4"
                controls={isVideoPlaying}
                playsInline
                preload="metadata"
                onPlay={() => setIsVideoPlaying(true)}
                onPause={() => setIsVideoPlaying(false)}
                onEnded={() => setIsVideoPlaying(false)}
                className="w-full h-full object-cover"
              >
                Your browser does not support the video tag.
              </video>

              {!isVideoPlaying && (
                <button
                  type="button"
                  onClick={() => videoRef.current?.play()}
                  aria-label="Play video"
                  className="absolute inset-0 bg-slate-950/30 hover:bg-slate-950/20 transition-colors flex items-center justify-center cursor-pointer"
                >
                  <span className="w-16 h-16 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-lg flex items-center justify-center transition-transform hover:scale-105">
                    <svg className="w-7 h-7 ml-1" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </span>
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>

      {/* Fullscreen Lightbox Modal */}
      {activeImageIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-between p-4 sm:p-6"
          onClick={() => setActiveImageIndex(null)}
        >
          {/* Top Bar */}
          <div
            className="w-full max-w-5xl flex items-center justify-between text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-sm font-medium text-slate-300 tabular-nums">
              {activeImageIndex + 1} / {galleryImages.length}
            </span>
            <button
              type="button"
              onClick={() => setActiveImageIndex(null)}
              aria-label="Close lightbox"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>

          {/* Center Image Stage */}
          <div
            className="relative w-full max-w-5xl flex-1 flex items-center justify-center gap-3 sm:gap-5 my-4 min-h-0"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() =>
                setActiveImageIndex(
                  (activeImageIndex - 1 + galleryImages.length) % galleryImages.length
                )
              }
              aria-label="Previous image"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center flex-shrink-0 transition-colors cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 19l-7-7 7-7"
                />
              </svg>
            </button>

            <div className="relative flex-1 h-full flex items-center justify-center min-h-0">
              <img
                src={galleryImages[activeImageIndex]}
                alt={`Gallery image ${activeImageIndex + 1}`}
                className="max-h-[75vh] max-w-full object-contain rounded-2xl shadow-2xl"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                setActiveImageIndex((activeImageIndex + 1) % galleryImages.length)
              }
              aria-label="Next image"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center flex-shrink-0 transition-colors cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 5l7 7-7 7"
                />
              </svg>
            </button>
          </div>

          {/* Bottom Thumbnail Strip */}
          <div
            className="flex items-center gap-2.5 overflow-x-auto py-1"
            onClick={(e) => e.stopPropagation()}
          >
            {galleryImages.map((src, idx) => (
              <button
                key={src}
                type="button"
                onClick={() => setActiveImageIndex(idx)}
                aria-label={`View image ${idx + 1}`}
                style={{ position: 'relative', overflow: 'hidden' }}
                className={`relative w-16 h-12 rounded-lg overflow-hidden flex-shrink-0 transition-all cursor-pointer ${
                  idx === activeImageIndex
                    ? 'ring-2 ring-[#08964c] opacity-100'
                    : 'opacity-50 hover:opacity-80'
                }`}
              >
                <Image
                  src={src}
                  alt={`Thumbnail ${idx + 1}`}
                  fill
                  className="object-cover"
                  sizes="64px"
                  unoptimized
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default AboutPage
