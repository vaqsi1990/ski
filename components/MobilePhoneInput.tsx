'use client'

import React, { useEffect, useState } from 'react'

type CountryOption = {
  code: string
  dial: string
  label: string
}

const COUNTRY_OPTIONS: CountryOption[] = [
  { code: 'GE', dial: '+995', label: '🇬🇪 +995 (GE)' },
  { code: 'RU', dial: '+7', label: '🇷🇺 +7 (RU)' },
  { code: 'UA', dial: '+380', label: '🇺🇦 +380 (UA)' },
  { code: 'IL', dial: '+972', label: '🇮🇱 +972 (IL)' },
  { code: 'GB', dial: '+44', label: '🇬🇧 +44 (UK)' },
  { code: 'DE', dial: '+49', label: '🇩🇪 +49 (DE)' },
  { code: 'FR', dial: '+33', label: '🇫🇷 +33 (FR)' },
  { code: 'IT', dial: '+39', label: '🇮🇹 +39 (IT)' },
  { code: 'PL', dial: '+48', label: '🇵🇱 +48 (PL)' },
  { code: 'TR', dial: '+90', label: '🇹🇷 +90 (TR)' },
  { code: 'AM', dial: '+374', label: '🇦🇲 +374 (AM)' },
  { code: 'AZ', dial: '+994', label: '🇦🇿 +994 (AZ)' },
  { code: 'AE', dial: '+971', label: '🇦🇪 +971 (AE)' },
  { code: 'US', dial: '+1', label: '🇺🇸 +1 (US)' },
  { code: 'NL', dial: '+31', label: '🇳🇱 +31 (NL)' },
  { code: 'ES', dial: '+34', label: '🇪🇸 +34 (ES)' },
  { code: 'AT', dial: '+43', label: '🇦🇹 +43 (AT)' },
  { code: 'CH', dial: '+41', label: '🇨🇭 +41 (CH)' },
  { code: 'SA', dial: '+966', label: '🇸🇦 +966 (SA)' },
  { code: 'BY', dial: '+375', label: '🇧🇾 +375 (BY)' },
  { code: 'KZ', dial: '+77', label: '🇰🇿 +77 (KZ)' },
  { code: 'OTHER', dial: '+', label: '🌐 +' },
]

// Sort longest dial prefix first so +380 matches before +3, +995 before +9, +77 before +7
const DIAL_MATCH_ORDER = COUNTRY_OPTIONS.filter((c) => c.dial !== '+').sort(
  (a, b) => b.dial.length - a.dial.length,
)

function parsePhoneValue(
  value: string,
  preferredDial?: string,
): { dial: string; national: string } {
  const trimmed = value.trim()
  if (!trimmed) {
    return { dial: preferredDial || '+995', national: '' }
  }

  const digits = trimmed.replace(/\D/g, '')
  if (!digits) {
    return { dial: preferredDial || '+', national: '' }
  }

  const withPlus = `+${digits}`
  if (preferredDial === '+7' && withPlus.startsWith('+7')) {
    return { dial: '+7', national: digits.slice(1) }
  }

  for (const option of DIAL_MATCH_ORDER) {
    if (withPlus.startsWith(option.dial)) {
      const rest = digits.slice(option.dial.length - 1)
      return { dial: option.dial, national: rest }
    }
  }

  if (trimmed.startsWith('+')) {
    return { dial: '+', national: digits }
  }

  // If user typed a local Georgian mobile like 577614151 without country code
  if (digits.startsWith('5') && digits.length === 9) {
    return { dial: '+995', national: digits }
  }

  return { dial: preferredDial || '+', national: digits }
}

type MobilePhoneInputProps = {
  value: string
  onChange: (val: string) => void
  name?: string
  hasError?: boolean
  placeholder?: string
}

export default function MobilePhoneInput({
  value,
  onChange,
  name,
  hasError = false,
  placeholder = '577 61 41 51',
}: MobilePhoneInputProps) {
  const [selectedDial, setSelectedDial] = useState<string>(() => parsePhoneValue(value).dial)

  useEffect(() => {
    if (!value.trim()) return
    const parsed = parsePhoneValue(value, selectedDial)
    setSelectedDial(parsed.dial)
  }, [value, selectedDial])

  const parsed = parsePhoneValue(value, selectedDial)
  const dial = selectedDial
  const national = parsed.national

  const handleDialChange = (nextDial: string) => {
    setSelectedDial(nextDial)
    const cleanNational = national.replace(/\D/g, '')
    if (nextDial === '+') {
      onChange(cleanNational ? `+${cleanNational}` : '')
      return
    }
    const dialDigits = nextDial.replace(/\D/g, '')
    onChange(cleanNational ? `${dialDigits}${cleanNational}` : '')
  }

  const handleNationalChange = (rawInput: string) => {
    const trimmed = rawInput.trim()
    if (trimmed.startsWith('+')) {
      const allDigits = trimmed.replace(/\D/g, '')
      const reparsed = parsePhoneValue(allDigits ? `+${allDigits}` : '+')
      setSelectedDial(reparsed.dial)
      onChange(allDigits ? `+${allDigits}` : '+')
      return
    }
    const cleanDigits = rawInput.replace(/\D/g, '')
    if (!cleanDigits) {
      onChange('')
      return
    }
    if (dial === '+') {
      onChange(`+${cleanDigits}`)
      return
    }
    const dialDigits = dial.replace(/\D/g, '')
    if (
      dialDigits.length > 0 &&
      cleanDigits.startsWith(dialDigits) &&
      cleanDigits.length >= dialDigits.length + 7
    ) {
      onChange(cleanDigits)
      return
    }
    onChange(`${dialDigits}${cleanDigits}`)
  }

  const borderClass = hasError ? 'border-red-500' : 'border-slate-200'

  return (
    <div className="flex w-full items-stretch gap-2">
      <select
        aria-label="Country dial code"
        value={dial}
        onChange={(e) => handleDialChange(e.target.value)}
        className={`min-h-[44px] w-[112px] shrink-0 touch-manipulation rounded-xl border bg-white px-2.5 py-2 text-base font-medium text-slate-900 focus:border-[#08964c] focus:outline-none sm:w-[118px] sm:text-sm ${borderClass}`}
      >
        {COUNTRY_OPTIONS.map((opt) => (
          <option key={opt.code} value={opt.dial}>
            {opt.label}
          </option>
        ))}
      </select>
      <input
        type="tel"
        name={name}
        inputMode="tel"
        autoComplete="tel-national"
        placeholder={dial === '+' ? '+123456789' : placeholder}
        value={national}
        onChange={(e) => handleNationalChange(e.target.value)}
        className={`min-h-[44px] min-w-0 flex-1 rounded-xl border bg-white px-3.5 py-2 text-base text-slate-900 focus:border-[#08964c] focus:outline-none sm:text-sm ${borderClass}`}
      />
    </div>
  )
}
