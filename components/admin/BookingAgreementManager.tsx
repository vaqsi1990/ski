'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import InPlaceAgreementSigner from '@/components/admin/InPlaceAgreementSigner'
import {
  type AgreementLocale,
  type AgreementSummary,
  normalizeAgreementLocale,
  type PublicRentalAgreementDto,
  type RentalAgreementDto,
  summarizeAgreement,
} from '@/lib/rental-agreement'
import {
  buildAgreementMessage,
  buildWhatsAppUrl,
  normalizeWhatsAppDigits,
} from '@/lib/whatsapp'

type Props = {
  entityId: string
  apiBaseUrl: string
  referenceLabel?: string
  customerName: string
  phoneNumber?: string
  defaultLocale?: string
  onAgreementChange?: (summary: AgreementSummary) => void
}

const LOCALE_OPTIONS: Array<{ code: AgreementLocale; label: string }> = [
  { code: 'ka', label: 'ქარ (KA)' },
  { code: 'en', label: 'ENG (EN)' },
  { code: 'ru', label: 'РУС (RU)' },
]

export default function BookingAgreementManager({
  entityId,
  apiBaseUrl,
  referenceLabel,
  customerName,
  phoneNumber,
  defaultLocale,
  onAgreementChange,
}: Props) {
  const t = useTranslations('admin')
  const adminLocale = useLocale()

  const [agreement, setAgreement] = useState<RentalAgreementDto | null>(null)
  const [selectedLocale, setSelectedLocale] = useState<AgreementLocale>(() =>
    normalizeAgreementLocale(defaultLocale || adminLocale),
  )
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showTermsPreview, setShowTermsPreview] = useState(false)
  const [signingInPlace, setSigningInPlace] = useState(false)
  const [copiedSignLink, setCopiedSignLink] = useState(false)

  const onAgreementChangeRef = useRef(onAgreementChange)
  useEffect(() => {
    onAgreementChangeRef.current = onAgreementChange
  }, [onAgreementChange])

  const loadErrorTextRef = useRef(t('agreement.loadError'))
  useEffect(() => {
    loadErrorTextRef.current = t('agreement.loadError')
  }, [t])

  useEffect(() => {
    setSelectedLocale(normalizeAgreementLocale(defaultLocale || adminLocale))
    setShowTermsPreview(false)
    setSigningInPlace(false)
  }, [entityId, defaultLocale, adminLocale])

  const formatTimestamp = useCallback(
    (iso: string | null) => {
      if (!iso) return '—'
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return iso
      return new Intl.DateTimeFormat(adminLocale || undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Tbilisi',
      }).format(d)
    },
    [adminLocale],
  )

  const syncFromDto = useCallback((dto: RentalAgreementDto | null) => {
    setAgreement(dto)
    if (dto) {
      setSelectedLocale(dto.locale)
    }
    onAgreementChangeRef.current?.(
      summarizeAgreement(
        dto
          ? {
              id: dto.id,
              status: dto.status,
              token: dto.token,
              signedAt: dto.signedAt ? new Date(dto.signedAt) : null,
              signerName: dto.signerName,
            }
          : null,
      ),
    )
  }, [])

  const loadAgreement = useCallback(
    async (isCancelled?: () => boolean) => {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch(apiBaseUrl, { cache: 'no-store' })
        if (!res.ok) {
          throw new Error('Failed to load agreement')
        }
        const data: { agreement: RentalAgreementDto | null } = await res.json()
        if (isCancelled?.()) return
        syncFromDto(data.agreement)
      } catch (err) {
        if (isCancelled?.()) return
        console.error(err)
        setError(loadErrorTextRef.current)
      } finally {
        if (!isCancelled?.()) {
          setLoading(false)
        }
      }
    },
    [apiBaseUrl, syncFromDto],
  )

  useEffect(() => {
    let cancelled = false
    void loadAgreement(() => cancelled)
    return () => {
      cancelled = true
    }
  }, [loadAgreement])

  const signPath = useMemo(() => {
    if (!agreement) return ''
    const loc = agreement.status === 'SIGNED' ? agreement.locale : selectedLocale
    return `/${loc}/agreement/${agreement.token}`
  }, [agreement, selectedLocale])

  const handleGenerate = async (regenerate: boolean, openAfter: boolean) => {
    if (regenerate && !window.confirm(t('agreement.regenerateConfirm'))) {
      return
    }
    setGenerating(true)
    setError(null)
    try {
      const res = await fetch(apiBaseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locale: selectedLocale,
          regenerate,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.message || t('agreement.generateError'))
      }
      const data: { agreement: RentalAgreementDto } = await res.json()
      syncFromDto(data.agreement)
      if (openAfter) {
        setSigningInPlace(true)
      }
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : t('agreement.generateError'))
    } finally {
      setGenerating(false)
    }
  }

  const handleDeletePending = async () => {
    if (!window.confirm(t('agreement.deleteConfirm'))) return
    setDeleting(true)
    setError(null)
    try {
      const res = await fetch(apiBaseUrl, { method: 'DELETE' })
      if (!res.ok) {
        throw new Error(t('agreement.deleteError'))
      }
      syncFromDto(null)
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : t('agreement.deleteError'))
    } finally {
      setDeleting(false)
    }
  }

  const handleDownloadPdf = async () => {
    if (!agreement || downloadingPdf) return
    setDownloadingPdf(true)
    setError(null)
    try {
      const pdfUrl =
        agreement.status === 'PENDING'
          ? `${apiBaseUrl}/pdf?locale=${encodeURIComponent(selectedLocale)}`
          : `${apiBaseUrl}/pdf`
      const res = await fetch(pdfUrl, { cache: 'no-store' })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.message || t('agreement.downloadPdfError'))
      }

      const disposition = res.headers.get('content-disposition') || ''
      const match = disposition.match(/filename="([^"]+)"/i)
      const filename = match?.[1] || 'agreement.pdf'

      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
    } catch (err) {
      console.error(err)
      setError(err instanceof Error ? err.message : t('agreement.downloadPdfError'))
    } finally {
      setDownloadingPdf(false)
    }
  }

  const handleInPlaceSigned = useCallback(
    (publicDto: PublicRentalAgreementDto) => {
      setAgreement((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          status: publicDto.status,
          locale: publicDto.locale,
          contractVersion: publicDto.contractVersion,
          snapshot: publicDto.snapshot,
          termsText: publicDto.termsText,
          signerName: publicDto.signerName,
          signerPersonalId: publicDto.signerPersonalId,
          signatureDataUrl: publicDto.signatureDataUrl,
          signedAt: publicDto.signedAt,
        }
      })

      onAgreementChangeRef.current?.(
        summarizeAgreement({
          id: publicDto.id,
          status: publicDto.status,
          token: publicDto.token,
          signedAt: publicDto.signedAt ? new Date(publicDto.signedAt) : null,
          signerName: publicDto.signerName,
        }),
      )

      // Refresh silently to populate signerIp / updatedAt from server
      fetch(apiBaseUrl, { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { agreement: RentalAgreementDto | null } | null) => {
          if (data?.agreement) {
            syncFromDto(data.agreement)
          }
        })
        .catch(() => {})
    },
    [apiBaseUrl, syncFromDto],
  )

  return (
    <div className="pt-4 border-t border-gray-200 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm md:text-base font-bold text-black">
            📄 {t('agreement.title')}
          </h3>
          {referenceLabel && (
            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#08964c] border border-emerald-200">
              {referenceLabel}
            </span>
          )}
        </div>

        {agreement && (
          <span
            className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
              agreement.status === 'SIGNED'
                ? 'bg-emerald-100 text-[#08964c]'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {agreement.status === 'SIGNED'
              ? `✓ ${t('agreement.statusSigned')}`
              : `⏳ ${t('agreement.statusPending')}`}
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-6 text-center text-xs text-gray-500">{t('agreement.loading')}</div>
      ) : !agreement ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50/70 p-4 space-y-3">
          <p className="text-xs sm:text-sm text-gray-700">{t('agreement.emptyHint')}</p>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-gray-600">
              {t('agreement.contractLanguage')}:
            </span>
            {LOCALE_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                disabled={generating}
                onClick={() => setSelectedLocale(opt.code)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  selectedLocale === opt.code
                    ? 'bg-[#08964c] text-white border-[#08964c]'
                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerate(false, true)}
            className="px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] disabled:opacity-50 transition-colors"
          >
            {generating ? t('agreement.generating') : `✍️ ${t('agreement.generateButton')}`}
          </button>
        </div>
      ) : agreement.status === 'PENDING' ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3.5">
          <div>
            <div className="text-sm font-bold text-gray-900">
              {t('agreement.pendingTitle', { name: agreement.snapshot.customerName || customerName })}
            </div>
            <p className="text-xs text-gray-600 mt-1">{t('agreement.pendingDesc')}</p>
            <div className="text-xs font-medium text-gray-700 mt-1.5">
              {t('agreement.itemsCount', { count: agreement.snapshot.items.length })} ·{' '}
              {agreement.snapshot.totalPrice.toFixed(2)} GEL
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-gray-600 mr-1">
              {t('agreement.contractLanguage')}:
            </span>
            {LOCALE_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setSelectedLocale(opt.code)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  selectedLocale === opt.code
                    ? 'bg-[#08964c] text-white border-[#08964c]'
                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerate(false, true)}
              className="px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold bg-[#08964c] text-white hover:bg-[#067a3e] disabled:opacity-50 transition-colors shadow-xs"
            >
              ✍️ {t('agreement.handToClientButton')}
            </button>
            <a
              href={signPath}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 transition-colors"
            >
              {t('agreement.openBlankPrint')}
            </a>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 disabled:opacity-50 transition-colors"
            >
              {downloadingPdf ? t('agreement.downloadingPdf') : `⬇ ${t('agreement.downloadPdf')}`}
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!signPath) return
                const fullUrl = `${window.location.origin}${signPath}`
                try {
                  await navigator.clipboard.writeText(fullUrl)
                  setCopiedSignLink(true)
                  window.setTimeout(() => setCopiedSignLink(false), 2000)
                } catch {
                  // ignore clipboard failure
                }
              }}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 transition-colors"
            >
              {copiedSignLink ? `✓ ${t('agreement.linkCopied')}` : `🔗 ${t('agreement.copyLink')}`}
            </button>
            {normalizeWhatsAppDigits(phoneNumber) && (
              <button
                type="button"
                onClick={() => {
                  if (!signPath) return
                  const fullUrl = `${window.location.origin}${signPath}`
                  const waUrl = buildWhatsAppUrl(
                    phoneNumber,
                    buildAgreementMessage({
                      locale: selectedLocale,
                      customerName: agreement.snapshot.customerName || customerName,
                      referenceLabel,
                      agreementUrl: fullUrl,
                    }),
                  )
                  if (waUrl) {
                    window.open(waUrl, '_blank', 'noopener,noreferrer')
                  }
                }}
                className="px-3 py-2 rounded-lg text-xs font-semibold border border-emerald-300 bg-emerald-50 text-[#08964c] hover:bg-emerald-100 transition-colors"
              >
                💬 {t('agreement.sendWhatsapp')}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerate(false, false)}
              className="font-medium text-gray-700 hover:text-black underline disabled:opacity-50"
            >
              {generating ? t('agreement.generating') : t('agreement.refreshSnapshot')}
            </button>
            <span className="text-gray-300">·</span>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeletePending}
              className="font-medium text-red-600 hover:text-red-700 underline disabled:opacity-50"
            >
              {t('agreement.deleteButton')}
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs sm:text-sm">
            <div>
              <div className="text-[11px] text-gray-500">{t('agreement.signerName')}</div>
              <div className="font-semibold text-gray-900">{agreement.signerName || '—'}</div>
            </div>
            <div>
              <div className="text-[11px] text-gray-500">{t('agreement.signerPersonalId')}</div>
              <div className="font-medium text-gray-900">
                {agreement.signerPersonalId || '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-gray-500">{t('agreement.signedAt')}</div>
              <div className="font-medium text-gray-900">
                {formatTimestamp(agreement.signedAt)}
              </div>
            </div>
          </div>

          {agreement.signatureDataUrl && (
            <div className="rounded-lg border border-gray-200 bg-white p-2.5 flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={agreement.signatureDataUrl}
                alt={agreement.signerName || 'Signature'}
                className="max-h-28 w-auto object-contain"
              />
            </div>
          )}

          <div className="text-xs text-gray-600 flex flex-wrap items-center justify-between gap-2">
            <span>
              {t('agreement.itemsCount', { count: agreement.snapshot.items.length })} ·{' '}
              {agreement.snapshot.totalPrice.toFixed(2)} GEL
              {agreement.signerIp ? ` · IP: ${agreement.signerIp}` : ''}
            </span>
            <button
              type="button"
              onClick={() => setShowTermsPreview((prev) => !prev)}
              className="text-xs font-medium text-[#08964c] hover:underline"
            >
              {showTermsPreview ? t('agreement.hideTerms') : t('agreement.viewTerms')}
            </button>
          </div>

          {showTermsPreview && agreement.termsText && (
            <div className="rounded-lg border border-gray-200 bg-white p-3 text-xs text-gray-700 whitespace-pre-line max-h-48 overflow-y-auto">
              {agreement.termsText}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] disabled:opacity-50 transition-colors"
            >
              {downloadingPdf ? t('agreement.downloadingPdf') : `⬇ ${t('agreement.downloadPdf')}`}
            </button>
            <a
              href={signPath}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 transition-colors"
            >
              {t('agreement.openPrintView')}
            </a>
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerate(true, true)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 disabled:opacity-50 transition-colors"
            >
              {generating ? t('agreement.generating') : t('agreement.regenerateButton')}
            </button>
          </div>
        </div>
      )}

      {signingInPlace && agreement && (
        <InPlaceAgreementSigner
          agreement={agreement}
          initialLocale={selectedLocale}
          onSigned={handleInPlaceSigned}
          onClose={() => setSigningInPlace(false)}
        />
      )}
    </div>
  )
}
