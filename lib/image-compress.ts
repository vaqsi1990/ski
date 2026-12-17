function normalizeJpegFileName(originalName: string): string {
  const base = originalName.replace(/\.[^/.]+$/, '').trim() || 'photo'
  return `${base}.jpg`
}

async function decodeImage(
  file: File,
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file)
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close(),
    }
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Failed to decode image'))
      el.src = objectUrl
    })
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    }
  } catch (err) {
    URL.revokeObjectURL(objectUrl)
    throw err
  }
}

export async function compressImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.82,
): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 350 * 1024) {
    return file
  }

  try {
    const decoded = await decodeImage(file)
    try {
      const { width, height } = decoded
      if (!width || !height) return file

      const largest = Math.max(width, height)
      const scale = largest > maxDimension ? maxDimension / largest : 1
      const targetWidth = Math.max(1, Math.round(width * scale))
      const targetHeight = Math.max(1, Math.round(height * scale))

      const canvas = document.createElement('canvas')
      canvas.width = targetWidth
      canvas.height = targetHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return file

      decoded.draw(ctx, targetWidth, targetHeight)

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', quality),
      )

      if (!blob || blob.size >= file.size) {
        return file
      }

      return new File([blob], normalizeJpegFileName(file.name), {
        type: 'image/jpeg',
        lastModified: file.lastModified,
      })
    } finally {
      decoded.cleanup()
    }
  } catch {
    return file
  }
}
