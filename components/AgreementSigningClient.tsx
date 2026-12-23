'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useLocale, useTranslations } from 'next-intl'
import SignaturePad, { type SignaturePadHandle } from '@/components/SignaturePad'
import {
  type AgreementLocale,
  getAgreementTerms,
  getAgreementUiCopy,
  normalizeAgreementLocale,
  type PublicRentalAgreementDto,
  stripTermsHeader,
} from '@/lib/rental-agreement'

type Props = {
  token: string
}

const LOCALE_OPTIONS: Array<{ code: AgreementLocale; label: string }> = [
  { code: 'ka', label: 'ქარ' },
  { code: 'en', label: 'ENG' },
  { code: 'ru', label: 'РУС' },
]

export default function AgreementSigningClient({ token }: Props) {
  const t = useTranslations('agreementPage')
  const routeLocale = normalizeAgreementLocale(useLocale())
  const [displayLocale, setDisplayLocale] = useState<AgreementLocale>(routeLocale)

  const [agreement, setAgreement] = useState<PublicRentalAgreementDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [signerName, setSignerName] = useState('')
  const [signerPersonalId, setSignerPersonalId] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [hasSignature, setHasSignature] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const signaturePadRef = useRef<SignaturePadHandle>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const initializedFieldsRef = useRef(false)

  useEffect(() => {
    if (submitError && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [submitError])

  const loadErrorTextRef = useRef(t('notFound'))
  useEffect(() => {
    loadErrorTextRef.current = t('notFound')
  }, [t])

  const activeLocale: AgreementLocale =
    agreement?.status === 'SIGNED' ? agreement.locale : displayLocale
  const copy = getAgreementUiCopy(activeLocale)
  const terms = getAgreementTerms(activeLocale)

  const formatDate = useCallback(
    (ymd: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '—'
      const [y, m, d] = ymd.split('-').map(Number)
      return new Intl.DateTimeFormat(activeLocale || undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(y, m - 1, d)))
    },
    [activeLocale],
  )

  const formatSignedAt = useCallback(
    (iso: string | null) => {
      if (!iso) return '—'
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return iso
      return new Intl.DateTimeFormat(activeLocale || undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Tbilisi',
      }).format(d)
    },
    [activeLocale],
  )

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)

    fetch(`/api/agreements/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.message || loadErrorTextRef.current)
        }
        return res.json() as Promise<{ agreement: PublicRentalAgreementDto }>
      })
      .then((data) => {
        if (cancelled) return
        setAgreement(data.agreement)
        if (!initializedFieldsRef.current) {
          initializedFieldsRef.current = true
          setSignerName(data.agreement.snapshot.customerName || '')
          setSignerPersonalId(data.agreement.snapshot.personalId || '')
        }
      })
      .catch((err) => {
        if (cancelled) return
        console.error(err)
        setLoadError(err instanceof Error ? err.message : loadErrorTextRef.current)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [token])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!agreement || agreement.status === 'SIGNED') return

    setSubmitError(null)

    const cleanName = signerName.trim()
    if (!cleanName) {
      setSubmitError(copy.errors.nameRequired)
      return
    }
    if (!acceptedTerms) {
      setSubmitError(copy.errors.acceptRequired)
      return
    }

    const signatureDataUrl = signaturePadRef.current?.toPngDataUrl()
    if (!signatureDataUrl) {
      setSubmitError(copy.errors.signatureRequired)
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch(`/api/agreements/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signerName: cleanName,
          signerPersonalId: signerPersonalId.trim(),
          acceptedTerms: true,
          signatureDataUrl,
          locale: displayLocale,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (res.status === 409 && data.agreement) {
          setAgreement(data.agreement)
          return
        }
        throw new Error(data.message || copy.errors.submitFailed)
      }
      setAgreement(data.agreement)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      console.error(err)
      setSubmitError(err instanceof Error ? err.message : copy.errors.submitFailed)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="text-sm text-gray-600 font-medium">{t('loading')}</div>
      </div>
    )
  }

  if (loadError || !agreement) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-gray-200 shadow-sm p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 mx-auto flex items-center justify-center text-xl font-bold">
            !
          </div>
          <h1 className="text-lg font-bold text-gray-900">{t('unavailableTitle')}</h1>
          <p className="text-sm text-gray-600">{loadError || t('notFound')}</p>
        </div>
      </div>
    )
  }

  const { snapshot } = agreement
  const isSigned = agreement.status === 'SIGNED'

  return (
    <div className="min-h-screen bg-gray-50 py-4 sm:py-8 px-3 sm:px-6 print:bg-white print:py-0 print:px-0">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Top Header Card */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 sm:p-6 print:border-0 print:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Image
                src="/logo2.png"
                alt="Ski Rent Fanatic"
                width={42}
                height={42}
                className="h-10 w-10 object-contain"
                priority
              />
              <div>
                <div className="text-sm font-bold tracking-tight text-gray-900">
                  SKI RENT FANATIC
                </div>
                <div className="text-xs text-gray-500">{terms.shopLine}</div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 print:hidden">
              {!isSigned &&
                LOCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    disabled={submitting}
                    onClick={() => setDisplayLocale(opt.code)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                      displayLocale === opt.code
                        ? 'bg-[#08964c] text-white border-[#08964c]'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-gray-100 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-gray-900">{terms.title}</h1>
              {!isSigned && (
                <p className="text-xs sm:text-sm text-gray-600 mt-1">{terms.subtitle}</p>
              )}
            </div>
            <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 text-[#08964c] border border-emerald-200">
              {snapshot.source === 'DIRECT_VISITOR' ? copy.walkInBadge : snapshot.reference}
            </span>
          </div>
        </div>

        {/* Signed Confirmation Banner */}
        {isSigned && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-sm font-bold text-emerald-900">
                <span className="w-6 h-6 rounded-full bg-[#08964c] text-white inline-flex items-center justify-center text-xs">
                  ✓
                </span>
                <span>{t('signedBannerTitle')}</span>
              </div>
              <p className="text-xs text-emerald-800">
                {t('signedBannerDesc', {
                  name: agreement.signerName || snapshot.customerName,
                  date: formatSignedAt(agreement.signedAt),
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="print:hidden shrink-0 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-100 transition-colors"
            >
              {t('printButton')}
            </button>
          </div>
        )}

        {/* Rental Summary Card */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 sm:p-6 space-y-4 print:border-gray-300 print:shadow-none">
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-700">
            {copy.rentalDetailsTitle}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <div className="text-xs text-gray-500">{copy.fields.renter}</div>
              <div className="font-semibold text-gray-900">{snapshot.customerName || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">{copy.fields.phone}</div>
              <div className="font-medium text-gray-900">{snapshot.phoneNumber || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">{copy.fields.personalId}</div>
              <div className="font-medium text-gray-900">{snapshot.personalId || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">{copy.fields.dates}</div>
              <div className="font-medium text-gray-900">
                {formatDate(snapshot.startDate)}
                {snapshot.endDate && snapshot.endDate !== snapshot.startDate
                  ? ` – ${formatDate(snapshot.endDate)}`
                  : ''}{' '}
                <span className="text-xs text-gray-500">
                  ({snapshot.days} {copy.fields.daysUnit})
                </span>
              </div>
            </div>
          </div>

          {snapshot.participants.length > 1 && (
            <div className="pt-3 border-t border-gray-100">
              <div className="text-xs font-semibold text-gray-600 mb-1.5">
                {copy.fields.participants} ({snapshot.numberOfPeople})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {snapshot.participants.map((p, idx) => (
                  <span
                    key={`${p.name}-${idx}`}
                    className="px-2.5 py-1 rounded-lg bg-gray-100 text-xs text-gray-800 font-medium"
                  >
                    {idx + 1}. {p.name}
                    {p.personalId ? ` (${p.personalId})` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-gray-100 space-y-2">
            <div className="text-xs font-semibold text-gray-600">{copy.fields.equipment}</div>
            {snapshot.items.length === 0 ? (
              <div className="text-sm text-gray-500">—</div>
            ) : (
              <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden">
                {snapshot.items.map((item, idx) => (
                  <li
                    key={`${item.label}-${idx}`}
                    className="px-3 py-2 flex items-start justify-between gap-2 text-xs sm:text-sm bg-gray-50/50"
                  >
                    <div>
                      <span className="font-semibold text-gray-900">
                        {item.quantity > 1 ? `${item.quantity}× ` : ''}
                        {item.label}
                      </span>
                      {item.details && (
                        <div className="text-xs text-gray-600 mt-0.5">{item.details}</div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-700">{copy.fields.totalPrice}</span>
            <span className="text-lg font-bold text-[#08964c]">
              {snapshot.totalPrice.toFixed(2)} GEL
            </span>
          </div>
        </div>

        {/* Terms & Clauses Card */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 sm:p-6 space-y-3 print:border-gray-300 print:shadow-none">
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-700">
            {copy.termsTitle}
          </h2>

          {isSigned && agreement.termsText ? (
            <div className="whitespace-pre-line text-xs sm:text-sm leading-relaxed text-gray-700">
              {stripTermsHeader(agreement.termsText, terms.title, terms.shopLine)}
            </div>
          ) : (
            <div className="space-y-3">
              {terms.clauses.map((clause) => (
                <div key={clause.heading} className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-bold text-gray-900">{clause.heading}</h3>
                  <p className="text-xs sm:text-sm leading-relaxed text-gray-700">{clause.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Signature Form or Signed Proof */}
        {isSigned ? (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 sm:p-6 space-y-4 print:border-gray-300 print:shadow-none">
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-700">
              {copy.signatureTitle}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <div>
                <div className="text-xs text-gray-500">{copy.fields.signerName}</div>
                <div className="font-semibold text-gray-900">{agreement.signerName || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{copy.fields.signerPersonalId}</div>
                <div className="font-medium text-gray-900">
                  {agreement.signerPersonalId || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{copy.fields.signedAt}</div>
                <div className="font-medium text-gray-900">
                  {formatSignedAt(agreement.signedAt)}
                </div>
              </div>
            </div>

            {agreement.signatureDataUrl && (
              <div className="rounded-xl border border-gray-200 bg-white p-3 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={agreement.signatureDataUrl}
                  alt={agreement.signerName || 'Signature'}
                  className="max-h-40 w-auto object-contain"
                />
              </div>
            )}
          </div>
        ) : (
          <form
            noValidate
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 sm:p-6 space-y-4"
          >
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-700">
              {copy.signatureTitle}
            </h2>

            {submitError && (
              <div
                ref={errorRef}
                className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs sm:text-sm text-red-700"
              >
                {submitError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {copy.fields.signerName} *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={signerName}
                  disabled={submitting}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder={copy.fields.signerNamePlaceholder}
                  className="w-full px-3 py-2.5 text-base sm:text-sm border border-gray-300 rounded-xl bg-white text-black focus:outline-none focus:ring-2 focus:ring-[#08964c]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {copy.fields.signerPersonalId}
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={signerPersonalId}
                  disabled={submitting}
                  onChange={(e) => setSignerPersonalId(e.target.value)}
                  placeholder={copy.fields.signerPersonalIdPlaceholder}
                  className="w-full px-3 py-2.5 text-base sm:text-sm border border-gray-300 rounded-xl bg-white text-black focus:outline-none focus:ring-2 focus:ring-[#08964c]"
                />
              </div>
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedTerms}
                disabled={submitting}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 h-5 w-5 rounded border-gray-300 text-[#08964c] focus:ring-[#08964c] shrink-0"
              />
              <span className="text-xs sm:text-sm text-gray-800 leading-snug">
                {copy.acceptCheckbox}
              </span>
            </label>

            <div>
              <div className="text-xs font-semibold text-gray-700 mb-1.5">
                {copy.drawSignatureLabel} *
              </div>
              <SignaturePad
                ref={signaturePadRef}
                placeholder={copy.signaturePlaceholder}
                clearLabel={copy.clearSignature}
                signedHint={hasSignature ? copy.signatureCaptured : undefined}
                disabled={submitting}
                onChange={setHasSignature}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 px-5 rounded-xl bg-[#08964c] text-white text-base font-bold shadow-sm hover:bg-[#067a3e] active:scale-[0.99] disabled:opacity-50 transition-all"
            >
              {submitting ? copy.submitting : copy.submitButton}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
