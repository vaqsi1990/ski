export const CLOTHING_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL'] as const
export const CHILD_AGES = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const
export const SPECIAL_PRODUCT_TYPES = new Set([
  'STEP_ON',
  'SKI_TOUR',
  'SHORT_CARVING_SKIS',
  'SPLITBOARD_SETUP',
])

export function isSpecialProductType(productType: string): boolean {
  return SPECIAL_PRODUCT_TYPES.has(productType)
}

export const REPAIR_PRODUCT_TYPE = 'REPAIR_SERVICE' as const
export const REPAIR_TIME_SLOTS = [
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
] as const

export function isRepairProductType(productType: string): boolean {
  return productType === REPAIR_PRODUCT_TYPE
}

export function isValidRepairTime(value: string): boolean {
  return (REPAIR_TIME_SLOTS as readonly string[]).includes(value)
}

export const SNOWBOARD_PRO_SET_PRICES = [90, 100, 110, 120, 130, 140, 150] as const

export function getProductPriceOptions(product: {
  type: string
  professional?: boolean | null
}): readonly number[] | null {
  if (product.type === 'PROFESSIONAL_SNOWBOARD_SET') {
    return SNOWBOARD_PRO_SET_PRICES
  }
  return null
}

export type ClothingSize = (typeof CLOTHING_SIZES)[number]

export type ItemUnitSpec = {
  footSize?: string
  height?: string
  weight?: string
  clothingSize?: string
  age?: string
}

export type ItemSpecRequirement = {
  footSize: boolean
  height: boolean
  weight: boolean
  clothingSize: boolean
  childAge: boolean
}

const EMPTY_REQ: ItemSpecRequirement = {
  footSize: false,
  height: false,
  weight: false,
  clothingSize: false,
  childAge: false,
}

export function getItemSpecRequirement(productType: string): ItemSpecRequirement {
  switch (productType) {
    case 'ADULT_SKI_SET':
    case 'SKI':
      return {
        footSize: true,
        height: true,
        weight: true,
        clothingSize: false,
        childAge: false,
      }
    case 'CHILD_SKI_SET':
      return {
        footSize: true,
        height: true,
        weight: true,
        clothingSize: false,
        childAge: true,
      }
    case 'SKI_BOOTS':
    case 'SNOWBOARD_BOOTS':
      return {
        footSize: true,
        height: false,
        weight: false,
        clothingSize: false,
        childAge: false,
      }
    case 'ADULT_SNOWBOARD_SET':
    case 'PROFESSIONAL_SNOWBOARD_SET':
    case 'SNOWBOARD':
      return {
        footSize: true,
        height: true,
        weight: false,
        clothingSize: false,
        childAge: false,
      }
    case 'CHILD_SNOWBOARD_SET':
      return {
        footSize: true,
        height: true,
        weight: false,
        clothingSize: false,
        childAge: true,
      }
    case 'ADULT_CLOTH':
    case 'CHILD_CLOTH':
    case 'CLOTHES':
      return {
        footSize: false,
        height: false,
        weight: false,
        clothingSize: true,
        childAge: false,
      }
    case 'STEP_ON':
    case 'SPLITBOARD_SETUP':
      return {
        footSize: true,
        height: true,
        weight: false,
        clothingSize: false,
        childAge: false,
      }
    case 'SKI_TOUR':
      return {
        footSize: true,
        height: true,
        weight: true,
        clothingSize: false,
        childAge: false,
      }
    case 'SHORT_CARVING_SKIS':
      return {
        footSize: true,
        height: false,
        weight: true,
        clothingSize: false,
        childAge: false,
      }
    default:
      return EMPTY_REQ
  }
}

export function needsAnySpec(req: ItemSpecRequirement): boolean {
  return req.footSize || req.height || req.weight || req.clothingSize || req.childAge
}

function cleanStr(val: unknown): string {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val)
  if (typeof val === 'string') return val.trim()
  return ''
}

export function sanitizeUnitSpec(raw: unknown, req: ItemSpecRequirement): ItemUnitSpec {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const out: ItemUnitSpec = {}
  if (req.childAge) {
    const age = cleanStr(obj.age)
    if (age) out.age = age
  }
  if (req.footSize) {
    const footSize = cleanStr(obj.footSize)
    if (footSize) out.footSize = footSize
  }
  if (req.height) {
    const height = cleanStr(obj.height)
    if (height) out.height = height
  }
  if (req.weight) {
    const weight = cleanStr(obj.weight)
    if (weight) out.weight = weight
  }
  if (req.clothingSize) {
    const size = cleanStr(obj.clothingSize).toUpperCase()
    if (size) out.clothingSize = size
  }
  return out
}

export function validateUnitSpec(spec: ItemUnitSpec, req: ItemSpecRequirement): string | null {
  if (req.childAge) {
    const age = Number(spec.age)
    if (!Number.isInteger(age) || age < 3 || age > 12) {
      return 'Child age must be between 3 and 12 years'
    }
  }
  if (req.footSize) {
    const foot = Number(spec.footSize)
    if (!Number.isFinite(foot) || foot < 20 || foot > 52) {
      return 'Foot size must be between 20 and 52 (EU)'
    }
  }
  if (req.height) {
    const height = Number(spec.height)
    if (!Number.isFinite(height) || height < 70 || height > 230) {
      return 'Height must be between 70 and 230 cm'
    }
  }
  if (req.weight) {
    const weight = Number(spec.weight)
    if (!Number.isFinite(weight) || weight < 10 || weight > 180) {
      return 'Weight must be between 10 and 180 kg'
    }
  }
  if (req.clothingSize) {
    if (!spec.clothingSize || !CLOTHING_SIZES.includes(spec.clothingSize as ClothingSize)) {
      return 'Clothing size must be one of XS, S, M, L, XL, XXL, XXXL, XXXXL'
    }
  }
  return null
}

function formatSingleSpec(spec: ItemUnitSpec): string {
  const parts: string[] = []
  if (spec.age) parts.push(`Age ${spec.age}`)
  if (spec.footSize) parts.push(`EU ${spec.footSize}`)
  if (spec.height) parts.push(`${spec.height} cm`)
  if (spec.weight) parts.push(`${spec.weight} kg`)
  if (spec.clothingSize) parts.push(`Size ${spec.clothingSize}`)
  return parts.join(', ')
}

export function formatItemSpecsSummary(details: unknown): string {
  if (!Array.isArray(details) || details.length === 0) return ''
  const formatted = details
    .filter((entry): entry is ItemUnitSpec => Boolean(entry) && typeof entry === 'object')
    .map((entry) => formatSingleSpec(entry))
    .filter(Boolean)

  if (formatted.length === 0) return ''
  if (formatted.length === 1) return formatted[0]
  return formatted.map((text, idx) => `#${idx + 1}: ${text}`).join(' | ')
}

export function sanitizeOptionalProductDetails(
  rawDetails: unknown,
  productType: string,
): { valid: true; details: ItemUnitSpec[] } | { valid: false; error: string } {
  const req = getItemSpecRequirement(productType)
  if (!needsAnySpec(req) || !Array.isArray(rawDetails)) {
    return { valid: true, details: [] }
  }

  const sanitizedUnits: ItemUnitSpec[] = []
  for (const unit of rawDetails) {
    const spec = sanitizeUnitSpec(unit, req)
    if (req.childAge && spec.age) {
      const age = Number(spec.age)
      if (!Number.isInteger(age) || age < 3 || age > 12) {
        return { valid: false, error: 'Child age must be between 3 and 12 years' }
      }
    }
    if (req.footSize && spec.footSize) {
      const foot = Number(spec.footSize)
      if (!Number.isFinite(foot) || foot < 20 || foot > 52) {
        return { valid: false, error: 'Foot size must be between 20 and 52 (EU)' }
      }
    }
    if (req.height && spec.height) {
      const height = Number(spec.height)
      if (!Number.isFinite(height) || height < 70 || height > 230) {
        return { valid: false, error: 'Height must be between 70 and 230 cm' }
      }
    }
    if (req.weight && spec.weight) {
      const weight = Number(spec.weight)
      if (!Number.isFinite(weight) || weight < 10 || weight > 180) {
        return { valid: false, error: 'Weight must be between 10 and 180 kg' }
      }
    }
    if (req.clothingSize && spec.clothingSize) {
      if (!CLOTHING_SIZES.includes(spec.clothingSize as ClothingSize)) {
        return {
          valid: false,
          error: 'Clothing size must be one of XS, S, M, L, XL, XXL, XXXL, XXXXL',
        }
      }
    }
    sanitizedUnits.push(spec)
  }

  const hasAnyValue = sanitizedUnits.some((u) => Object.keys(u).length > 0)
  return { valid: true, details: hasAnyValue ? sanitizedUnits : [] }
}

export type AdminBookingProductDto = {
  productId: string
  productType: string
  size: string | null
  standard: boolean
  professional: boolean
  description: string | null
  price: number
  unitPrice?: number | null
  quantity: number
  details: ItemUnitSpec[]
}

export function formatAdminBookingProducts(
  products: Array<{
    productId: string
    quantity: number
    unitPrice?: number | null
    details: unknown
    product: {
      type: string
      size: string | null
      standard: boolean
      professional: boolean
      description: string | null
      price: number
    }
  }>,
): AdminBookingProductDto[] {
  return products.map((bp) => ({
    productId: bp.productId,
    productType: bp.product.type,
    size: bp.product.size,
    standard: bp.product.standard,
    professional: bp.product.professional,
    description: bp.product.description,
    price: bp.unitPrice ?? bp.product.price,
    unitPrice: bp.unitPrice ?? null,
    quantity: bp.quantity,
    details: Array.isArray(bp.details) ? (bp.details as ItemUnitSpec[]) : [],
  }))
}
