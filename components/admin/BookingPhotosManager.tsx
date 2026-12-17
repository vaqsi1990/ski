'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { compressImageFile } from '@/lib/image-compress'
import {
  type BookingPhotoCounts,
  type BookingPhotoDto,
  type BookingPhotoPhaseValue,
} from '@/lib/booking-photos'

export type { BookingPhotoCounts, BookingPhotoDto, BookingPhotoPhaseValue }

type TabMode = BookingPhotoPhaseValue | 'COMPARE'

type Props = {
  bookingId: string
  apiBaseUrl?: string
  bookingNumber?: string
  defaultPhase?: BookingPhotoPhaseValue
  onCountsChange?: (counts: BookingPhotoCounts) => void
}

const UPLOAD_BATCH_SIZE = 2

export default function BookingPhotosManager({
  bookingId,
  apiBaseUrl,
  bookingNumber,
  defaultPhase = 'PICKUP',
  onCountsChange,
}: Props) {
  const t = useTranslations('admin')
  const locale = useLocale()
  const baseUrl = apiBaseUrl || `/api/admin/bookings/${bookingId}/photos`

  const [activeTab, setActiveTab] = useState<TabMode>(defaultPhase)
  const [photos, setPhotos] = useState<BookingPhotoDto[]>([])
  const [counts, setCounts] = useState<BookingPhotoCounts>({ pickup: 0, return: 0, total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [noteInput, setNoteInput] = useState('')

  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [editingNoteText, setEditingNoteText] = useState('')
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null)

  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null)

  const cameraInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const onCountsChangeRef = useRef(onCountsChange)
  const loadErrorMessageRef = useRef(t('bookingPhotos.loadError'))

  useEffect(() => {
    onCountsChangeRef.current = onCountsChange
  }, [onCountsChange])

  useEffect(() => {
    loadErrorMessageRef.current = t('bookingPhotos.loadError')
  }, [t])

  const formatTimestamp = useCallback(
    (iso: string) => {
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return iso
      return new Intl.DateTimeFormat(locale || undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Tbilisi',
      }).format(d)
    },
    [locale],
  )

  useEffect(() => {
    setActiveTab(defaultPhase)
  }, [bookingId, defaultPhase])

  const loadPhotos = useCallback(async (isCancelled?: () => boolean) => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(baseUrl, { cache: 'no-store' })
      if (!res.ok) {
        throw new Error('Failed to load photos')
      }
      const data: { photos: BookingPhotoDto[]; counts: BookingPhotoCounts } = await res.json()
      if (isCancelled?.()) return
      setPhotos(data.photos)
      setCounts(data.counts)
      onCountsChangeRef.current?.(data.counts)
    } catch (err) {
      if (isCancelled?.()) return
      console.error(err)
      setError(loadErrorMessageRef.current)
    } finally {
      if (!isCancelled?.()) {
        setLoading(false)
      }
    }
  }, [baseUrl])

  useEffect(() => {
    let cancelled = false
    void loadPhotos(() => cancelled)
    return () => {
      cancelled = true
    }
  }, [loadPhotos])

  const pickupPhotos = useMemo(() => photos.filter((p) => p.phase === 'PICKUP'), [photos])
  const returnPhotos = useMemo(() => photos.filter((p) => p.phase === 'RETURN'), [photos])
  const canCompare = counts.pickup > 0 && counts.return > 0

  useEffect(() => {
    if (activeTab === 'COMPARE' && !canCompare) {
      setActiveTab(defaultPhase)
    }
  }, [activeTab, canCompare, defaultPhase])

  const lightboxList = useMemo(() => {
    if (activeTab === 'PICKUP') return pickupPhotos
    if (activeTab === 'RETURN') return returnPhotos
    return photos
  }, [activeTab, pickupPhotos, returnPhotos, photos])

  const lightboxIndex = useMemo(
    () => (lightboxPhotoId ? lightboxList.findIndex((p) => p.id === lightboxPhotoId) : -1),
    [lightboxList, lightboxPhotoId],
  )
  const lightboxPhoto = lightboxIndex >= 0 ? lightboxList[lightboxIndex] : null

  useEffect(() => {
    if (!lightboxPhoto) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxPhotoId(null)
      } else if (e.key === 'ArrowLeft' && lightboxIndex > 0) {
        setLightboxPhotoId(lightboxList[lightboxIndex - 1].id)
      } else if (e.key === 'ArrowRight' && lightboxIndex < lightboxList.length - 1) {
        setLightboxPhotoId(lightboxList[lightboxIndex + 1].id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightboxPhoto, lightboxIndex, lightboxList])

  const handleFilesSelected = async (rawList: FileList | null) => {
    if (!rawList || rawList.length === 0) return
    const selectedFiles = Array.from(rawList).filter((f) => f.type.startsWith('image/'))
    if (selectedFiles.length === 0) return

    const uploadPhase: BookingPhotoPhaseValue =
      activeTab === 'RETURN' ? 'RETURN' : 'PICKUP'
    const noteToAttach = noteInput.trim()

    setUploading(true)
    setError(null)
    setUploadProgress({ done: 0, total: selectedFiles.length })

    try {
      let latestCounts = counts
      const uploadedBatch: BookingPhotoDto[] = []

      for (let i = 0; i < selectedFiles.length; i += UPLOAD_BATCH_SIZE) {
        const chunk = selectedFiles.slice(i, i + UPLOAD_BATCH_SIZE)
        const compressedChunk = await Promise.all(chunk.map((file) => compressImageFile(file)))

        const fd = new FormData()
        fd.append('phase', uploadPhase)
        if (noteToAttach) {
          fd.append('note', noteToAttach)
        }
        for (const file of compressedChunk) {
          fd.append('files', file)
        }

        const res = await fetch(baseUrl, {
          method: 'POST',
          body: fd,
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.message || t('bookingPhotos.uploadError'))
        }

        const result: { photos: BookingPhotoDto[]; counts: BookingPhotoCounts } = await res.json()
        uploadedBatch.push(...result.photos)
        latestCounts = result.counts
        setUploadProgress({
          done: Math.min(selectedFiles.length, i + chunk.length),
          total: selectedFiles.length,
        })
      }

      setPhotos((prev) => [...prev, ...uploadedBatch])
      setCounts(latestCounts)
      onCountsChangeRef.current?.(latestCounts)
      setNoteInput('')
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : t('bookingPhotos.uploadError'))
      await loadPhotos()
    } finally {
      setUploading(false)
      setUploadProgress(null)
      if (cameraInputRef.current) cameraInputRef.current.value = ''
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleSaveNote = async (photoId: string) => {
    setSavingNoteId(photoId)
    setError(null)
    try {
      const res = await fetch(`${baseUrl}/${photoId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: editingNoteText.trim() || null }),
      })
      if (!res.ok) {
        throw new Error('Failed to save note')
      }
      const data: { photo: BookingPhotoDto; counts: BookingPhotoCounts } = await res.json()
      setPhotos((prev) => prev.map((p) => (p.id === photoId ? data.photo : p)))
      setCounts(data.counts)
      setEditingNoteId(null)
      setEditingNoteText('')
    } catch (err) {
      console.error(err)
      setError(t('bookingPhotos.uploadError'))
    } finally {
      setSavingNoteId(null)
    }
  }

  const handleDeletePhoto = async (photo: BookingPhotoDto) => {
    if (!window.confirm(t('bookingPhotos.deleteConfirm'))) return
    setDeletingId(photo.id)
    setError(null)
    try {
      const res = await fetch(`${baseUrl}/${photo.id}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        throw new Error('Failed to delete photo')
      }
      const data: { deleted: boolean; id: string; counts: BookingPhotoCounts } = await res.json()
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id))
      setCounts(data.counts)
      onCountsChangeRef.current?.(data.counts)
      if (lightboxPhotoId === photo.id) {
        setLightboxPhotoId(null)
      }
    } catch (err) {
      console.error(err)
      setError(t('bookingPhotos.deleteError'))
    } finally {
      setDeletingId(null)
    }
  }

  const renderPhotoTile = (photo: BookingPhotoDto) => {
    const isEditingNote = editingNoteId === photo.id
    return (
      <div
        key={photo.id}
        className="group relative rounded-xl border border-gray-200 bg-white overflow-hidden shadow-xs flex flex-col"
      >
        <div className="relative w-full aspect-[4/3] bg-gray-100 overflow-hidden">
          <button
            type="button"
            onClick={() => setLightboxPhotoId(photo.id)}
            className="absolute inset-0 block w-full h-full focus:outline-none"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.url}
              alt={photo.fileName || photo.phase}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
            />
          </button>

          <span
            className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold shadow-xs ${
              photo.phase === 'PICKUP'
                ? 'bg-[#08964c] text-white'
                : 'bg-sky-600 text-white'
            }`}
          >
            {photo.phase === 'PICKUP'
              ? t('bookingPhotos.pickupBadge')
              : t('bookingPhotos.returnBadge')}
          </span>

          <button
            type="button"
            disabled={deletingId === photo.id}
            onClick={() => handleDeletePhoto(photo)}
            className="absolute top-2 right-2 w-6 h-6 rounded-full bg-red-600 text-white text-xs font-bold flex items-center justify-center shadow hover:bg-red-700 disabled:opacity-50"
            title={t('bookings.delete')}
          >
            ×
          </button>
        </div>

        <div className="p-2 text-[11px] space-y-1 flex-1 flex flex-col justify-between">
          <div className="text-gray-500">{formatTimestamp(photo.createdAt)}</div>

          {isEditingNote ? (
            <div className="space-y-1.5 pt-1">
              <input
                type="text"
                value={editingNoteText}
                onChange={(e) => setEditingNoteText(e.target.value)}
                placeholder={t('bookingPhotos.notePlaceholder')}
                className="w-full px-2 py-1 text-xs border border-gray-300 rounded-md text-black focus:outline-none focus:ring-1 focus:ring-[#08964c]"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={savingNoteId === photo.id}
                  onClick={() => handleSaveNote(photo.id)}
                  className="px-2 py-0.5 rounded bg-[#08964c] text-white text-[11px] font-semibold hover:bg-[#067a3e] disabled:opacity-50"
                >
                  {t('bookingPhotos.saveNote')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingNoteId(null)
                    setEditingNoteText('')
                  }}
                  className="px-2 py-0.5 rounded border border-gray-300 text-gray-700 text-[11px]"
                >
                  {t('bookings.form.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-start justify-between gap-1.5 pt-0.5">
              <span className="text-gray-800 break-words line-clamp-2">
                {photo.note || <span className="text-gray-400 italic">—</span>}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingNoteId(photo.id)
                  setEditingNoteText(photo.note || '')
                }}
                className="shrink-0 text-[11px] font-medium text-[#08964c] hover:underline"
              >
                {t('bookingPhotos.editNote')}
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="pt-4 border-t border-gray-200 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm md:text-base font-bold text-black">
            📷 {t('bookingPhotos.title')}
          </h3>
          {bookingNumber && (
            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
              {bookingNumber}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('PICKUP')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
              activeTab === 'PICKUP'
                ? 'bg-[#08964c] text-white border-[#08964c]'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-emerald-50'
            }`}
          >
            <span>{t('bookingPhotos.pickupTab')}</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold ${
                activeTab === 'PICKUP'
                  ? 'bg-white text-[#08964c]'
                  : 'bg-gray-100 text-gray-700'
              }`}
            >
              {counts.pickup}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('RETURN')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
              activeTab === 'RETURN'
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-sky-50'
            }`}
          >
            <span>{t('bookingPhotos.returnTab')}</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold ${
                activeTab === 'RETURN'
                  ? 'bg-white text-sky-600'
                  : 'bg-gray-100 text-gray-700'
              }`}
            >
              {counts.return}
            </span>
          </button>

          {canCompare && (
            <button
              type="button"
              onClick={() => setActiveTab('COMPARE')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                activeTab === 'COMPARE'
                  ? 'bg-gray-900 text-white border-gray-900'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
              }`}
            >
              {t('bookingPhotos.compareTab')}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Upload Toolbar for Pickup / Return */}
      {activeTab !== 'COMPARE' && (
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2.5">
          <div className="text-xs text-gray-600">
            {activeTab === 'PICKUP'
              ? t('bookingPhotos.pickupHint')
              : t('bookingPhotos.returnHint')}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={noteInput}
              disabled={uploading}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder={t('bookingPhotos.notePlaceholder')}
              className="flex-1 px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-lg bg-white text-black focus:outline-none focus:ring-2 focus:ring-[#08964c]"
            />

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => cameraInputRef.current?.click()}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-gray-300 bg-white text-gray-900 hover:bg-gray-100 disabled:opacity-50 transition-colors"
              >
                📷 {t('bookingPhotos.takePhoto')}
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold text-white disabled:opacity-50 transition-colors ${
                  activeTab === 'PICKUP'
                    ? 'bg-[#08964c] hover:bg-[#067a3e]'
                    : 'bg-sky-600 hover:bg-sky-700'
                }`}
              >
                {uploading && uploadProgress
                  ? t('bookingPhotos.uploadingProgress', {
                      done: uploadProgress.done,
                      total: uploadProgress.total,
                    })
                  : t('bookingPhotos.uploadPhotos')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Grids */}
      {loading ? (
        <div className="py-6 text-center text-xs text-gray-500">
          {t('bookingPhotos.loading')}
        </div>
      ) : activeTab === 'COMPARE' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#08964c]">
                {t('bookingPhotos.pickupTab')}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#08964c] text-white">
                {pickupPhotos.length}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {pickupPhotos.map(renderPhotoTile)}
            </div>
          </div>

          <div className="rounded-xl border border-sky-200 bg-sky-50/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-sky-700">
                {t('bookingPhotos.returnTab')}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-600 text-white">
                {returnPhotos.length}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {returnPhotos.map(renderPhotoTile)}
            </div>
          </div>
        </div>
      ) : (
        (() => {
          const list = activeTab === 'PICKUP' ? pickupPhotos : returnPhotos
          if (list.length === 0) {
            return (
              <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50/60 py-6 px-4 text-center text-xs text-gray-500">
                {activeTab === 'PICKUP'
                  ? t('bookingPhotos.emptyPickup')
                  : t('bookingPhotos.emptyReturn')}
              </div>
            )
          }
          return (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {list.map(renderPhotoTile)}
            </div>
          )
        })()
      )}

      {/* Lightbox */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-[80] bg-black/85 flex items-center justify-center p-3 sm:p-6"
          onClick={() => setLightboxPhotoId(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                    lightboxPhoto.phase === 'PICKUP'
                      ? 'bg-[#08964c] text-white'
                      : 'bg-sky-600 text-white'
                  }`}
                >
                  {lightboxPhoto.phase === 'PICKUP'
                    ? t('bookingPhotos.pickupBadge')
                    : t('bookingPhotos.returnBadge')}
                </span>
                <span className="text-xs text-gray-600">
                  {formatTimestamp(lightboxPhoto.createdAt)}
                </span>
                <span className="text-xs text-gray-400">
                  ({lightboxIndex + 1} / {lightboxList.length})
                </span>
              </div>

              <button
                type="button"
                onClick={() => setLightboxPhotoId(null)}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-100"
              >
                {t('bookingPhotos.close')}
              </button>
            </div>

            <div className="relative flex-1 bg-black flex items-center justify-center min-h-[260px] max-h-[70vh] overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.fileName || lightboxPhoto.phase}
                className="max-h-[70vh] max-w-full object-contain"
              />

              {lightboxIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setLightboxPhotoId(lightboxList[lightboxIndex - 1].id)}
                  aria-label={t('bookingPhotos.prev')}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 text-white text-lg font-bold hover:bg-black/80"
                >
                  ‹
                </button>
              )}

              {lightboxIndex < lightboxList.length - 1 && (
                <button
                  type="button"
                  onClick={() => setLightboxPhotoId(lightboxList[lightboxIndex + 1].id)}
                  aria-label={t('bookingPhotos.next')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 text-white text-lg font-bold hover:bg-black/80"
                >
                  ›
                </button>
              )}
            </div>

            {lightboxPhoto.note && (
              <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-200 text-xs sm:text-sm text-gray-800">
                {lightboxPhoto.note}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
