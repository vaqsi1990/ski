'use client'

import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations, useLocale } from 'next-intl'
import { motion } from 'framer-motion'
import { Link } from '@/i18n/navigation'
import { ProductType } from '@/app/generated/prisma/enums'
import Prices, {
  NbgCurrencyBar,
  formatConvertedAmount,
  type CurrencyCode,
  type ExchangeRatesResponse,
} from '@/components/Prices'

type Product = {
  id: string
  type: string
  price: number
  size?: string | null
  createdAt: string
  updatedAt: string
}

const ItemsPage = () => {
  const t = useTranslations('equipment')
  const locale = useLocale()
  const searchParams = useSearchParams()
  const type = searchParams.get('type') || ''

  const [products, setProducts] = useState<Product[]>([])
  const [exchangeData, setExchangeData] = useState<ExchangeRatesResponse | null>(null)
  const [currency, setCurrency] = useState<CurrencyCode>('GEL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!type) {
      setLoading(false)
      return
    }

    let active = true

    const fetchProductsAndRates = async () => {
      setLoading(true)
      setError(null)
      try {
        const [productsRes, ratesRes] = await Promise.allSettled([
          fetch(`/api/products?type=${type}`, { cache: 'no-store' }),
          fetch('/api/exchange-rates'),
        ])

        if (!active) return

        if (productsRes.status !== 'fulfilled' || !productsRes.value.ok) {
          throw new Error('Failed to load products')
        }
        const json = await productsRes.value.json()
        setProducts(json.products || [])

        if (ratesRes.status === 'fulfilled' && ratesRes.value.ok) {
          const ratesJson = (await ratesRes.value.json()) as ExchangeRatesResponse
          if (ratesJson?.rates?.USD && ratesJson?.rates?.EUR && ratesJson?.rates?.RUB) {
            setExchangeData(ratesJson)
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load products')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    fetchProductsAndRates()
    return () => {
      active = false
    }
  }, [type])

  const formatGelCurrency = (amount: number) =>
    new Intl.NumberFormat(locale || 'ka-GE', { style: 'currency', currency: 'GEL' }).format(amount)

  const formatCurrency = (amount: number) => {
    if (currency === 'GEL' || !exchangeData?.rates) {
      return formatGelCurrency(amount)
    }
    return formatConvertedAmount(amount, currency, exchangeData.rates)
  }

  const getTypeLabel = (productType: string) => {
    switch (productType) {
      case ProductType.SKI:
        return t('items.skis.name')
      case ProductType.SNOWBOARD:
        return t('items.snowboards.name')
      case ProductType.SKI_BOOTS:
        return t('items.skiBoots.name')
      case ProductType.SNOWBOARD_BOOTS:
        return t('items.snowboardBoots.name')
      case ProductType.ADULT_CLOTH:
        return t('items.adultCloth.name')
      case ProductType.CHILD_CLOTH:
        return t('items.childCloth.name')
      case ProductType.ADULT_SKI_SET:
        return t('items.adultSkiSet.name')
      case ProductType.CHILD_SKI_SET:
        return t('items.childSkiSet.name')
      case ProductType.CHILD_SNOWBOARD_SET:
        return t('items.childSnowboardSet.name')
      case ProductType.ADULT_SNOWBOARD_SET:
        return t('items.adultSnowboardSet.name')
      case ProductType.ACCESSORY:
        return t('items.accessories.name')
      default:
        return productType
    }
  }

  const getPageTitle = () => {
    if (type === ProductType.SKI) return t('items.skis.name')
    if (type === ProductType.SNOWBOARD) return t('items.snowboards.name')
    if (type === ProductType.SKI_BOOTS) return t('items.skiBoots.name')
    if (type === ProductType.SNOWBOARD_BOOTS) return t('items.snowboardBoots.name')
    if (type === ProductType.ADULT_CLOTH) return t('items.adultCloth.name')
    if (type === ProductType.CHILD_CLOTH) return t('items.childCloth.name')
    if (type === ProductType.ADULT_SKI_SET) return t('items.adultSkiSet.name')
    if (type === ProductType.CHILD_SKI_SET) return t('items.childSkiSet.name')
    if (type === ProductType.CHILD_SNOWBOARD_SET) return t('items.childSnowboardSet.name')
    if (type === ProductType.ADULT_SNOWBOARD_SET) return t('items.adultSnowboardSet.name')
    if (type === ProductType.ACCESSORY) return t('items.accessories.name')
    return t('title')
  }

  if (!type) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Prices />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-center mb-4"
        >
          {getPageTitle()}
        </motion.h1>

        <NbgCurrencyBar
          currency={currency}
          onChange={setCurrency}
          exchangeData={exchangeData}
          className="mb-10 flex flex-col items-center"
        />

        {loading && (
          <div className="text-center py-20">
            <div className="inline-block animate-spin rounded-full h-10 w-10 border-b-2 border-[#08964c]" />
            <p className="mt-4 text-slate-600 text-base">{t('loading')}</p>
          </div>
        )}

        {!loading && error && (
          <div className="text-center py-20">
            <p className="text-red-600 text-base">{error}</p>
          </div>
        )}

        {!loading && !error && (
          <>
            {products.length === 0 ? (
              <div className="text-center py-20">
                <p className="text-slate-600 text-base">{t('empty')}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {products.map((product, index) => (
                  <motion.div
                    key={product.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: index * 0.05 }}
                    className="bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-all duration-300 p-6 flex flex-col justify-between min-h-[240px]"
                  >
                    <div>
                      <span className="inline-block px-3 py-1 bg-emerald-50 text-[#08964c] rounded-full text-xs font-semibold">
                        {getTypeLabel(product.type)}
                      </span>
                      {(product.type === ProductType.ADULT_CLOTH ||
                        product.type === ProductType.CHILD_CLOTH ||
                        product.type === ProductType.ACCESSORY) &&
                        product.size && (
                          <div className="mt-3">
                            <span className="inline-block px-3 py-1 bg-slate-100 text-slate-700 rounded-full text-xs font-medium">
                              {t('size')}: {product.size}
                            </span>
                          </div>
                        )}
                    </div>

                    <div className="pt-6 flex items-center justify-between gap-4 border-t border-slate-100 mt-6">
                      <div>
                        <p className="text-2xl font-bold text-slate-900 tabular-nums">
                          {formatCurrency(product.price)}
                        </p>
                        {currency !== 'GEL' && (
                          <p className="text-xs text-slate-400 tabular-nums">
                            {formatGelCurrency(product.price)}
                          </p>
                        )}
                      </div>
                      <Link
                        href={`/booking?productId=${product.id}`}
                        className="inline-flex items-center px-5 py-2.5 bg-[#08964c] hover:bg-[#077d3f] text-white text-sm font-semibold rounded-xl shadow-sm transition-colors"
                      >
                        {t('book')}
                      </Link>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default ItemsPage
