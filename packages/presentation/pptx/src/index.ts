import PptxGenJS from 'pptxgenjs'
import JSZip from 'jszip'
import { designForLayout, type DesignSnapshot, type FrameShape } from '@deckagent/design'
import { decodeSlideDocument, FormatError } from '@deckagent/presentation-document'
import type {
  BuiltArtifact,
  FormatAdapter,
  FormatContext,
  FormatEditCapabilities,
  FormatReadPreviewInput,
  SlideNode,
  SlidePreviewPayload,
} from '@deckagent/presentation-document'

import {
  PX_PER_INCH,
  pxToInches,
  pxToPoints,
  resolveFontFace,
  solvePptxSlide,
  SUPPORTED_PPTX_LAYOUTS,
  type SolvedPptxElement,
  type SolvedPptxImageElement,
  type SolvedPptxSlide,
  type SolvedPptxTextElement,
  type SupportedPptxLayout,
} from './layout-solver.ts'
import { escapeXml, renderSolvedSlideToSvgDataUrl } from './svg-preview.ts'
import { placeLogo, type PptxLogo } from './logo.ts'

const STAGE_WIDTH = 1280
const STAGE_HEIGHT = 720

const FRAME_SHAPES: Readonly<Record<FrameShape['kind'], PptxGenJS.SHAPE_NAME>> = {
  rect: 'rect',
  roundRect: 'roundRect',
  ellipse: 'ellipse',
}

export { placeLogo, type PptxLogo }

/** Reads the bytes of a logo or font asset of a design system. */
export type BrandAssetReader = (id: string) => { readonly mediaType: string; readonly bytes: Uint8Array } | undefined

export {
  PX_PER_INCH,
  pxToInches,
  pxToPoints,
  resolveFontFace,
  solvePptxSlide,
  SUPPORTED_PPTX_LAYOUTS,
  type SolvedPptxElement,
  type SolvedPptxImageElement,
  type SolvedPptxSlide,
  type SolvedPptxTextElement,
  type SupportedPptxLayout,
}

export { escapeXml, renderSolvedSlideToSvgDataUrl }

/** A native capability proof. Font substitution must be an explicit caller decision. */
export class PptxFormatAdapter implements FormatAdapter {
  readonly id = 'pptx'

  constructor(
    private readonly fonts: Readonly<Record<string, string>>,
    private readonly readAsset?: BrandAssetReader,
  ) {}

  /** The logo of the design snapshot when it has a placement and PPTX can show its type (FR-099.g). */
  private logo(design: DesignSnapshot): PptxLogo | undefined {
    const asset = design.brandAssets.find(item => item.kind === 'logo')
    if (!asset?.placement) return undefined
    const found = this.readAsset?.(asset.id)
    if (!found) throw new FormatError('ARTIFACT_ASSET_INVALID')
    return placeLogo(asset.placement, found.mediaType, found.bytes)
  }

  capabilities(_design: DesignSnapshot): FormatEditCapabilities {
    return {
      text: true,
      notes: true,
      layoutSwitch: true,
      nodeStyleOverrides: false,
      freeformGeometry: false,
    }
  }

  context(input: FormatContext) {
    return {
      starter: input.document ? JSON.stringify(input.document) : '',
      rules: [
        'Native PPTX consumes the portable document. Unsupported layouts and missing font mappings fail explicitly.',
      ],
    }
  }

  patch(_previousSource: string, input: FormatContext): string {
    return JSON.stringify(decodeSlideDocument(input.document))
  }

  async build(_source: string, input: FormatContext): Promise<BuiltArtifact> {
    const d = decodeSlideDocument(input.document)
    const design = designForLayout(input.design, input.layoutId)
    const solved = solvePptxSlide(d, design, input.assets, this.fonts)
    const logo = this.logo(design)

    const images = d.nodes.filter(n => n.kind === 'image')
    const words = d.nodes.filter(n => n.kind !== 'image')
    const nodeLines = (n: SlideNode): string[] =>
      n.kind === 'bullets'
        ? [...n.items]
        : n.kind === 'columns'
          ? n.columns.flatMap(c => [...c.bullets])
          : n.kind === 'metrics'
            ? n.items.map(m => `${m.value} — ${m.label}`)
            : n.kind === 'image'
              ? []
              : [n.text]
    const allLines = words.flatMap(nodeLines)
    const text = allLines.join('\n')

    if (
      input.editMode !== 'user-edit' &&
      (solved.warnings.length > 0 || text.length > (images.length > 1 ? 350 : 1600) || allLines.length > 12)
    ) {
      throw new FormatError('FORMAT_CAPACITY_EXCEEDED')
    }

    const pptx = new PptxGenJS()
    pptx.layout = 'LAYOUT_WIDE'
    const slide = pptx.addSlide()
    slide.background = { color: solved.backgroundColor.replace(/^#/, '') }

    for (const shape of design.frame ?? [])
      slide.addShape(FRAME_SHAPES[shape.kind], {
        x: pxToInches(shape.x * STAGE_WIDTH),
        y: pxToInches(shape.y * STAGE_HEIGHT),
        w: pxToInches(shape.width * STAGE_WIDTH),
        h: pxToInches(shape.height * STAGE_HEIGHT),
        // pptxgenjs writes <a:noFill/> for a shape without a fill.
        ...(shape.fill === null
          ? {}
          : {
              fill: {
                color: shape.fill.replace(/^#/, ''),
                ...(shape.opacity === undefined ? {} : { transparency: Math.round((1 - shape.opacity) * 100) }),
              },
            }),
        line: shape.stroke
          ? { color: shape.stroke.color.replace(/^#/, ''), width: shape.stroke.width * 0.75 }
          : { type: 'none' },
      })

    for (const element of solved.elements) {
      if (element.kind === 'text') {
        slide.addText(element.lines.join('\n'), {
          x: pxToInches(element.bounds.x),
          y: pxToInches(element.bounds.y),
          w: pxToInches(element.bounds.width),
          h: pxToInches(element.bounds.height),
          fontFace: element.fontFace,
          fontSize: pxToPoints(element.fontSizePx),
          color: element.color.replace(/^#/, ''),
          bold: element.fontWeight === 'bold',
          align: element.textAlign,
          ...(element.backgroundColor ? { fill: { color: element.backgroundColor.replace(/^#/, '') } } : {}),
          margin: 0,
          breakLine: false,
        })
      } else {
        slide.addImage({
          data: `image/png;base64,${element.base64Png}`,
          x: pxToInches(element.bounds.x),
          y: pxToInches(element.bounds.y),
          w: pxToInches(element.bounds.width),
          h: pxToInches(element.bounds.height),
        })
      }
    }

    if (logo)
      slide.addImage({
        data: `${logo.mediaType};base64,${logo.base64}`,
        x: pxToInches(logo.bounds.x),
        y: pxToInches(logo.bounds.y),
        w: pxToInches(logo.bounds.width),
        h: pxToInches(logo.bounds.height),
      })

    if (d.notes) slide.addNotes(d.notes)
    const bytes = await pptx.write({ outputType: 'uint8array', compression: true })
    if (!(bytes instanceof Uint8Array)) throw new FormatError('FORMAT_BUILD_FAILED')

    return {
      bytes,
      descriptor: {
        format: 'pptx',
        mediaType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        extension: 'pptx',
        policyVersion: 'pptx-layout-v1',
        documentVersion: 1,
        template: { id: 'native-basic-proof', version: 1 },
      },
      previewPayload: renderSolvedSlideToSvgDataUrl(solved, logo, design.frame),
      regions: solved.regions,
      layoutWarnings: solved.warnings,
    }
  }

  read(bytes: Uint8Array): Uint8Array {
    return bytes
  }

  readPreview(input: FormatReadPreviewInput): SlidePreviewPayload {
    const d = decodeSlideDocument(input.document)
    const design = designForLayout(input.design, d.layoutIntent)
    const solved = solvePptxSlide(d, design, input.assets, this.fonts)
    return renderSolvedSlideToSvgDataUrl(solved, this.logo(design), design.frame)
  }
}

/** Inspect the proof's native objects, independent of a rendered screenshot. */
export async function inspectPptx(
  bytes: Uint8Array,
): Promise<{ slideXml: readonly string[]; notesXml: readonly string[]; imageCount: number }> {
  const zip = await JSZip.loadAsync(bytes)
  const entries = Object.values(zip.files)
  return {
    slideXml: await Promise.all(
      entries.filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f.name)).map(f => f.async('string')),
    ),
    notesXml: await Promise.all(
      entries.filter(f => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(f.name)).map(f => f.async('string')),
    ),
    imageCount: entries.filter(f => /^ppt\/media\/[^/]+\.(png|jpe?g)$/.test(f.name)).length,
  }
}
