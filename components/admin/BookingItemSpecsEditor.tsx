'use client'

import React from 'react'
import { useTranslations } from 'next-intl'
import {
  CHILD_AGES,
  CLOTHING_SIZES,
  getItemSpecRequirement,
  needsAnySpec,
  type ItemUnitSpec,
} from '@/lib/item-specs'

export type EditableBookingProductSpec = {
  productId: string
  productType: string
  quantity: number
  size?: string | null
  standard?: boolean
  professional?: boolean
  description?: string | null
  details: ItemUnitSpec[]
}

type Props = {
  items: EditableBookingProductSpec[]
  onChange: (next: EditableBookingProductSpec[]) => void
}

export default function BookingItemSpecsEditor({ items, onChange }: Props) {
  const tFlow = useTranslations('bookingFlow')
  const tAdmin = useTranslations('admin')

  const specItems = items
    .map((item, originalIndex) => ({
      item,
      originalIndex,
      req: getItemSpecRequirement(item.productType),
    }))
    .filter(({ req }) => needsAnySpec(req))

  if (specItems.length === 0) return null

  const updateUnitField = (
    itemIndex: number,
    unitIndex: number,
    field: keyof ItemUnitSpec,
    value: string,
  ) => {
    const next = items.map((entry, idx) => {
      if (idx !== itemIndex) return entry
      const unitCount = Math.max(1, entry.quantity)
      const padded: ItemUnitSpec[] = Array.from({ length: unitCount }, (_, uIdx) => ({
        ...(entry.details[uIdx] || {}),
      }))
      if (value === '') {
        delete padded[unitIndex][field]
      } else {
        padded[unitIndex][field] = value
      }
      return { ...entry, details: padded }
    })
    onChange(next)
  }

  return (
    <div className="pt-3 border-t border-gray-200 space-y-3">
      <div className="text-sm font-semibold text-black">{tFlow('specsSectionTitle')}</div>

      <div className="space-y-3">
        {specItems.map(({ item, originalIndex, req }) => {
          const unitCount = Math.max(1, item.quantity)
          const tierLabel = item.standard
            ? 'Standard'
            : item.professional
              ? 'Professional'
              : ''
          const metaParts = [
            tierLabel,
            item.description || '',
          ].filter(Boolean)

          return (
            <div
              key={`${item.productId}-${originalIndex}`}
              className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-gray-900">
                  {item.quantity > 1 ? `${item.quantity}× ` : ''}
                  {tAdmin(`equipment.types.${item.productType}`)}
                  {metaParts.length > 0 ? ` (${metaParts.join(' · ')})` : ''}
                </div>
              </div>

              <div className="space-y-2">
                {Array.from({ length: unitCount }, (_, unitIdx) => {
                  const unitSpec = item.details[unitIdx] || {}
                  return (
                    <div
                      key={unitIdx}
                      className="rounded-lg border border-gray-200 bg-white p-2.5 space-y-2"
                    >
                      {unitCount > 1 && (
                        <div className="text-[11px] font-semibold text-[#08964c]">
                          {tFlow('unitNumber', { number: unitIdx + 1 })}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {req.childAge && (
                          <div>
                            <label className="block text-[11px] font-medium text-gray-700 mb-1">
                              {tFlow('childAgeLabel')}
                            </label>
                            <select
                              value={unitSpec.age || ''}
                              onChange={(e) =>
                                updateUnitField(originalIndex, unitIdx, 'age', e.target.value)
                              }
                              className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs text-black bg-white"
                            >
                              <option value="">{tFlow('selectOption')}</option>
                              {CHILD_AGES.map((age) => (
                                <option key={age} value={String(age)}>
                                  {tFlow('yearsOld', { age })}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {req.footSize && (
                          <div>
                            <label className="block text-[11px] font-medium text-gray-700 mb-1">
                              {tFlow('footSizeLabel')}
                            </label>
                            <input
                              type="number"
                              min={20}
                              max={52}
                              step="0.5"
                              value={unitSpec.footSize || ''}
                              onChange={(e) =>
                                updateUnitField(originalIndex, unitIdx, 'footSize', e.target.value)
                              }
                              placeholder="20–52"
                              className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs text-black bg-white"
                            />
                          </div>
                        )}

                        {req.height && (
                          <div>
                            <label className="block text-[11px] font-medium text-gray-700 mb-1">
                              {tFlow('heightLabel')}
                            </label>
                            <input
                              type="number"
                              min={70}
                              max={230}
                              value={unitSpec.height || ''}
                              onChange={(e) =>
                                updateUnitField(originalIndex, unitIdx, 'height', e.target.value)
                              }
                              placeholder="70–230"
                              className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs text-black bg-white"
                            />
                          </div>
                        )}

                        {req.weight && (
                          <div>
                            <label className="block text-[11px] font-medium text-gray-700 mb-1">
                              {tFlow('weightLabel')}
                            </label>
                            <input
                              type="number"
                              min={10}
                              max={180}
                              value={unitSpec.weight || ''}
                              onChange={(e) =>
                                updateUnitField(originalIndex, unitIdx, 'weight', e.target.value)
                              }
                              placeholder="10–180"
                              className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs text-black bg-white"
                            />
                          </div>
                        )}

                        {req.clothingSize && (
                          <div>
                            <label className="block text-[11px] font-medium text-gray-700 mb-1">
                              {tFlow('clothingSizeLabel')}
                            </label>
                            <select
                              value={unitSpec.clothingSize || ''}
                              onChange={(e) =>
                                updateUnitField(
                                  originalIndex,
                                  unitIdx,
                                  'clothingSize',
                                  e.target.value,
                                )
                              }
                              className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs text-black bg-white"
                            >
                              <option value="">{tFlow('selectOption')}</option>
                              {CLOTHING_SIZES.map((sz) => (
                                <option key={sz} value={sz}>
                                  {sz}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
