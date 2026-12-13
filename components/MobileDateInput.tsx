'use client'

import React from 'react'

type MobileDateInputProps = {
  id?: string
  value: string
  min?: string
  max?: string
  onChange: (value: string) => void
  placeholder?: string
  hasError?: boolean
  disabled?: boolean
}

export default function MobileDateInput({
  id,
  value,
  min,
  max,
  onChange,
  placeholder = 'YYYY-MM-DD',
  hasError = false,
  disabled = false,
}: MobileDateInputProps) {
  return (
    <div
      className={`relative flex min-h-[46px] w-full items-center justify-between rounded-xl border bg-white px-4 py-2.5 text-base transition-colors focus-within:border-[#08964c] focus-within:ring-1 focus-within:ring-[#08964c]/30 sm:text-sm ${
        hasError ? 'border-red-500' : 'border-slate-200'
      } ${disabled ? 'cursor-not-allowed bg-slate-100 opacity-60' : ''}`}
    >
      <span
        className={`pointer-events-none truncate tabular-nums ${
          value ? 'font-medium text-slate-900' : 'text-slate-400'
        }`}
      >
        {value || placeholder}
      </span>
      <svg
        className="pointer-events-none ml-2 h-4 w-4 shrink-0 text-slate-500"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
        <line x1="16" x2="16" y1="2" y2="6" />
        <line x1="8" x2="8" y1="2" y2="6" />
        <line x1="3" x2="21" y1="10" y2="10" />
      </svg>
      <input
        type="date"
        id={id}
        aria-label={placeholder}
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.()
          } catch {
            // Safari and older mobile browsers open native picker automatically on tap
          }
        }}
        className="mobile-date-native absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 [color-scheme:light] disabled:cursor-not-allowed"
      />
    </div>
  )
}
