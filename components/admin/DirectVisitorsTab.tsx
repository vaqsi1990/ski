'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import MobileDateInput from '@/components/MobileDateInput'
import { getTodayTbilisiYmd, inclusiveDaysYmd } from '@/lib/date-range'
import {
  calculateDailySubtotal,
  calculateDirectVisitorTotal,
  formatGelCurrency,
  type DirectVisitorDto,
  type DirectVisitorItem,
  type DirectVisitorParticipant,
  type DirectVisitorStatusValue,
} from '@/lib/direct-visitors'
import { arePhotoCountsEqual, type BookingPhotoCounts } from '@/lib/booking-photos'
import { type AgreementSummary, areAgreementSummariesEqual } from '@/lib/rental-agreement'
import { compressImageFile } from '@/lib/image-compress'
import BookingPhotosManager from '@/components/admin/BookingPhotosManager'
import BookingAgreementManager from '@/components/admin/BookingAgreementManager'
import VisitorSourceStatsCard from '@/components/admin/VisitorSourceStatsCard'

type EditableItemRow = {
  name: string
  pricePerDay: string
  quantity: string
}

type EditableParticipantRow = {
  customerName: string
  phoneNumber: string
  personalId: string
  items: EditableItemRow[]
}

type VisitorFormState = {
  participants: EditableParticipantRow[]
  visitDate: string
  endDate: string
  numberOfPeople: string
  status: DirectVisitorStatusValue
  notes: string
}

type VisitorsResponse = {
  visitors: DirectVisitorDto[]
  summary: {
    totalCount: number
    totalPeople: number
    totalRevenue: number
    activeCount: number
    todayPeople: number
  }
  pagination: {
    total: number
    page: number
    limit: number
    totalPages: number
  }
}

type StagedPhoto = {
  id: string
  file: File
  previewUrl: string
}

const PAGE_SIZE = 20
const PHOTO_UPLOAD_BATCH_SIZE = 2

function createEmptyItemRow(): EditableItemRow {
  return { name: '', pricePerDay: '', quantity: '1' }
}

function createEmptyParticipant(): EditableParticipantRow {
  return { customerName: '', phoneNumber: '', personalId: '', items: [createEmptyItemRow()] }
}

function resizeParticipants(
  current: EditableParticipantRow[],
  targetCount: number,
): EditableParticipantRow[] {
  const safeCount = Math.max(1, Math.min(50, targetCount))
  if (current.length === safeCount) return current
  if (current.length > safeCount) return current.slice(0, safeCount)
  const next = [...current]
  while (next.length < safeCount) {
    next.push(createEmptyParticipant())
  }
  return next
}

function createInitialForm(): VisitorFormState {
  const today = getTodayTbilisiYmd()
  return {
    participants: [createEmptyParticipant()],
    visitDate: today,
    endDate: today,
    numberOfPeople: '1',
    status: 'ACTIVE',
    notes: '',
  }
}

function parseFormItemsForPreview(rows: EditableItemRow[]): DirectVisitorItem[] {
  return rows.map((row) => {
    const price = Number(row.pricePerDay)
    const qty = Number(row.quantity)
    return {
      name: row.name.trim(),
      pricePerDay: Number.isFinite(price) && price >= 0 ? price : 0,
      quantity: Number.isInteger(qty) && qty >= 1 ? qty : 1,
    }
  })
}

type DirectVisitorsFilterState = {
  search: string
  status: 'all' | DirectVisitorStatusValue
  dateFrom: string
  dateTo: string
}

const DEFAULT_DV_FILTERS: DirectVisitorsFilterState = {
  search: '',
  status: 'all',
  dateFrom: '',
  dateTo: '',
}

const DV_YMD_RE = /^(19|20|21)\d{2}-\d{2}-\d{2}$/

function normalizeDvDateRange(rawFrom: string, rawTo: string): { dateFrom: string; dateTo: string } {
  let dateFrom = DV_YMD_RE.test(rawFrom) ? rawFrom : ''
  let dateTo = DV_YMD_RE.test(rawTo) ? rawTo : ''
  if (dateFrom && dateTo && dateFrom > dateTo) {
    ;[dateFrom, dateTo] = [dateTo, dateFrom]
  }
  return { dateFrom, dateTo }
}

function areDvFiltersEqual(a: DirectVisitorsFilterState, b: DirectVisitorsFilterState): boolean {
  return (
    a.search === b.search &&
    a.status === b.status &&
    a.dateFrom === b.dateFrom &&
    a.dateTo === b.dateTo
  )
}

type DirectVisitorsTabProps = {
  autoOpenAdd?: boolean
  onAutoOpenAddHandled?: () => void
  initialSearch?: string
  onInitialSearchHandled?: () => void
}

export default function DirectVisitorsTab({
  autoOpenAdd = false,
  onAutoOpenAddHandled,
  initialSearch = '',
  onInitialSearchHandled,
}: DirectVisitorsTabProps = {}) {
  const t = useTranslations('admin')
  const locale = useLocale()
  const todayYmd = getTodayTbilisiYmd()

  const [visitors, setVisitors] = useState<DirectVisitorDto[]>([])
  const [summary, setSummary] = useState({
    totalCount: 0,
    totalPeople: 0,
    totalRevenue: 0,
    activeCount: 0,
    todayPeople: 0,
  })
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: PAGE_SIZE,
    totalPages: 1,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [statsRefreshKey, setStatsRefreshKey] = useState(0)

  // Filters
  const [draftFilters, setDraftFilters] = useState<DirectVisitorsFilterState>(() => ({
    ...DEFAULT_DV_FILTERS,
    search: initialSearch.trim(),
  }))
  const [appliedFilters, setAppliedFilters] = useState<DirectVisitorsFilterState>(() => ({
    ...DEFAULT_DV_FILTERS,
    search: initialSearch.trim(),
  }))
  const initialMountSearchRef = useRef(initialSearch.trim())
  const [applyVersion, setApplyVersion] = useState(0)
  const [page, setPage] = useState(1)
  const requestIdRef = useRef(0)

  // Modal & Form
  const [showModal, setShowModal] = useState(false)
  const [editingVisitor, setEditingVisitor] = useState<DirectVisitorDto | null>(null)
  const [form, setForm] = useState<VisitorFormState>(createInitialForm)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [photosModalVisitor, setPhotosModalVisitor] = useState<DirectVisitorDto | null>(null)
  const [agreementModalVisitor, setAgreementModalVisitor] = useState<DirectVisitorDto | null>(null)

  // Staged photos while creating a new Direct Visitor
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([])
  const [stagedPhotoNote, setStagedPhotoNote] = useState('')
  const [stagedPhotoProgress, setStagedPhotoProgress] = useState<{ done: number; total: number } | null>(null)
  const stagedCameraInputRef = useRef<HTMLInputElement>(null)
  const stagedFileInputRef = useRef<HTMLInputElement>(null)
  const stagedPhotosRef = useRef<StagedPhoto[]>([])

  useEffect(() => {
    stagedPhotosRef.current = stagedPhotos
  }, [stagedPhotos])

  useEffect(() => {
    return () => {
      for (const item of stagedPhotosRef.current) {
        URL.revokeObjectURL(item.previewUrl)
      }
    }
  }, [])

  const clearStagedPhotos = useCallback(() => {
    setStagedPhotos((prev) => {
      for (const item of prev) {
        URL.revokeObjectURL(item.previewUrl)
      }
      return []
    })
    setStagedPhotoNote('')
    setStagedPhotoProgress(null)
    if (stagedCameraInputRef.current) stagedCameraInputRef.current.value = ''
    if (stagedFileInputRef.current) stagedFileInputRef.current.value = ''
  }, [])

  const handleStagedFilesSelected = (rawList: FileList | null) => {
    if (!rawList || rawList.length === 0) return
    const selected = Array.from(rawList).filter((f) => f.type.startsWith('image/'))
    if (selected.length === 0) return
    const nextItems: StagedPhoto[] = selected.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }))
    setStagedPhotos((prev) => [...prev, ...nextItems])
    if (stagedCameraInputRef.current) stagedCameraInputRef.current.value = ''
    if (stagedFileInputRef.current) stagedFileInputRef.current.value = ''
  }

  const removeStagedPhoto = (photoId: string) => {
    setStagedPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((p) => p.id !== photoId)
    })
  }

  const updateVisitorPhotoCounts = useCallback(
    (visitorId: string, counts: BookingPhotoCounts) => {
      setVisitors((prev) => {
        const target = prev.find((v) => v.id === visitorId)
        if (!target || arePhotoCountsEqual(target.photoCounts, counts)) {
          return prev
        }
        return prev.map((v) => (v.id === visitorId ? { ...v, photoCounts: counts } : v))
      })
      setEditingVisitor((prev) =>
        prev && prev.id === visitorId && !arePhotoCountsEqual(prev.photoCounts, counts)
          ? { ...prev, photoCounts: counts }
          : prev,
      )
      setPhotosModalVisitor((prev) =>
        prev && prev.id === visitorId && !arePhotoCountsEqual(prev.photoCounts, counts)
          ? { ...prev, photoCounts: counts }
          : prev,
      )
    },
    [],
  )

  const updateVisitorAgreement = useCallback(
    (visitorId: string, summary: AgreementSummary) => {
      setVisitors((prev) => {
        const target = prev.find((v) => v.id === visitorId)
        if (!target || areAgreementSummariesEqual(target.agreement, summary)) {
          return prev
        }
        return prev.map((v) => (v.id === visitorId ? { ...v, agreement: summary } : v))
      })
      setEditingVisitor((prev) =>
        prev && prev.id === visitorId && !areAgreementSummariesEqual(prev.agreement, summary)
          ? { ...prev, agreement: summary }
          : prev,
      )
      setAgreementModalVisitor((prev) =>
        prev && prev.id === visitorId && !areAgreementSummariesEqual(prev.agreement, summary)
          ? { ...prev, agreement: summary }
          : prev,
      )
    },
    [],
  )

  const formatCurrency = useCallback(
    (amount: number) => formatGelCurrency(amount),
    [],
  )

  const formatDate = useCallback(
    (ymd: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '—'
      const [y, m, d] = ymd.split('-').map(Number)
      return new Intl.DateTimeFormat(locale || undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(y, m - 1, d)))
    },
    [locale],
  )

  const applyFilterValues = useCallback((next: DirectVisitorsFilterState) => {
    const { dateFrom, dateTo } = normalizeDvDateRange(next.dateFrom, next.dateTo)
    const normalized: DirectVisitorsFilterState = {
      search: next.search.trim(),
      status: next.status,
      dateFrom,
      dateTo,
    }
    setDraftFilters(normalized)
    setAppliedFilters(normalized)
    setPage(1)
    setApplyVersion((v) => v + 1)
  }, [])

  const handleApplyFilters = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault()
      applyFilterValues(draftFilters)
    },
    [applyFilterValues, draftFilters],
  )

  const handleSearchChange = useCallback(
    (nextValue: string) => {
      setDraftFilters((prev) => ({ ...prev, search: nextValue }))
      if (nextValue.trim() === '' && appliedFilters.search !== '') {
        setAppliedFilters((prev) => ({ ...prev, search: '' }))
        setPage(1)
        setApplyVersion((v) => v + 1)
      }
    },
    [appliedFilters.search],
  )

  const buildFilterQuery = useCallback(
    (includePagination: boolean) => {
      const params = new URLSearchParams()
      if (appliedFilters.status !== 'all') params.set('status', appliedFilters.status)
      if (appliedFilters.search) params.set('search', appliedFilters.search)
      if (appliedFilters.dateFrom) params.set('dateFrom', appliedFilters.dateFrom)
      if (appliedFilters.dateTo) params.set('dateTo', appliedFilters.dateTo)
      if (includePagination) {
        params.set('page', String(page))
        params.set('limit', String(PAGE_SIZE))
      }
      return params.toString()
    },
    [appliedFilters, page],
  )

  const fetchVisitors = useCallback(async () => {
    const requestId = ++requestIdRef.current
    setLoading(true)
    setError(null)
    try {
      const qs = buildFilterQuery(true)
      const res = await fetch(`/api/admin/direct-visitors?${qs}`, { cache: 'no-store' })
      if (!res.ok) {
        throw new Error('Failed to load direct visitors')
      }
      const data: VisitorsResponse = await res.json()
      if (requestId !== requestIdRef.current) return
      setVisitors(data.visitors)
      setSummary(data.summary)
      setPagination(data.pagination)
    } catch (err) {
      if (requestId !== requestIdRef.current) return
      console.error(err)
      setError(t('directVisitors.errors.loadFailed'))
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }, [buildFilterQuery, t])

  useEffect(() => {
    fetchVisitors()
  }, [fetchVisitors, applyVersion])

  const parsedDays = useMemo(
    () => Math.max(1, inclusiveDaysYmd(form.visitDate, form.endDate)),
    [form.visitDate, form.endDate],
  )

  const previewAllItems = useMemo(
    () => form.participants.flatMap((p) => parseFormItemsForPreview(p.items)),
    [form.participants],
  )
  const previewDailySubtotal = useMemo(
    () => calculateDailySubtotal(previewAllItems),
    [previewAllItems],
  )
  const previewTotalPrice = useMemo(
    () => calculateDirectVisitorTotal(previewAllItems, parsedDays),
    [previewAllItems, parsedDays],
  )

  const minVisitorDate = useMemo(
    () => (editingVisitor && editingVisitor.visitDate < todayYmd ? editingVisitor.visitDate : todayYmd),
    [editingVisitor, todayYmd],
  )

  const openAddModal = useCallback(() => {
    clearStagedPhotos()
    setEditingVisitor(null)
    setForm(createInitialForm())
    setFormError(null)
    setShowModal(true)
  }, [clearStagedPhotos])

  useEffect(() => {
    if (!autoOpenAdd) return
    openAddModal()
    onAutoOpenAddHandled?.()
  }, [autoOpenAdd, onAutoOpenAddHandled, openAddModal])

  useEffect(() => {
    const trimmed = initialSearch.trim()
    if (!trimmed) return
    if (initialMountSearchRef.current === trimmed) {
      initialMountSearchRef.current = ''
      onInitialSearchHandled?.()
      return
    }
    initialMountSearchRef.current = ''
    applyFilterValues({
      ...DEFAULT_DV_FILTERS,
      search: trimmed,
    })
    onInitialSearchHandled?.()
  }, [initialSearch, onInitialSearchHandled, applyFilterValues])

  const openEditModal = (visitor: DirectVisitorDto) => {
    clearStagedPhotos()
    setEditingVisitor(visitor)
    const fallbackItems: EditableItemRow[] =
      visitor.items.length > 0
        ? visitor.items.map((item) => ({
            name: item.name,
            pricePerDay: String(item.pricePerDay),
            quantity: String(item.quantity),
          }))
        : [createEmptyItemRow()]

    const baseParticipants: EditableParticipantRow[] =
      visitor.participants && visitor.participants.length > 0
        ? visitor.participants.map((p, idx) => {
            const pItems =
              Array.isArray(p.items) && p.items.length > 0
                ? p.items.map((item) => ({
                    name: item.name,
                    pricePerDay: String(item.pricePerDay),
                    quantity: String(item.quantity),
                  }))
                : idx === 0
                  ? fallbackItems
                  : []
            return {
              customerName: p.customerName,
              phoneNumber: p.phoneNumber,
              personalId: p.personalId,
              items: pItems,
            }
          })
        : [
            {
              customerName: visitor.customerName,
              phoneNumber: visitor.phoneNumber,
              personalId: visitor.personalId,
              items: fallbackItems,
            },
          ]
    const targetPeople = Math.min(50, Math.max(1, visitor.numberOfPeople, baseParticipants.length))
    setForm({
      participants: resizeParticipants(baseParticipants, targetPeople),
      visitDate: visitor.visitDate,
      endDate: visitor.endDate,
      numberOfPeople: String(targetPeople),
      status: visitor.status,
      notes: visitor.notes ?? '',
    })
    setFormError(null)
    setShowModal(true)
  }

  const closeModal = () => {
    if (submitting) return
    clearStagedPhotos()
    setShowModal(false)
    setEditingVisitor(null)
    setFormError(null)
  }

  const handleVisitorDateFromChange = (newFrom: string) => {
    if (!newFrom) return
    if (newFrom < minVisitorDate) {
      setFormError(t('directVisitors.errors.pastDateNotAllowed'))
      return
    }
    setFormError(null)
    setForm((prev) => {
      const nextEnd = prev.endDate < newFrom ? newFrom : prev.endDate
      return {
        ...prev,
        visitDate: newFrom,
        endDate: nextEnd,
      }
    })
  }

  const handleVisitorDateToChange = (newEnd: string) => {
    if (!newEnd) return
    if (newEnd < minVisitorDate) {
      setFormError(t('directVisitors.errors.pastDateNotAllowed'))
      return
    }
    setFormError(null)
    setForm((prev) => {
      const safeEnd = newEnd < prev.visitDate ? prev.visitDate : newEnd
      return {
        ...prev,
        endDate: safeEnd,
      }
    })
  }

  const handlePeopleChange = (nextValue: string) => {
    setForm((prev) => {
      if (nextValue.trim() === '') {
        return { ...prev, numberOfPeople: '' }
      }
      const parsed = Number(nextValue)
      if (!Number.isInteger(parsed)) {
        return { ...prev, numberOfPeople: nextValue }
      }
      const clamped = Math.max(1, Math.min(50, parsed))
      return {
        ...prev,
        numberOfPeople: String(clamped),
        participants: resizeParticipants(prev.participants, clamped),
      }
    })
  }

  const handleParticipantChange = (
    index: number,
    field: 'customerName' | 'phoneNumber' | 'personalId',
    value: string,
  ) => {
    setForm((prev) => ({
      ...prev,
      participants: prev.participants.map((p, idx) =>
        idx === index ? { ...p, [field]: value } : p,
      ),
    }))
  }

  const handleParticipantItemChange = (
    personIdx: number,
    itemIdx: number,
    field: keyof EditableItemRow,
    value: string,
  ) => {
    setForm((prev) => ({
      ...prev,
      participants: prev.participants.map((p, pIdx) =>
        pIdx === personIdx
          ? {
              ...p,
              items: p.items.map((row, rIdx) => (rIdx === itemIdx ? { ...row, [field]: value } : row)),
            }
          : p,
      ),
    }))
  }

  const handleAddParticipantItem = (personIdx: number) => {
    setForm((prev) => ({
      ...prev,
      participants: prev.participants.map((p, pIdx) =>
        pIdx === personIdx ? { ...p, items: [...p.items, createEmptyItemRow()] } : p,
      ),
    }))
  }

  const handleRemoveParticipantItem = (personIdx: number, itemIdx: number) => {
    setForm((prev) => {
      if (prev.participants.length === 1 && prev.participants[0].items.length <= 1) {
        return prev
      }
      return {
        ...prev,
        participants: prev.participants.map((p, pIdx) =>
          pIdx === personIdx
            ? { ...p, items: p.items.filter((_, rIdx) => rIdx !== itemIdx) }
            : p,
        ),
      }
    })
  }

  const handleCopyItemsFromFirst = (personIdx: number) => {
    setForm((prev) => {
      const sourceItems = prev.participants[0]?.items ?? []
      const cloned =
        sourceItems.length > 0
          ? sourceItems.map((row) => ({ ...row }))
          : [createEmptyItemRow()]
      return {
        ...prev,
        participants: prev.participants.map((p, pIdx) =>
          pIdx === personIdx ? { ...p, items: cloned } : p,
        ),
      }
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)

    if (form.visitDate < minVisitorDate || form.endDate < minVisitorDate) {
      setFormError(t('directVisitors.errors.pastDateNotAllowed'))
      return
    }

    const daysNum = inclusiveDaysYmd(form.visitDate, form.endDate)
    if (daysNum < 1 || daysNum > 365) {
      setFormError(t('directVisitors.errors.invalidDays'))
      return
    }

    const peopleNum = Number(form.numberOfPeople || form.participants.length || '1')
    if (!Number.isInteger(peopleNum) || peopleNum < 1 || peopleNum > 50) {
      setFormError(t('directVisitors.errors.invalidPeople'))
      return
    }

    const resized = resizeParticipants(form.participants, peopleNum)
    const sanitizedParticipants: DirectVisitorParticipant[] = []
    for (const person of resized) {
      const customerName = person.customerName.trim()
      if (!customerName) {
        setFormError(
          resized.length > 1
            ? t('directVisitors.errors.allCustomerNamesRequired')
            : t('directVisitors.errors.customerNameRequired'),
        )
        return
      }

      const personItems: DirectVisitorItem[] = []
      for (const row of person.items) {
        const name = row.name.trim()
        const priceRaw = row.pricePerDay.trim()
        if (!name && priceRaw === '') {
          continue
        }
        const pricePerDay = priceRaw === '' ? NaN : Number(priceRaw)
        const quantity = row.quantity.trim() === '' ? 1 : Number(row.quantity)
        if (
          !name ||
          !Number.isFinite(pricePerDay) ||
          pricePerDay < 0 ||
          !Number.isInteger(quantity) ||
          quantity < 1
        ) {
          setFormError(t('directVisitors.errors.invalidItems'))
          return
        }
        personItems.push({
          name,
          pricePerDay: Math.round(pricePerDay * 100) / 100,
          quantity,
        })
      }

      sanitizedParticipants.push({
        customerName,
        phoneNumber: person.phoneNumber.trim(),
        personalId: person.personalId.trim(),
        items: personItems,
      })
    }

    const sanitizedItems = sanitizedParticipants.flatMap((p) => p.items ?? [])
    if (sanitizedItems.length === 0) {
      setFormError(t('directVisitors.errors.atLeastOneItemRequired'))
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        customerName: sanitizedParticipants[0].customerName,
        phoneNumber: sanitizedParticipants[0].phoneNumber,
        personalId: sanitizedParticipants[0].personalId,
        participants: sanitizedParticipants,
        visitDate: form.visitDate,
        endDate: form.endDate,
        days: daysNum,
        numberOfPeople: sanitizedParticipants.length,
        status: form.status,
        notes: form.notes.trim(),
        items: sanitizedItems,
      }

      const url = editingVisitor
        ? `/api/admin/direct-visitors/${editingVisitor.id}`
        : '/api/admin/direct-visitors'
      const method = editingVisitor ? 'PATCH' : 'POST'

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.message || 'Save failed')
      }

      const savedVisitor: DirectVisitorDto = await res.json()

      if (!editingVisitor && stagedPhotos.length > 0) {
        const uploadPhase = form.status === 'RETURNED' ? 'RETURN' : 'PICKUP'
        const noteToAttach = stagedPhotoNote.trim()
        setStagedPhotoProgress({ done: 0, total: stagedPhotos.length })
        try {
          for (let i = 0; i < stagedPhotos.length; i += PHOTO_UPLOAD_BATCH_SIZE) {
            const chunk = stagedPhotos.slice(i, i + PHOTO_UPLOAD_BATCH_SIZE)
            const compressed = await Promise.all(
              chunk.map((item) => compressImageFile(item.file)),
            )
            const fd = new FormData()
            fd.append('phase', uploadPhase)
            if (noteToAttach) {
              fd.append('note', noteToAttach)
            }
            for (const file of compressed) {
              fd.append('files', file)
            }
            const photoRes = await fetch(`/api/admin/direct-visitors/${savedVisitor.id}/photos`, {
              method: 'POST',
              body: fd,
            })
            if (!photoRes.ok) {
              const photoErr = await photoRes.json().catch(() => ({}))
              throw new Error(photoErr.message || t('bookingPhotos.uploadError'))
            }
            setStagedPhotoProgress({
              done: Math.min(stagedPhotos.length, i + chunk.length),
              total: stagedPhotos.length,
            })
          }
        } catch (photoUploadErr) {
          console.error(photoUploadErr)
          clearStagedPhotos()
          setEditingVisitor(savedVisitor)
          setFormError(
            photoUploadErr instanceof Error
              ? photoUploadErr.message
              : t('bookingPhotos.uploadError'),
          )
          setStatsRefreshKey((prev) => prev + 1)
          await fetchVisitors()
          return
        }
      }

      clearStagedPhotos()
      setShowModal(false)
      setEditingVisitor(null)
      setSuccess(
        editingVisitor
          ? t('directVisitors.messages.updated')
          : t('directVisitors.messages.created'),
      )
      setStatsRefreshKey((prev) => prev + 1)
      await fetchVisitors()
    } catch (err) {
      console.error(err)
      setFormError(err instanceof Error ? err.message : t('directVisitors.errors.saveFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleStatus = async (visitor: DirectVisitorDto) => {
    const nextStatus: DirectVisitorStatusValue =
      visitor.status === 'ACTIVE' ? 'RETURNED' : 'ACTIVE'
    setUpdatingId(visitor.id)
    setError(null)
    try {
      const res = await fetch(`/api/admin/direct-visitors/${visitor.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      })
      if (!res.ok) {
        throw new Error('Failed to update status')
      }
      setSuccess(t('directVisitors.messages.statusUpdated'))
      setStatsRefreshKey((prev) => prev + 1)
      await fetchVisitors()
    } catch (err) {
      console.error(err)
      setError(t('directVisitors.errors.saveFailed'))
    } finally {
      setUpdatingId(null)
    }
  }

  const handleDelete = async (visitor: DirectVisitorDto) => {
    if (!window.confirm(t('directVisitors.confirmDelete', { name: visitor.customerName }))) {
      return
    }
    setUpdatingId(visitor.id)
    setError(null)
    try {
      const res = await fetch(`/api/admin/direct-visitors/${visitor.id}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        throw new Error('Failed to delete')
      }
      setSuccess(t('directVisitors.messages.deleted'))
      setStatsRefreshKey((prev) => prev + 1)
      await fetchVisitors()
    } catch (err) {
      console.error(err)
      setError(t('directVisitors.errors.deleteFailed'))
    } finally {
      setUpdatingId(null)
    }
  }

  const handleExport = () => {
    const qs = buildFilterQuery(false)
    window.location.href = `/api/admin/direct-visitors/export${qs ? `?${qs}` : ''}`
  }

  const handleResetFilters = () => {
    applyFilterValues(DEFAULT_DV_FILTERS)
  }

  const hasPendingFilterChanges = !areDvFiltersEqual(
    { ...draftFilters, search: draftFilters.search.trim() },
    appliedFilters,
  )
  const hasAnyFilters =
    !areDvFiltersEqual(draftFilters, DEFAULT_DV_FILTERS) ||
    !areDvFiltersEqual(appliedFilters, DEFAULT_DV_FILTERS)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl lg:text-3xl font-bold text-gray-900">
            {t('directVisitors.title')}
          </h1>
          <p className="text-sm md:text-base text-gray-600 mt-0.5">
            {t('directVisitors.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 transition-colors"
          >
            {t('directVisitors.exportExcel')}
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] transition-colors shadow-sm"
          >
            + {t('directVisitors.addVisitor')}
          </button>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs underline">
            {t('directVisitors.dismiss')}
          </button>
        </div>
      )}
      {success && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-900 flex items-center justify-between gap-2">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess(null)} className="text-xs underline">
            {t('directVisitors.dismiss')}
          </button>
        </div>
      )}

      {/* Website vs Direct Comparison Stats */}
      <VisitorSourceStatsCard refreshKey={statsRefreshKey} defaultRange="month" />

      {/* Direct Visitors Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="text-xs text-gray-500 mb-1">{t('directVisitors.summary.activeNow')}</div>
          <div className="text-xl md:text-2xl font-bold text-[#08964c]">{summary.activeCount}</div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="text-xs text-gray-500 mb-1">{t('directVisitors.summary.todayPeople')}</div>
          <div className="text-xl md:text-2xl font-bold text-black">{summary.todayPeople}</div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="text-xs text-gray-500 mb-1">{t('directVisitors.summary.filteredPeople')}</div>
          <div className="text-xl md:text-2xl font-bold text-black">{summary.totalPeople}</div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="text-xs text-gray-500 mb-1">{t('directVisitors.summary.filteredRevenue')}</div>
          <div className="text-xl md:text-2xl font-bold text-[#08964c]">
            {formatCurrency(summary.totalRevenue)}
          </div>
        </div>
      </div>

      {/* Filters */}
      <form
        onSubmit={handleApplyFilters}
        className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('directVisitors.filters.searchLabel')}
            </label>
            <div className="relative">
              <svg
                className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={draftFilters.search}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={t('directVisitors.filters.searchPlaceholder')}
                className="w-full min-h-[46px] pl-9 pr-10 py-2 text-sm border border-slate-200 rounded-xl text-black focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
              />
              {draftFilters.search && (
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded-full text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors cursor-pointer"
                  aria-label={t('directVisitors.dismiss')}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('directVisitors.filters.statusLabel')}
            </label>
            <select
              value={draftFilters.status}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  status: e.target.value as 'all' | DirectVisitorStatusValue,
                }))
              }
              className="w-full min-h-[46px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-black focus:outline-none focus:border-[#08964c] focus:ring-2 focus:ring-emerald-100"
            >
              <option value="all">{t('directVisitors.filters.allStatuses')}</option>
              <option value="ACTIVE">{t('directVisitors.status.active')}</option>
              <option value="RETURNED">{t('directVisitors.status.returned')}</option>
            </select>
          </div>

          <div className="lg:col-span-3">
            <span className="block text-xs font-medium text-gray-600 mb-1">
              {t('directVisitors.filters.dateFrom')}
            </span>
            <MobileDateInput
              value={draftFilters.dateFrom}
              onChange={(val) => setDraftFilters((prev) => ({ ...prev, dateFrom: val }))}
              rangeStart={draftFilters.dateFrom}
              rangeEnd={draftFilters.dateTo}
              locale={locale}
              todayYmd={todayYmd}
              placeholder={t('directVisitors.filters.selectDate')}
            />
          </div>

          <div className="lg:col-span-3">
            <span className="block text-xs font-medium text-gray-600 mb-1">
              {t('directVisitors.filters.dateTo')}
            </span>
            <MobileDateInput
              value={draftFilters.dateTo}
              onChange={(val) => setDraftFilters((prev) => ({ ...prev, dateTo: val }))}
              rangeStart={draftFilters.dateFrom}
              rangeEnd={draftFilters.dateTo}
              align="right"
              locale={locale}
              todayYmd={todayYmd}
              placeholder={t('directVisitors.filters.selectDate')}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-gray-100">
          {hasAnyFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-10 inline-flex items-center justify-center px-4 rounded-xl border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 hover:border-gray-400 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors"
            >
              {t('directVisitors.filters.reset')}
            </button>
          )}
          <button
            type="submit"
            className={`h-10 inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#08964c] text-white hover:bg-[#067a3e] text-sm font-semibold whitespace-nowrap cursor-pointer shadow-xs transition-all ${
              hasPendingFilterChanges ? 'ring-2 ring-emerald-300 ring-offset-1' : ''
            }`}
          >
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <span>{t('directVisitors.filters.find')}</span>
          </button>
        </div>
      </form>

      {/* Visitors List */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Mobile Cards */}
        <div className="md:hidden p-3 space-y-3">
          {loading && <div className="py-6 text-center text-sm text-gray-500">{t('directVisitors.loading')}</div>}
          {!loading && visitors.length === 0 && (
            <div className="py-6 text-center text-sm text-gray-500">{t('directVisitors.empty')}</div>
          )}
          {!loading &&
            visitors.map((visitor) => (
              <div key={visitor.id} className="border border-gray-200 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-black">{visitor.customerName}</div>
                    <div className="text-xs text-gray-500">
                      {formatDate(visitor.visitDate)}
                      {visitor.days > 1 ? ` – ${formatDate(visitor.endDate)}` : ''}{' '}
                      <span className="font-medium text-gray-700">
                        ({visitor.days} {t('directVisitors.dayShort')})
                      </span>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      visitor.status === 'ACTIVE'
                        ? 'bg-sky-600 text-white'
                        : 'bg-teal-600 text-white'
                    }`}
                  >
                    {visitor.status === 'ACTIVE'
                      ? t('directVisitors.status.active')
                      : t('directVisitors.status.returned')}
                  </span>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-700">
                  {visitor.phoneNumber && (
                    <a href={`tel:${visitor.phoneNumber}`} className="text-[#08964c] font-medium">
                      {visitor.phoneNumber}
                    </a>
                  )}
                  {visitor.personalId && (
                    <span>
                      {t('directVisitors.table.personalId')}: <strong>{visitor.personalId}</strong>
                    </span>
                  )}
                  <span>
                    {t('directVisitors.table.people')}: <strong>{visitor.numberOfPeople}</strong>
                  </span>
                  <span>
                    {t('directVisitors.table.days')}: <strong>{visitor.days}</strong>
                  </span>
                </div>

                {visitor.participants.length > 1 && (
                  <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-2 space-y-1">
                    {visitor.participants.slice(1).map((person, pIdx) => (
                      <div key={pIdx} className="text-[11px] text-gray-700 flex flex-wrap gap-x-2">
                        <span className="font-semibold text-gray-900">
                          #{pIdx + 2} {person.customerName}
                        </span>
                        {person.phoneNumber && (
                          <a href={`tel:${person.phoneNumber}`} className="text-[#08964c]">
                            {person.phoneNumber}
                          </a>
                        )}
                        {person.personalId && (
                          <span className="text-gray-500">ID: {person.personalId}</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="bg-gray-50 rounded-lg p-2 space-y-1.5">
                  {visitor.participants.length > 1 &&
                  visitor.participants.some((p, idx) => idx > 0 && (p.items?.length ?? 0) > 0) ? (
                    visitor.participants.map((person, pIdx) => {
                      const pItems = person.items ?? []
                      if (pItems.length === 0) return null
                      return (
                        <div key={pIdx} className="space-y-0.5">
                          <div className="text-[11px] font-semibold text-[#08964c]">
                            #{pIdx + 1} {person.customerName}
                          </div>
                          {pItems.map((item, iIdx) => (
                            <div key={iIdx} className="flex items-center justify-between text-xs text-gray-800 pl-2">
                              <span>
                                {item.quantity > 1 ? `${item.quantity}× ` : ''}
                                {item.name}
                              </span>
                              <span className="text-gray-600">
                                {formatCurrency(item.pricePerDay)}/{t('directVisitors.dayShort')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )
                    })
                  ) : (
                    visitor.items.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs text-gray-800">
                        <span>
                          {item.quantity > 1 ? `${item.quantity}× ` : ''}
                          {item.name}
                        </span>
                        <span className="text-gray-600">
                          {formatCurrency(item.pricePerDay)}/{t('directVisitors.dayShort')}
                        </span>
                      </div>
                    ))
                  )}
                  <div className="pt-1 border-t border-gray-200 flex items-center justify-between text-xs font-bold text-[#08964c]">
                    <span>
                      {formatCurrency(visitor.dailySubtotal)} × {visitor.days}
                    </span>
                    <span>{formatCurrency(visitor.totalPrice)}</span>
                  </div>
                </div>

                {visitor.notes && (
                  <div className="text-xs text-gray-600 italic">{visitor.notes}</div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    disabled={updatingId === visitor.id}
                    onClick={() => handleToggleStatus(visitor)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold text-white transition-colors disabled:opacity-50 ${
                      visitor.status === 'ACTIVE'
                        ? 'bg-teal-600 hover:bg-teal-700'
                        : 'bg-sky-600 hover:bg-sky-700'
                    }`}
                  >
                    {visitor.status === 'ACTIVE'
                      ? t('directVisitors.actions.markReturned')
                      : t('directVisitors.actions.reopen')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotosModalVisitor(visitor)}
                    className="px-2.5 py-1 rounded-md text-xs font-medium border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 inline-flex items-center gap-1"
                    title={t('bookingPhotos.buttonLabel')}
                  >
                    <span>📷</span>
                    <span>
                      {visitor.photoCounts.total > 0
                        ? `${visitor.photoCounts.pickup}/${visitor.photoCounts.return}`
                        : '+'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAgreementModalVisitor(visitor)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border inline-flex items-center gap-1 ${
                      visitor.agreement?.status === 'SIGNED'
                        ? 'border-emerald-300 bg-emerald-50 text-[#08964c] hover:bg-emerald-100'
                        : visitor.agreement?.status === 'PENDING'
                          ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
                    }`}
                    title={t('agreement.title')}
                  >
                    <span>📄</span>
                    <span>
                      {visitor.agreement?.status === 'SIGNED'
                        ? '✓'
                        : visitor.agreement?.status === 'PENDING'
                          ? '⏳'
                          : '+'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(visitor)}
                    className="px-2.5 py-1 rounded-md text-xs font-medium border border-gray-300 text-gray-800 hover:bg-gray-50"
                  >
                    {t('directVisitors.actions.edit')}
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === visitor.id}
                    onClick={() => handleDelete(visitor)}
                    className="ml-auto text-xs font-medium text-red-600 hover:text-red-700"
                  >
                    {t('directVisitors.actions.delete')}
                  </button>
                </div>
              </div>
            ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-semibold text-black uppercase tracking-wider">
                  {t('directVisitors.table.date')}
                </th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-black uppercase tracking-wider">
                  {t('directVisitors.table.customer')}
                </th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-black uppercase tracking-wider">
                  {t('directVisitors.table.people')}
                </th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-black uppercase tracking-wider">
                  {t('directVisitors.table.days')}
                </th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-black uppercase tracking-wider">
                  {t('directVisitors.table.items')}
                </th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-black uppercase tracking-wider">
                  {t('directVisitors.table.total')}
                </th>
                <th className="px-3 py-3 text-left text-xs font-semibold text-black uppercase tracking-wider">
                  {t('directVisitors.table.status')}
                </th>
                <th className="px-3 py-3 text-right text-xs font-semibold text-black uppercase tracking-wider">
                  {t('directVisitors.table.actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {loading && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-gray-500">
                    {t('directVisitors.loading')}
                  </td>
                </tr>
              )}
              {!loading && visitors.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-gray-500">
                    {t('directVisitors.empty')}
                  </td>
                </tr>
              )}
              {!loading &&
                visitors.map((visitor) => (
                  <tr key={visitor.id} className="hover:bg-gray-50 align-top">
                    <td className="px-3 py-3 text-xs text-black whitespace-nowrap">
                      <div className="font-medium">{formatDate(visitor.visitDate)}</div>
                      {visitor.days > 1 && (
                        <div className="text-[11px] text-gray-500 mt-0.5">
                          – {formatDate(visitor.endDate)}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-black max-w-[230px]">
                      <div className="font-semibold break-words">{visitor.customerName}</div>
                      {visitor.phoneNumber && (
                        <a
                          href={`tel:${visitor.phoneNumber}`}
                          className="text-[11px] text-[#08964c] hover:underline block mt-0.5"
                        >
                          {visitor.phoneNumber}
                        </a>
                      )}
                      {visitor.personalId && (
                        <div className="text-[11px] text-gray-500 mt-0.5">
                          ID: {visitor.personalId}
                        </div>
                      )}
                      {visitor.participants.length > 1 && (
                        <div className="mt-1.5 pt-1.5 border-t border-gray-200 space-y-1">
                          {visitor.participants.slice(1).map((person, pIdx) => (
                            <div key={pIdx} className="text-[11px] text-gray-700">
                              <span className="font-medium text-gray-900">
                                #{pIdx + 2} {person.customerName}
                              </span>
                              {person.phoneNumber && (
                                <a
                                  href={`tel:${person.phoneNumber}`}
                                  className="text-[#08964c] hover:underline block"
                                >
                                  {person.phoneNumber}
                                </a>
                              )}
                              {person.personalId && (
                                <span className="text-gray-500 block">ID: {person.personalId}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      {visitor.notes && (
                        <div className="text-[11px] text-gray-500 italic mt-0.5 break-words">
                          {visitor.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-black whitespace-nowrap font-medium">
                      {visitor.numberOfPeople}
                    </td>
                    <td className="px-3 py-3 text-xs text-black whitespace-nowrap font-medium">
                      {visitor.days}
                    </td>
                    <td className="px-3 py-3 text-xs text-black min-w-[220px]">
                      {visitor.participants.length > 1 &&
                      visitor.participants.some((p, idx) => idx > 0 && (p.items?.length ?? 0) > 0) ? (
                        <div className="space-y-1.5">
                          {visitor.participants.map((person, pIdx) => {
                            const pItems = person.items ?? []
                            if (pItems.length === 0) return null
                            return (
                              <div key={pIdx} className="space-y-0.5">
                                <div className="text-[11px] font-semibold text-[#08964c]">
                                  #{pIdx + 1} {person.customerName}
                                </div>
                                {pItems.map((item, iIdx) => (
                                  <div key={iIdx} className="flex items-center justify-between gap-3 pl-2">
                                    <span className="font-medium text-gray-900">
                                      {item.quantity > 1 ? `${item.quantity}× ` : ''}
                                      {item.name}
                                    </span>
                                    <span className="text-gray-600 whitespace-nowrap">
                                      {formatCurrency(item.pricePerDay)}/{t('directVisitors.dayShort')}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {visitor.items.map((item, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-3">
                              <span className="font-medium text-gray-900">
                                {item.quantity > 1 ? `${item.quantity}× ` : ''}
                                {item.name}
                              </span>
                              <span className="text-gray-600 whitespace-nowrap">
                                {formatCurrency(item.pricePerDay)}/{t('directVisitors.dayShort')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <div className="font-bold text-[#08964c] text-sm">
                        {formatCurrency(visitor.totalPrice)}
                      </div>
                      <div className="text-[11px] text-gray-500">
                        {formatCurrency(visitor.dailySubtotal)} × {visitor.days}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          visitor.status === 'ACTIVE'
                            ? 'bg-sky-600 text-white'
                            : 'bg-teal-600 text-white'
                        }`}
                      >
                        {visitor.status === 'ACTIVE'
                          ? t('directVisitors.status.active')
                          : t('directVisitors.status.returned')}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={updatingId === visitor.id}
                          onClick={() => handleToggleStatus(visitor)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold text-white transition-colors disabled:opacity-50 ${
                            visitor.status === 'ACTIVE'
                              ? 'bg-teal-600 hover:bg-teal-700'
                              : 'bg-sky-600 hover:bg-sky-700'
                          }`}
                        >
                          {visitor.status === 'ACTIVE'
                            ? t('directVisitors.actions.markReturned')
                            : t('directVisitors.actions.reopen')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhotosModalVisitor(visitor)}
                          className="px-2 py-1 rounded-md text-xs font-medium border border-gray-300 bg-white text-gray-700 hover:bg-gray-100 inline-flex items-center gap-1"
                          title={t('bookingPhotos.buttonLabel')}
                        >
                          <span>📷</span>
                          <span>
                            {visitor.photoCounts.total > 0
                              ? `${visitor.photoCounts.pickup}/${visitor.photoCounts.return}`
                              : '+'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAgreementModalVisitor(visitor)}
                          className={`px-2 py-1 rounded-md text-xs font-medium border inline-flex items-center gap-1 ${
                            visitor.agreement?.status === 'SIGNED'
                              ? 'border-emerald-300 bg-emerald-50 text-[#08964c] hover:bg-emerald-100'
                              : visitor.agreement?.status === 'PENDING'
                                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
                          }`}
                          title={t('agreement.title')}
                        >
                          <span>📄</span>
                          <span>
                            {visitor.agreement?.status === 'SIGNED'
                              ? '✓'
                              : visitor.agreement?.status === 'PENDING'
                                ? '⏳'
                                : '+'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(visitor)}
                          className="px-2.5 py-1 rounded-md text-xs font-medium border border-gray-300 text-gray-700 hover:bg-gray-100"
                        >
                          {t('directVisitors.actions.edit')}
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === visitor.id}
                          onClick={() => handleDelete(visitor)}
                          className="px-2 py-1 rounded-md text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          {t('directVisitors.actions.delete')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between gap-3 text-xs">
            <span className="text-gray-600">
              {t('directVisitors.pagination', {
                page: pagination.page,
                totalPages: pagination.totalPages,
                total: pagination.total,
              })}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40"
              >
                ←
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="px-3 py-1 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40"
              >
                →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[95vh] overflow-y-auto">
            <form onSubmit={handleSubmit} className="p-4 sm:p-6 pb-8 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-200">
                <h2 className="text-lg md:text-xl font-bold text-black">
                  {editingVisitor
                    ? t('directVisitors.form.editTitle')
                    : t('directVisitors.form.addTitle')}
                </h2>
                <button
                  type="button"
                  onClick={closeModal}
                  className="text-gray-500 hover:text-black"
                  aria-label="Close"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {formError && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs sm:text-sm text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <span className="block text-xs font-semibold text-gray-700 mb-1">
                    {t('directVisitors.form.dateFrom')} *
                  </span>
                  <MobileDateInput
                    value={form.visitDate}
                    min={minVisitorDate}
                    onChange={handleVisitorDateFromChange}
                    rangeStart={form.visitDate}
                    rangeEnd={form.endDate}
                    locale={locale}
                    todayYmd={todayYmd}
                    placeholder={t('directVisitors.form.selectDate')}
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-gray-700 mb-1">
                    {t('directVisitors.form.dateTo')} *
                  </span>
                  <MobileDateInput
                    value={form.endDate}
                    min={form.visitDate >= minVisitorDate ? form.visitDate : minVisitorDate}
                    onChange={handleVisitorDateToChange}
                    rangeStart={form.visitDate}
                    rangeEnd={form.endDate}
                    align="right"
                    locale={locale}
                    todayYmd={todayYmd}
                    placeholder={t('directVisitors.form.selectDate')}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    {t('directVisitors.form.people')} *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={form.participants.length <= 1}
                      onClick={() => handlePeopleChange(String(form.participants.length - 1))}
                      className="min-h-[46px] w-11 rounded-xl border border-slate-200 bg-white text-base font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      required
                      value={form.numberOfPeople}
                      onChange={(e) => handlePeopleChange(e.target.value)}
                      onBlur={() => {
                        if (!form.numberOfPeople.trim()) {
                          setForm((prev) => ({
                            ...prev,
                            numberOfPeople: String(prev.participants.length),
                          }))
                        }
                      }}
                      className="w-full min-h-[46px] px-3 py-2 text-sm text-center font-semibold border border-slate-200 rounded-xl text-black focus:outline-none focus:ring-2 focus:ring-[#08964c]"
                    />
                    <button
                      type="button"
                      disabled={form.participants.length >= 50}
                      onClick={() => handlePeopleChange(String(form.participants.length + 1))}
                      className="min-h-[46px] w-11 rounded-xl border border-slate-200 bg-white text-base font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    {t('directVisitors.form.status')}
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, status: e.target.value as DirectVisitorStatusValue }))
                    }
                    className="w-full min-h-[46px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white text-black focus:outline-none focus:ring-2 focus:ring-[#08964c]"
                  >
                    <option value="ACTIVE">{t('directVisitors.status.active')}</option>
                    <option value="RETURNED">{t('directVisitors.status.returned')}</option>
                  </select>
                </div>
              </div>

              {/* Customer Information & Rented Items per Person */}
              <div className="pt-2 border-t border-gray-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-gray-700">
                    {t('directVisitors.form.customersSection')} ({form.participants.length}) *
                  </span>
                </div>

                <div className="space-y-3">
                  {form.participants.map((person, idx) => {
                    const personTotal = calculateDirectVisitorTotal(
                      parseFormItemsForPreview(person.items),
                      parsedDays,
                    )
                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-xl border border-gray-200 bg-gray-50/70 space-y-3"
                      >
                        {form.participants.length > 1 && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#08964c]">
                              {t('directVisitors.form.customerIndex', { index: idx + 1 })}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-[#08964c]">
                              {formatCurrency(personTotal)}
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                              {t('directVisitors.form.customerName')} *
                            </label>
                            <input
                              type="text"
                              required
                              value={person.customerName}
                              onChange={(e) =>
                                handleParticipantChange(idx, 'customerName', e.target.value)
                              }
                              placeholder={t('directVisitors.form.customerNamePlaceholder')}
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white text-black focus:outline-none focus:ring-2 focus:ring-[#08964c]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                              {t('directVisitors.form.phoneNumber')}
                            </label>
                            <input
                              type="text"
                              value={person.phoneNumber}
                              onChange={(e) =>
                                handleParticipantChange(idx, 'phoneNumber', e.target.value)
                              }
                              placeholder={t('directVisitors.form.phonePlaceholder')}
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white text-black focus:outline-none focus:ring-2 focus:ring-[#08964c]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                              {t('directVisitors.form.personalId')}
                            </label>
                            <input
                              type="text"
                              value={person.personalId}
                              onChange={(e) =>
                                handleParticipantChange(idx, 'personalId', e.target.value)
                              }
                              placeholder={t('directVisitors.form.personalIdPlaceholder')}
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white text-black focus:outline-none focus:ring-2 focus:ring-[#08964c]"
                            />
                          </div>
                        </div>

                        {/* Per-Person Rented Items */}
                        <div className="pt-2 border-t border-gray-200/80 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wide text-gray-700">
                              {t('directVisitors.form.personItems')}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {idx > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleCopyItemsFromFirst(idx)}
                                  className="px-2 py-1 rounded-md text-[11px] font-medium border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                                >
                                  {t('directVisitors.form.copyItemsFromFirst')}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleAddParticipantItem(idx)}
                                className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-[#08964c] border border-emerald-200 hover:bg-emerald-100"
                              >
                                + {t('directVisitors.form.addItem')}
                              </button>
                            </div>
                          </div>

                          {person.items.length === 0 ? (
                            <div className="text-[11px] text-gray-500 italic py-1">
                              {t('directVisitors.form.noItemsForPerson')}
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {person.items.map((row, rIdx) => {
                                const rowSubtotal = calculateDirectVisitorTotal(
                                  parseFormItemsForPreview([row]),
                                  parsedDays,
                                )
                                const rowRequired =
                                  form.participants.length === 1 ||
                                  row.name.trim() !== '' ||
                                  row.pricePerDay.trim() !== ''
                                return (
                                  <div
                                    key={rIdx}
                                    className="p-2 rounded-lg border border-gray-200 bg-white grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                                  >
                                    <div className="sm:col-span-5">
                                      <label className="block text-[11px] font-medium text-gray-600 mb-1">
                                        {t('directVisitors.form.itemName')}
                                        {rowRequired ? ' *' : ''}
                                      </label>
                                      <input
                                        type="text"
                                        required={rowRequired}
                                        value={row.name}
                                        onChange={(e) =>
                                          handleParticipantItemChange(idx, rIdx, 'name', e.target.value)
                                        }
                                        placeholder={t('directVisitors.form.itemNamePlaceholder')}
                                        className="w-full px-2.5 py-1.5 text-sm border border-gray-300 rounded-md bg-white text-black focus:outline-none focus:ring-1 focus:ring-[#08964c]"
                                      />
                                    </div>

                                    <div className="sm:col-span-3">
                                      <label className="block text-[11px] font-medium text-gray-600 mb-1">
                                        {t('directVisitors.form.pricePerDay')}
                                        {rowRequired ? ' *' : ''}
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        required={rowRequired}
                                        value={row.pricePerDay}
                                        onChange={(e) =>
                                          handleParticipantItemChange(
                                            idx,
                                            rIdx,
                                            'pricePerDay',
                                            e.target.value,
                                          )
                                        }
                                        placeholder="50"
                                        className="w-full px-2.5 py-1.5 text-sm border border-gray-300 rounded-md bg-white text-black focus:outline-none focus:ring-1 focus:ring-[#08964c]"
                                      />
                                    </div>

                                    <div className="sm:col-span-2">
                                      <label className="block text-[11px] font-medium text-gray-600 mb-1">
                                        {t('directVisitors.form.quantity')}
                                      </label>
                                      <input
                                        type="number"
                                        min={1}
                                        max={1000}
                                        required={rowRequired}
                                        value={row.quantity}
                                        onChange={(e) =>
                                          handleParticipantItemChange(
                                            idx,
                                            rIdx,
                                            'quantity',
                                            e.target.value,
                                          )
                                        }
                                        className="w-full px-2.5 py-1.5 text-sm border border-gray-300 rounded-md bg-white text-black focus:outline-none focus:ring-1 focus:ring-[#08964c]"
                                      />
                                    </div>

                                    <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-1.5 pb-1">
                                      <span className="text-xs font-bold text-[#08964c] whitespace-nowrap">
                                        {formatCurrency(rowSubtotal)}
                                      </span>
                                      {(form.participants.length > 1 || person.items.length > 1) && (
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveParticipantItem(idx, rIdx)}
                                          className="px-1.5 py-0.5 rounded text-xs text-red-600 hover:bg-red-50"
                                          title={t('directVisitors.form.removeItem')}
                                        >
                                          ✕
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {t('directVisitors.form.notes')}
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder={t('directVisitors.form.notesPlaceholder')}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg text-black focus:outline-none focus:ring-2 focus:ring-[#08964c]"
                />
              </div>

              {/* Live Formula Box */}
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="text-xs text-emerald-950">
                  <div className="font-semibold">{t('directVisitors.form.formulaTitle')}</div>
                  <div className="mt-0.5 text-emerald-800">
                    {formatCurrency(previewDailySubtotal)} / {t('directVisitors.dayShort')} ×{' '}
                    {parsedDays} {t('directVisitors.daysUnit')}
                  </div>
                </div>
                <div className="text-xl font-bold text-[#08964c]">
                  {formatCurrency(previewTotalPrice)}
                </div>
              </div>

              {!editingVisitor && (
                <div className="pt-3 border-t border-gray-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-gray-700">
                      📷 {t('bookingPhotos.title')} ({t('bookingPhotos.pickupTab')})
                    </span>
                    {stagedPhotos.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#08964c] text-white">
                        {stagedPhotos.length}
                      </span>
                    )}
                  </div>

                  <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2.5">
                    <div className="text-xs text-gray-600">{t('bookingPhotos.pickupHint')}</div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={stagedPhotoNote}
                        disabled={submitting}
                        onChange={(e) => setStagedPhotoNote(e.target.value)}
                        placeholder={t('bookingPhotos.notePlaceholder')}
                        className="flex-1 px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-lg bg-white text-black focus:outline-none focus:ring-2 focus:ring-[#08964c]"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={stagedCameraInputRef}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => handleStagedFilesSelected(e.target.files)}
                        />
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => stagedCameraInputRef.current?.click()}
                          className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-gray-300 bg-white text-gray-900 hover:bg-gray-100 disabled:opacity-50 transition-colors"
                        >
                          📷 {t('bookingPhotos.takePhoto')}
                        </button>

                        <input
                          ref={stagedFileInputRef}
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(e) => handleStagedFilesSelected(e.target.files)}
                        />
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => stagedFileInputRef.current?.click()}
                          className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] disabled:opacity-50 transition-colors"
                        >
                          {stagedPhotoProgress
                            ? t('bookingPhotos.uploadingProgress', {
                                done: stagedPhotoProgress.done,
                                total: stagedPhotoProgress.total,
                              })
                            : t('bookingPhotos.uploadPhotos')}
                        </button>
                      </div>
                    </div>

                    {stagedPhotos.length > 0 && (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                        {stagedPhotos.map((photo) => (
                          <div
                            key={photo.id}
                            className="relative aspect-[4/3] rounded-lg border border-gray-200 bg-white overflow-hidden"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={photo.previewUrl}
                              alt={photo.file.name}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => removeStagedPhoto(photo.id)}
                              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-red-600 text-white text-xs font-bold flex items-center justify-center shadow hover:bg-red-700 disabled:opacity-50"
                              title={t('directVisitors.form.removeItem')}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-200">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50"
                >
                  {t('directVisitors.form.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg text-sm font-semibold bg-[#08964c] text-white hover:bg-[#067a3e] disabled:opacity-50"
                >
                  {submitting
                    ? t('directVisitors.form.saving')
                    : editingVisitor
                      ? t('directVisitors.form.update')
                      : t('directVisitors.form.save')}
                </button>
              </div>
            </form>

            {editingVisitor && (
              <div className="px-4 sm:px-6 pb-6 space-y-5">
                <BookingPhotosManager
                  bookingId={editingVisitor.id}
                  apiBaseUrl={`/api/admin/direct-visitors/${editingVisitor.id}/photos`}
                  bookingNumber={editingVisitor.customerName}
                  defaultPhase={editingVisitor.status === 'RETURNED' ? 'RETURN' : 'PICKUP'}
                  onCountsChange={(counts) =>
                    updateVisitorPhotoCounts(editingVisitor.id, counts)
                  }
                />
                <BookingAgreementManager
                  entityId={editingVisitor.id}
                  apiBaseUrl={`/api/admin/direct-visitors/${editingVisitor.id}/agreement`}
                  customerName={editingVisitor.customerName}
                  phoneNumber={editingVisitor.phoneNumber}
                  defaultLocale={locale}
                  onAgreementChange={(summary) =>
                    updateVisitorAgreement(editingVisitor.id, summary)
                  }
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dedicated Direct Visitor Photos Modal */}
      {photosModalVisitor && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200">
              <div>
                <h2 className="text-lg font-bold text-black">
                  📷 {t('bookingPhotos.title')} — {photosModalVisitor.customerName}
                </h2>
                <div className="text-xs text-gray-500 mt-0.5">
                  {formatDate(photosModalVisitor.visitDate)}
                  {photosModalVisitor.days > 1 ? ` – ${formatDate(photosModalVisitor.endDate)}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPhotosModalVisitor(null)}
                className="text-gray-500 hover:text-black"
                aria-label={t('bookingPhotos.close')}
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <BookingPhotosManager
              bookingId={photosModalVisitor.id}
              apiBaseUrl={`/api/admin/direct-visitors/${photosModalVisitor.id}/photos`}
              bookingNumber={photosModalVisitor.customerName}
              defaultPhase={photosModalVisitor.status === 'RETURNED' ? 'RETURN' : 'PICKUP'}
              onCountsChange={(counts) =>
                updateVisitorPhotoCounts(photosModalVisitor.id, counts)
              }
            />
          </div>
        </div>
      )}

      {/* Dedicated Direct Visitor Agreement Modal */}
      {agreementModalVisitor && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200">
              <div>
                <h2 className="text-lg font-bold text-black">
                  📄 {t('agreement.title')} — {agreementModalVisitor.customerName}
                </h2>
                <div className="text-xs text-gray-500 mt-0.5">
                  {formatDate(agreementModalVisitor.visitDate)}
                  {agreementModalVisitor.days > 1
                    ? ` – ${formatDate(agreementModalVisitor.endDate)}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAgreementModalVisitor(null)}
                className="text-gray-500 hover:text-black"
                aria-label={t('bookingPhotos.close')}
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <BookingAgreementManager
              entityId={agreementModalVisitor.id}
              apiBaseUrl={`/api/admin/direct-visitors/${agreementModalVisitor.id}/agreement`}
              customerName={agreementModalVisitor.customerName}
              phoneNumber={agreementModalVisitor.phoneNumber}
              defaultLocale={locale}
              onAgreementChange={(summary) =>
                updateVisitorAgreement(agreementModalVisitor.id, summary)
              }
            />
          </div>
        </div>
      )}
    </div>
  )
}
