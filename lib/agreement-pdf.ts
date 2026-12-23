import { readFile } from 'node:fs/promises'
import path from 'node:path'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, type PDFFont, type PDFPage, rgb } from 'pdf-lib'
import {
  type AgreementLocale,
  getAgreementTerms,
  getAgreementUiCopy,
  normalizeAgreementLocale,
  type RentalAgreementDto,
  stripBidiChars,
  stripTermsHeader,
} from '@/lib/rental-agreement'

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89
const MARGIN = 42
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2
const FOOTER_HEIGHT = 34

const BRAND_GREEN = rgb(8 / 255, 150 / 255, 76 / 255)
const DARK_TEXT = rgb(17 / 255, 24 / 255, 39 / 255)
const MUTED_TEXT = rgb(107 / 255, 114 / 255, 128 / 255)
const BORDER_GRAY = rgb(209 / 255, 213 / 255, 219 / 255)
const LIGHT_BG = rgb(249 / 255, 250 / 255, 251 / 255)
const EMERALD_BG = rgb(236 / 255, 253 / 255, 245 / 255)
const AMBER_BG = rgb(254 / 255, 243 / 255, 199 / 255)
const AMBER_TEXT = rgb(146 / 255, 64 / 255, 14 / 255)
const WHITE = rgb(1, 1, 1)

let cachedRegularFont: Uint8Array | null = null
let cachedBoldFont: Uint8Array | null = null
let cachedLogoPng: Uint8Array | null | undefined = undefined

async function loadFonts(): Promise<{ regular: Uint8Array; bold: Uint8Array }> {
  if (!cachedRegularFont) {
    cachedRegularFont = await readFile(
      path.join(process.cwd(), 'node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf'),
    )
  }
  if (!cachedBoldFont) {
    cachedBoldFont = await readFile(
      path.join(process.cwd(), 'node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'),
    )
  }
  return { regular: cachedRegularFont, bold: cachedBoldFont }
}

async function loadLogoPng(): Promise<Uint8Array | null> {
  if (cachedLogoPng !== undefined) return cachedLogoPng
  try {
    cachedLogoPng = await readFile(path.join(process.cwd(), 'public/logo2.png'))
  } catch {
    cachedLogoPng = null
  }
  return cachedLogoPng
}

function sanitizeForFont(text: string, supportedCodePoints: Set<number>): string {
  const normalized = stripBidiChars(text)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, '  ')
    .replace(/₾/g, 'GEL')
    .replace(/✓/g, '')
    .replace(/⏳/g, '')

  let out = ''
  for (const ch of normalized) {
    if (ch === '\n') {
      out += '\n'
      continue
    }
    const cp = ch.codePointAt(0)
    if (cp === undefined || cp < 32) continue
    if (supportedCodePoints.has(cp)) {
      out += ch
    }
  }
  return out
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const paragraphs = text.split('\n')
  const lines: string[] = []

  for (const rawPara of paragraphs) {
    const para = rawPara.trim()
    if (!para) {
      lines.push('')
      continue
    }

    const words = para.split(/\s+/)
    let currentLine = ''

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        currentLine = candidate
        continue
      }

      if (currentLine) {
        lines.push(currentLine)
        currentLine = ''
      }

      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        currentLine = word
      } else {
        // Hard-break a very long token without spaces
        let chunk = ''
        for (const ch of word) {
          const next = chunk + ch
          if (font.widthOfTextAtSize(next, fontSize) > maxWidth && chunk) {
            lines.push(chunk)
            chunk = ch
          } else {
            chunk = next
          }
        }
        currentLine = chunk
      }
    }

    if (currentLine) {
      lines.push(currentLine)
    }
  }

  return lines
}

function formatYmdDate(ymd: string, locale: AgreementLocale): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '—'
  const [y, m, d] = ymd.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)))
}

function formatSignedTimestamp(iso: string | null, locale: AgreementLocale): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tbilisi',
  }).format(d)
}

function decodePngDataUrl(dataUrl: string | null): Uint8Array | null {
  if (!dataUrl) return null
  const prefix = 'data:image/png;base64,'
  if (!dataUrl.startsWith(prefix)) return null
  try {
    return Uint8Array.from(Buffer.from(dataUrl.slice(prefix.length), 'base64'))
  } catch {
    return null
  }
}

export function buildAgreementPdfFilename(agreement: RentalAgreementDto): string {
  const { snapshot } = agreement
  const rawBase =
    snapshot.source === 'BOOKING' && snapshot.reference
      ? `agreement-${snapshot.reference}`
      : `agreement-direct-${agreement.id.slice(0, 8)}`
  const safeBase = rawBase.replace(/[^A-Za-z0-9_-]/g, '-')
  return `${safeBase}.pdf`
}

export async function generateAgreementPdf(
  agreement: RentalAgreementDto,
  overrideLocale?: AgreementLocale,
): Promise<Uint8Array> {
  const effectiveLocale: AgreementLocale =
    agreement.status === 'SIGNED'
      ? agreement.locale
      : normalizeAgreementLocale(overrideLocale ?? agreement.locale)

  const terms = getAgreementTerms(effectiveLocale)
  const copy = getAgreementUiCopy(effectiveLocale)
  const { snapshot } = agreement

  const pdfDoc = await PDFDocument.create()
  pdfDoc.registerFontkit(fontkit)

  const { regular: regularBytes, bold: boldBytes } = await loadFonts()
  const regularFont = await pdfDoc.embedFont(regularBytes, { subset: true })
  const boldFont = await pdfDoc.embedFont(boldBytes, { subset: true })
  const regularSupported = new Set<number>(regularFont.getCharacterSet())
  const boldSupported = new Set<number>(boldFont.getCharacterSet())

  const sReg = (text: string) => sanitizeForFont(text, regularSupported)
  const sBold = (text: string) => sanitizeForFont(text, boldSupported)

  const pages: PDFPage[] = []
  let page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
  pages.push(page)
  let y = PAGE_HEIGHT - MARGIN

  const addNewPage = () => {
    page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    pages.push(page)
    y = PAGE_HEIGHT - MARGIN
  }

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < MARGIN + FOOTER_HEIGHT) {
      addNewPage()
    }
  }

  // Top Emerald Accent Strip
  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - 8,
    width: PAGE_WIDTH,
    height: 8,
    color: BRAND_GREEN,
  })

  // Header Row: Logo + Brand + Status/Ref Pills
  const logoBytes = await loadLogoPng()
  const logoSize = 36
  let hasLogo = false
  let headerTextX = MARGIN
  if (logoBytes) {
    try {
      const logoImg = await pdfDoc.embedPng(logoBytes)
      page.drawImage(logoImg, {
        x: MARGIN,
        y: y - logoSize,
        width: logoSize,
        height: logoSize,
      })
      headerTextX = MARGIN + logoSize + 10
      hasLogo = true
    } catch {
      headerTextX = MARGIN
    }
  }

  const refLabel = sBold(
    snapshot.source === 'DIRECT_VISITOR' ? copy.walkInBadge : snapshot.reference || 'BOOKING',
  )
  const statusLabel = sBold(agreement.status === 'SIGNED' ? 'SIGNED' : 'PENDING')
  const refWidth = boldFont.widthOfTextAtSize(refLabel, 8.5) + 14
  const statusWidth = boldFont.widthOfTextAtSize(statusLabel, 8.5) + 14

  const statusX = PAGE_WIDTH - MARGIN - statusWidth
  page.drawRectangle({
    x: statusX,
    y: y - 22,
    width: statusWidth,
    height: 18,
    color: agreement.status === 'SIGNED' ? EMERALD_BG : AMBER_BG,
    borderColor: agreement.status === 'SIGNED' ? BRAND_GREEN : AMBER_TEXT,
    borderWidth: 0.6,
  })
  page.drawText(statusLabel, {
    x: statusX + 7,
    y: y - 16,
    size: 8.5,
    font: boldFont,
    color: agreement.status === 'SIGNED' ? BRAND_GREEN : AMBER_TEXT,
  })

  const refX = statusX - refWidth - 6
  page.drawRectangle({
    x: refX,
    y: y - 22,
    width: refWidth,
    height: 18,
    color: LIGHT_BG,
    borderColor: BORDER_GRAY,
    borderWidth: 0.6,
  })
  page.drawText(refLabel, {
    x: refX + 7,
    y: y - 16,
    size: 8.5,
    font: boldFont,
    color: DARK_TEXT,
  })

  page.drawText('SKI RENT FANATIC', {
    x: headerTextX,
    y: y - 14,
    size: 13,
    font: boldFont,
    color: DARK_TEXT,
  })

  const maxShopWidth = Math.max(120, refX - headerTextX - 10)
  const shopLines = wrapText(sReg(terms.shopLine), regularFont, 8.5, maxShopWidth)
  let shopLineY = y - 28
  for (const sLine of shopLines) {
    page.drawText(sLine, {
      x: headerTextX,
      y: shopLineY,
      size: 8.5,
      font: regularFont,
      color: MUTED_TEXT,
    })
    shopLineY -= 10.5
  }

  const textHeight = 28 + Math.max(0, shopLines.length - 1) * 10.5 + 8
  y -= Math.max(hasLogo ? logoSize : 0, textHeight) + 12

  // Divider + Contract Title
  page.drawLine({
    start: { x: MARGIN, y },
    end: { x: PAGE_WIDTH - MARGIN, y },
    thickness: 0.8,
    color: BORDER_GRAY,
  })
  y -= 20

  const titleLines = wrapText(sBold(terms.title), boldFont, 15, CONTENT_WIDTH)
  for (const line of titleLines) {
    ensureSpace(22)
    page.drawText(line, {
      x: MARGIN,
      y,
      size: 15,
      font: boldFont,
      color: DARK_TEXT,
    })
    y -= 20
  }
  y -= 4

  // Section Helper
  const drawSectionHeading = (label: string) => {
    ensureSpace(24)
    page.drawText(sBold(label.toUpperCase()), {
      x: MARGIN,
      y,
      size: 9.5,
      font: boldFont,
      color: BRAND_GREEN,
    })
    y -= 7
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_WIDTH - MARGIN, y },
      thickness: 0.6,
      color: BORDER_GRAY,
    })
    y -= 13
  }

  // Rental Summary Section
  drawSectionHeading(copy.rentalDetailsTitle)

  const colGap = 18
  const colWidth = (CONTENT_WIDTH - colGap) / 2
  const dateRangeText =
    snapshot.endDate && snapshot.endDate !== snapshot.startDate
      ? `${formatYmdDate(snapshot.startDate, effectiveLocale)} - ${formatYmdDate(snapshot.endDate, effectiveLocale)} (${snapshot.days} ${copy.fields.daysUnit})`
      : `${formatYmdDate(snapshot.startDate, effectiveLocale)} (${snapshot.days} ${copy.fields.daysUnit})`

  const drawKeyValPair = (
    leftLabel: string,
    leftValue: string,
    rightLabel: string,
    rightValue: string,
  ) => {
    const lLines = wrapText(sBold(leftValue || '—'), boldFont, 9.5, colWidth)
    const rLines = wrapText(sBold(rightValue || '—'), boldFont, 9.5, colWidth)
    const rowLines = Math.max(lLines.length, rLines.length, 1)
    const needed = 12 + rowLines * 12 + 8
    ensureSpace(needed)

    page.drawText(sReg(leftLabel), {
      x: MARGIN,
      y,
      size: 8,
      font: regularFont,
      color: MUTED_TEXT,
    })
    page.drawText(sReg(rightLabel), {
      x: MARGIN + colWidth + colGap,
      y,
      size: 8,
      font: regularFont,
      color: MUTED_TEXT,
    })
    y -= 11

    for (let i = 0; i < rowLines; i++) {
      if (lLines[i]) {
        page.drawText(lLines[i], {
          x: MARGIN,
          y,
          size: 9.5,
          font: boldFont,
          color: DARK_TEXT,
        })
      }
      if (rLines[i]) {
        page.drawText(rLines[i], {
          x: MARGIN + colWidth + colGap,
          y,
          size: 9.5,
          font: boldFont,
          color: DARK_TEXT,
        })
      }
      y -= 12
    }
    y -= 4
  }

  drawKeyValPair(
    copy.fields.renter,
    snapshot.customerName,
    copy.fields.phone,
    snapshot.phoneNumber,
  )
  drawKeyValPair(
    copy.fields.personalId,
    snapshot.personalId,
    copy.fields.dates,
    dateRangeText,
  )
  drawKeyValPair(
    copy.fields.participants,
    String(snapshot.numberOfPeople),
    copy.fields.totalPrice,
    `${snapshot.totalPrice.toFixed(2)} GEL`,
  )

  if (snapshot.participants.length > 1) {
    const guestText = snapshot.participants
      .map((p, idx) => `${idx + 1}. ${p.name}${p.personalId ? ` (${p.personalId})` : ''}`)
      .join(', ')
    const guestLines = wrapText(sReg(guestText), regularFont, 8.8, CONTENT_WIDTH)
    ensureSpace(14 + guestLines.length * 11.5)
    page.drawText(sReg(`${copy.fields.participants}:`), {
      x: MARGIN,
      y,
      size: 8,
      font: regularFont,
      color: MUTED_TEXT,
    })
    y -= 11
    for (const line of guestLines) {
      page.drawText(line, {
        x: MARGIN,
        y,
        size: 8.8,
        font: regularFont,
        color: DARK_TEXT,
      })
      y -= 11.5
    }
    y -= 4
  }

  // Equipment Items
  ensureSpace(24)
  page.drawText(sReg(copy.fields.equipment), {
    x: MARGIN,
    y,
    size: 8,
    font: regularFont,
    color: MUTED_TEXT,
  })
  y -= 12

  if (snapshot.items.length === 0) {
    page.drawText('—', { x: MARGIN, y, size: 9, font: regularFont, color: MUTED_TEXT })
    y -= 14
  } else {
    for (const item of snapshot.items) {
      const prefix = item.quantity > 1 ? `${item.quantity}x ` : ''
      const lineText = `${prefix}${item.label}${item.details ? ` — ${item.details}` : ''}`
      const itemLines = wrapText(sReg(`• ${lineText}`), regularFont, 9, CONTENT_WIDTH - 8)
      ensureSpace(itemLines.length * 12 + 2)
      for (const line of itemLines) {
        page.drawText(line, {
          x: MARGIN + 4,
          y,
          size: 9,
          font: regularFont,
          color: DARK_TEXT,
        })
        y -= 12
      }
    }
    y -= 6
  }

  // Terms & Conditions Section
  drawSectionHeading(copy.termsTitle)

  if (agreement.status === 'SIGNED' && agreement.termsText) {
    const bodyOnlyTerms = stripTermsHeader(agreement.termsText, terms.title, terms.shopLine)
    const rawLines = bodyOnlyTerms.split('\n')
    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim()
      if (!trimmed) {
        y -= 5
        continue
      }
      const isHeading = /^\d+\.\s/.test(trimmed) || trimmed === terms.title.trim()
      const lineFont = isHeading ? boldFont : regularFont
      const lineSize = isHeading ? 9.2 : 8.6
      const cleanLine = isHeading ? sBold(trimmed) : sReg(trimmed)
      const wrapped = wrapText(cleanLine, lineFont, lineSize, CONTENT_WIDTH)
      ensureSpace(wrapped.length * 11.5 + 2)
      for (const w of wrapped) {
        page.drawText(w, {
          x: MARGIN,
          y,
          size: lineSize,
          font: lineFont,
          color: isHeading ? DARK_TEXT : rgb(55 / 255, 65 / 255, 81 / 255),
        })
        y -= 11.5
      }
      if (isHeading) y -= 1
    }
  } else {
    for (const clause of terms.clauses) {
      const headingLines = wrapText(sBold(clause.heading), boldFont, 9.2, CONTENT_WIDTH)
      const bodyLines = wrapText(sReg(clause.body), regularFont, 8.6, CONTENT_WIDTH)
      ensureSpace(headingLines.length * 12 + bodyLines.length * 11.5 + 6)

      for (const hLine of headingLines) {
        page.drawText(hLine, {
          x: MARGIN,
          y,
          size: 9.2,
          font: boldFont,
          color: DARK_TEXT,
        })
        y -= 12
      }
      for (const bLine of bodyLines) {
        page.drawText(bLine, {
          x: MARGIN,
          y,
          size: 8.6,
          font: regularFont,
          color: rgb(55 / 255, 65 / 255, 81 / 255),
        })
        y -= 11.5
      }
      y -= 5
    }
  }

  y -= 6

  // Signature Block (kept together)
  ensureSpace(220)
  drawSectionHeading(copy.signatureTitle)

  drawKeyValPair(
    copy.fields.signerName,
    agreement.signerName || snapshot.customerName,
    copy.fields.signerPersonalId,
    agreement.signerPersonalId || snapshot.personalId || '—',
  )

  const signedTimeValue =
    agreement.status === 'SIGNED'
      ? formatSignedTimestamp(agreement.signedAt, effectiveLocale)
      : '—'
  const ipValue = agreement.signerIp || '—'
  drawKeyValPair(copy.fields.signedAt, signedTimeValue, 'IP', ipValue)

  const sigBoxHeight = 86
  ensureSpace(sigBoxHeight + 10)
  page.drawRectangle({
    x: MARGIN,
    y: y - sigBoxHeight,
    width: CONTENT_WIDTH,
    height: sigBoxHeight,
    color: WHITE,
    borderColor: BORDER_GRAY,
    borderWidth: 0.8,
  })

  const pngBytes = decodePngDataUrl(agreement.signatureDataUrl)
  if (pngBytes) {
    try {
      const sigImage = await pdfDoc.embedPng(pngBytes)
      const dims = sigImage.scaleToFit(CONTENT_WIDTH - 24, sigBoxHeight - 14)
      page.drawImage(sigImage, {
        x: MARGIN + (CONTENT_WIDTH - dims.width) / 2,
        y: y - sigBoxHeight + (sigBoxHeight - dims.height) / 2,
        width: dims.width,
        height: dims.height,
      })
    } catch {
      // Ignore malformed image if any
    }
  } else {
    const unsignedNote = sReg(copy.signaturePlaceholder)
    const noteWidth = regularFont.widthOfTextAtSize(unsignedNote, 9)
    page.drawText(unsignedNote, {
      x: MARGIN + Math.max(12, (CONTENT_WIDTH - noteWidth) / 2),
      y: y - sigBoxHeight / 2 - 3,
      size: 9,
      font: regularFont,
      color: MUTED_TEXT,
    })
  }

  // Page Footers
  const totalPages = pages.length
  const footerRef = sReg(
    snapshot.source === 'DIRECT_VISITOR' ? copy.walkInBadge : snapshot.reference || agreement.id.slice(0, 8),
  )
  pages.forEach((p, idx) => {
    const footerY = MARGIN - 12
    p.drawLine({
      start: { x: MARGIN, y: footerY + 11 },
      end: { x: PAGE_WIDTH - MARGIN, y: footerY + 11 },
      thickness: 0.5,
      color: BORDER_GRAY,
    })
    p.drawText(sReg(`Ski Rent Fanatic · ${footerRef}`), {
      x: MARGIN,
      y: footerY,
      size: 8,
      font: regularFont,
      color: MUTED_TEXT,
    })
    const pageLabel = `${idx + 1} / ${totalPages}`
    const pageLabelWidth = regularFont.widthOfTextAtSize(pageLabel, 8)
    p.drawText(pageLabel, {
      x: PAGE_WIDTH - MARGIN - pageLabelWidth,
      y: footerY,
      size: 8,
      font: regularFont,
      color: MUTED_TEXT,
    })
  })

  return pdfDoc.save()
}
