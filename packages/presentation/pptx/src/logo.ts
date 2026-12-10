import type { LogoPlacement } from '@deckagent/design'
import { FormatError } from '@deckagent/presentation-document'

/** The logo of a PPTX slide: its image and its box in px of the 1280 x 720 stage (BR-017.V8, FR-099.g). */
export interface PptxLogo {
  readonly mediaType: 'image/png' | 'image/jpeg'
  readonly base64: string
  readonly bounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
}

const LOGO_HEIGHT = { small: 24, medium: 32, large: 40 } as const
const TOP_BAND = 48
const BOTTOM_BAND = 64
const MARGIN_X = 64
const STAGE_WIDTH = 1280
const CONTENT_BOTTOM = 656

const u16 = (bytes: Uint8Array, at: number) => ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0)

/** The width and the height of a PNG or JPEG image, from its header. */
function imageSize(mediaType: 'image/png' | 'image/jpeg', bytes: Uint8Array): { width: number; height: number } {
  let size: { width: number; height: number } | undefined
  if (mediaType === 'image/png' && bytes.length >= 24) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    size = { width: view.getUint32(16), height: view.getUint32(20) }
  } else if (mediaType === 'image/jpeg') {
    let at = 2
    while (at + 4 <= bytes.length && bytes[at] === 0xff) {
      const marker = bytes[at + 1] ?? 0
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        if (at + 9 > bytes.length) break
        size = { width: u16(bytes, at + 7), height: u16(bytes, at + 5) }
        break
      }
      at += 2 + u16(bytes, at + 2)
    }
  }
  if (!size || size.width === 0 || size.height === 0) throw new FormatError('ARTIFACT_ASSET_INVALID')
  return size
}

/** The box of the logo in the margin of the slide. PPTX shows PNG and JPEG logos only, so an SVG logo gives `undefined`. */
export function placeLogo(placement: LogoPlacement, mediaType: string, bytes: Uint8Array): PptxLogo | undefined {
  if (mediaType !== 'image/png' && mediaType !== 'image/jpeg') return undefined
  const image = imageSize(mediaType, bytes)
  const top = placement.corner.startsWith('top')
  const height = Math.min(LOGO_HEIGHT[placement.size], (top ? TOP_BAND : BOTTOM_BAND) - 8)
  const width = Math.min(height * 4, (height * image.width) / image.height)
  return {
    mediaType,
    base64: Buffer.from(bytes).toString('base64'),
    bounds: {
      x: placement.corner.endsWith('left') ? MARGIN_X : STAGE_WIDTH - MARGIN_X - width,
      y: top ? (TOP_BAND - height) / 2 : CONTENT_BOTTOM + (BOTTOM_BAND - height) / 2,
      width,
      height,
    },
  }
}
