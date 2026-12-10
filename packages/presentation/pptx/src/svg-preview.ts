import { frameSvg, type FrameShape } from '@deckagent/design'
import type { SlidePreviewPayload } from '@deckagent/presentation-document'
import type { SolvedPptxSlide, SolvedPptxTextElement } from './layout-solver.ts'
import type { PptxLogo } from './logo.ts'

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function renderTextElement(el: SolvedPptxTextElement): string {
  const parts: string[] = []
  if (el.backgroundColor || el.borderColor) {
    const fill = el.backgroundColor ? escapeXml(el.backgroundColor) : 'none'
    const stroke = el.borderColor ? escapeXml(el.borderColor) : 'none'
    parts.push(
      `<rect x="${el.bounds.x}" y="${el.bounds.y}" width="${el.bounds.width}" height="${el.bounds.height}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="1"/>`,
    )
  }

  const textAnchor = el.textAlign === 'center' ? 'middle' : el.textAlign === 'right' ? 'end' : 'start'
  const anchorX =
    el.textAlign === 'center'
      ? Math.round(el.bounds.x + el.bounds.width / 2)
      : el.textAlign === 'right'
        ? el.bounds.x + el.bounds.width
        : el.bounds.x

  const startY = el.bounds.y + el.fontSizePx
  const tspans = el.wrappedLines
    .map((line, index) => {
      const y = startY + index * el.lineHeightPx
      return `<tspan x="${anchorX}" y="${y}">${escapeXml(line)}</tspan>`
    })
    .join('')

  parts.push(
    `<text x="${anchorX}" y="${startY}" text-anchor="${textAnchor}" font-family="${escapeXml(el.fontFace)}" font-size="${el.fontSizePx}" font-weight="${escapeXml(el.fontWeight)}" fill="${escapeXml(el.color)}">${tspans}</text>`,
  )
  return parts.join('')
}

export function renderSolvedSlideToSvgDataUrl(
  slide: SolvedPptxSlide,
  logo?: PptxLogo,
  frame?: readonly FrameShape[],
): SlidePreviewPayload {
  const body = slide.elements
    .map(el => {
      if (el.kind === 'image') {
        const href = `data:image/png;base64,${el.base64Png}`
        return `<image x="${el.bounds.x}" y="${el.bounds.y}" width="${el.bounds.width}" height="${el.bounds.height}" preserveAspectRatio="xMidYMid meet" href="${escapeXml(href)}"/>`
      }
      return renderTextElement(el)
    })
    .join('')

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${slide.width} ${slide.height}" width="${slide.width}" height="${slide.height}">`,
    `<rect x="0" y="0" width="${slide.width}" height="${slide.height}" fill="${escapeXml(slide.backgroundColor)}"/>`,
    frame
      ? `<image x="0" y="0" width="1280" height="720" href="data:image/svg+xml;base64,${Buffer.from(frameSvg(frame)).toString('base64')}"/>`
      : '',
    body,
    logo
      ? `<image x="${logo.bounds.x}" y="${logo.bounds.y}" width="${logo.bounds.width}" height="${logo.bounds.height}" preserveAspectRatio="xMidYMid meet" href="${escapeXml(`data:${logo.mediaType};base64,${logo.base64}`)}"/>`
      : '',
    '</svg>',
  ].join('')

  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
  return {
    kind: 'image',
    mediaType: 'image/svg+xml',
    dataUrl,
  }
}
