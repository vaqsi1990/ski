'use client'

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'

export type SignaturePadHandle = {
  clear: () => void
  toPngDataUrl: () => string | null
  isEmpty: () => boolean
}

type Props = {
  placeholder: string
  clearLabel: string
  signedHint?: string
  disabled?: boolean
  onChange?: (hasSignature: boolean) => void
}

type Point = { x: number; y: number }

const MIN_VALID_DISTANCE = 8
const MIN_VALID_MOVES = 2

const SignaturePad = forwardRef<SignaturePadHandle, Props>(function SignaturePad(
  { placeholder, clearLabel, signedHint, disabled = false, onChange },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const isDrawingRef = useRef(false)
  const lastPointRef = useRef<Point | null>(null)
  const midPointRef = useRef<Point | null>(null)
  const moveCountRef = useRef(0)
  const strokeDistanceRef = useRef(0)
  const hasInkRef = useRef(false)
  const hasSignatureRef = useRef(false)
  const logicalSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 })
  const disabledRef = useRef(disabled)
  const [hasInk, setHasInk] = useState(false)
  const [hasSignature, setHasSignature] = useState(false)

  useEffect(() => {
    disabledRef.current = disabled
  }, [disabled])

  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  const configureContext = useCallback((canvas: HTMLCanvasElement, dpr: number) => {
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#111827'
    ctx.fillStyle = '#111827'
    ctx.lineWidth = 2.6
    return ctx
  }, [])

  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    if (rect.width < 10 || rect.height < 10) return

    const cssWidth = Math.round(rect.width)
    const cssHeight = Math.round(rect.height)
    const dpr = Math.min(window.devicePixelRatio || 1, 3)

    const targetWidth = Math.round(cssWidth * dpr)
    const targetHeight = Math.round(cssHeight * dpr)

    if (canvas.width === targetWidth && canvas.height === targetHeight) {
      logicalSizeRef.current = { width: cssWidth, height: cssHeight }
      return
    }

    // Preserve existing ink if canvas resizes (e.g., mobile keyboard or address bar)
    let snapshot: HTMLCanvasElement | null = null
    if (hasInkRef.current && canvas.width > 0 && canvas.height > 0) {
      snapshot = document.createElement('canvas')
      snapshot.width = canvas.width
      snapshot.height = canvas.height
      const sctx = snapshot.getContext('2d')
      if (sctx) sctx.drawImage(canvas, 0, 0)
    }

    canvas.width = targetWidth
    canvas.height = targetHeight
    logicalSizeRef.current = { width: cssWidth, height: cssHeight }

    const ctx = configureContext(canvas, dpr)
    if (ctx && snapshot) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(snapshot, 0, 0, targetWidth, targetHeight)
      ctx.restore()
    }
  }, [configureContext])

  useEffect(() => {
    syncCanvasSize()
    const canvas = canvasRef.current
    const container = containerRef.current
    const observeTarget = canvas || container
    if (!observeTarget) return

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => syncCanvasSize())
      observer.observe(observeTarget)
      return () => observer.disconnect()
    }

    window.addEventListener('resize', syncCanvasSize)
    return () => window.removeEventListener('resize', syncCanvasSize)
  }, [syncCanvasSize])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const preventTouchScroll = (e: TouchEvent) => {
      if (!disabledRef.current) {
        e.preventDefault()
      }
    }

    canvas.addEventListener('touchstart', preventTouchScroll, { passive: false })
    canvas.addEventListener('touchmove', preventTouchScroll, { passive: false })
    return () => {
      canvas.removeEventListener('touchstart', preventTouchScroll)
      canvas.removeEventListener('touchmove', preventTouchScroll)
    }
  }, [])

  const clear = useCallback(() => {
    const canvas = canvasRef.current
    if (canvas) {
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.restore()
      }
    }
    isDrawingRef.current = false
    lastPointRef.current = null
    midPointRef.current = null
    moveCountRef.current = 0
    strokeDistanceRef.current = 0
    hasInkRef.current = false
    hasSignatureRef.current = false
    setHasInk(false)
    setHasSignature(false)
    onChangeRef.current?.(false)
  }, [])

  const isEmpty = useCallback(() => !hasSignatureRef.current, [])

  const toPngDataUrl = useCallback((): string | null => {
    const canvas = canvasRef.current
    if (!canvas || isEmpty()) return null

    const maxExportWidth = 700
    const scale = canvas.width > maxExportWidth ? maxExportWidth / canvas.width : 1
    const exportWidth = Math.max(1, Math.round(canvas.width * scale))
    const exportHeight = Math.max(1, Math.round(canvas.height * scale))

    const out = document.createElement('canvas')
    out.width = exportWidth
    out.height = exportHeight
    const ctx = out.getContext('2d')
    if (!ctx) return null

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, exportWidth, exportHeight)
    ctx.drawImage(canvas, 0, 0, exportWidth, exportHeight)

    return out.toDataURL('image/png')
  }, [isEmpty])

  useImperativeHandle(ref, () => ({ clear, toPngDataUrl, isEmpty }), [clear, toPngDataUrl, isEmpty])

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect()
    const logicalW = logicalSizeRef.current.width || rect.width
    const logicalH = logicalSizeRef.current.height || rect.height
    return {
      x: rect.width > 0 ? ((e.clientX - rect.left) * logicalW) / rect.width : e.clientX - rect.left,
      y: rect.height > 0 ? ((e.clientY - rect.top) * logicalH) / rect.height : e.clientY - rect.top,
    }
  }

  const markInk = () => {
    if (!hasInkRef.current) {
      hasInkRef.current = true
      setHasInk(true)
    }
  }

  const markDrawn = () => {
    if (
      !hasSignatureRef.current &&
      (strokeDistanceRef.current >= MIN_VALID_DISTANCE || moveCountRef.current >= MIN_VALID_MOVES)
    ) {
      hasSignatureRef.current = true
      setHasSignature(true)
      onChangeRef.current?.(true)
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.preventDefault()

    const canvas = canvasRef.current
    if (!canvas) return
    if (canvas.width === 0 || canvas.height === 0) {
      syncCanvasSize()
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const ctx = configureContext(canvas, dpr)
    if (!ctx) return

    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      // Ignore on browsers where pointer capture is unavailable
    }

    const pt = getLocalPoint(e)
    isDrawingRef.current = true
    lastPointRef.current = pt
    midPointRef.current = pt

    ctx.beginPath()
    ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2)
    ctx.fill()
    markInk()
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || disabled) return
    e.preventDefault()

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const pt = getLocalPoint(e)
    const last = lastPointRef.current
    const prevMid = midPointRef.current
    if (!last || !prevMid) {
      lastPointRef.current = pt
      midPointRef.current = pt
      return
    }

    const nextMid: Point = {
      x: (last.x + pt.x) / 2,
      y: (last.y + pt.y) / 2,
    }

    ctx.beginPath()
    ctx.moveTo(prevMid.x, prevMid.y)
    ctx.quadraticCurveTo(last.x, last.y, nextMid.x, nextMid.y)
    ctx.stroke()

    strokeDistanceRef.current += Math.hypot(pt.x - last.x, pt.y - last.y)
    lastPointRef.current = pt
    midPointRef.current = nextMid
    moveCountRef.current += 1
    markInk()
    markDrawn()
  }

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return
    const canvas = canvasRef.current
    if (canvas) {
      const ctx = canvas.getContext('2d')
      const last = lastPointRef.current
      const prevMid = midPointRef.current
      if (ctx && last && prevMid) {
        ctx.beginPath()
        ctx.moveTo(prevMid.x, prevMid.y)
        ctx.lineTo(last.x, last.y)
        ctx.stroke()
      }
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId)
        }
      } catch {
        // Ignore
      }
    }
    isDrawingRef.current = false
    lastPointRef.current = null
    midPointRef.current = null
  }

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        style={{ touchAction: 'none', overscrollBehavior: 'contain' }}
        className={`relative w-full h-52 sm:h-56 rounded-xl border-2 border-dashed select-none overflow-hidden transition-colors ${
          disabled
            ? 'border-gray-200 bg-gray-100'
            : hasSignature
              ? 'border-[#08964c] bg-white'
              : 'border-gray-300 bg-white'
        }`}
      >
        {!hasInk && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-gray-400">
            {placeholder}
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-5 bottom-8 border-b border-gray-200" />
        <canvas
          ref={canvasRef}
          style={{ touchAction: 'none', overscrollBehavior: 'contain' }}
          className="block w-full h-full cursor-crosshair select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-gray-500">
          {hasSignature && signedHint ? signedHint : ''}
        </span>
        <button
          type="button"
          disabled={disabled || !hasInk}
          onClick={clear}
          className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {clearLabel}
        </button>
      </div>
    </div>
  )
})

export default SignaturePad
