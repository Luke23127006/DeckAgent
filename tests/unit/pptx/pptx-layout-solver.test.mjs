import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { resolveDesign } from '@deckagent/design'
import {
  decodeEditableRegions,
  decodeLayoutWarnings,
  decodeSlidePreviewPayload,
} from '@deckagent/presentation-document'
import {
  PX_PER_INCH,
  pxToInches,
  pxToPoints,
  renderSolvedSlideToSvgDataUrl,
  solvePptxSlide,
} from '@deckagent/pptx-format'

const design = resolveDesign()
const fonts = { 'system-ui, sans-serif': 'Arial' }

function makeDoc(layoutIntent, nodes, title = 'Slide <Title> & "Plan"') {
  return {
    schemaVersion: 1,
    slideId: 's1',
    title,
    layoutIntent,
    nodes,
    provenance: [{ text: title, kind: 'wording', origin: 'user' }],
  }
}

test('solves all seven layouts inside 1280x720 with EditableRegion metadata and SVG preview', async () => {
  assert.equal(PX_PER_INCH, 96)
  assert.equal(pxToInches(96), 1)
  assert.equal(pxToPoints(24), 18)

  const png = await readFile(new URL('../../fixtures/host/attachments/sample.png', import.meta.url))
  const assets = [
    { assetId: 'img-1', byteSize: png.length, bytes: new Uint8Array(png) },
    { assetId: 'img-2', byteSize: png.length, bytes: new Uint8Array(png) },
  ]

  const cases = [
    ['cover', [{ id: 'n1', kind: 'subtitle', text: 'Quarterly update' }]],
    ['section', [{ id: 'n1', kind: 'lead', text: 'Section focus' }]],
    ['title-body', [{ id: 'n1', kind: 'bullets', items: ['First point', 'Second point'] }]],
    ['two-column', [{ id: 'n1', kind: 'columns', columns: [{ bullets: ['Left A'] }, { bullets: ['Right B'] }] }]],
    [
      'key-figures',
      [
        {
          id: 'n1',
          kind: 'metrics',
          items: [
            { value: '99%', label: 'Uptime' },
            { value: '2x', label: 'Speed' },
          ],
        },
        { id: 'n2', kind: 'source-note', text: 'Source: internal telemetry' },
      ],
    ],
    [
      'image-text',
      [
        { id: 'n1', kind: 'bullets', items: ['Visual summary'] },
        { id: 'n2', kind: 'image', assetId: 'img-1', caption: 'Architecture diagram' },
      ],
    ],
    [
      'image-pair',
      [
        { id: 'n1', kind: 'image', assetId: 'img-1', caption: 'Left photo' },
        { id: 'n2', kind: 'image', assetId: 'img-2', caption: 'Right photo' },
      ],
    ],
  ]

  for (const [layoutIntent, nodes] of cases) {
    const solved = solvePptxSlide(makeDoc(layoutIntent, nodes), design, assets, fonts)
    assert.equal(solved.width, 1280)
    assert.equal(solved.height, 720)
    const regions = decodeEditableRegions(solved.regions)
    assert.ok(
      regions.some(region => region.nodeId === '__title' && region.subPath === undefined),
      layoutIntent,
    )
    for (const region of regions) {
      assert.ok(region.bounds.x >= 0 && region.bounds.y >= 0, layoutIntent)
      assert.ok(region.bounds.x + region.bounds.width <= 1280, layoutIntent)
      assert.ok(region.bounds.y + region.bounds.height <= 720, layoutIntent)
    }

    if (layoutIntent === 'title-body') {
      assert.ok(regions.some(region => region.nodeId === 'n1' && region.subPath === 'items.0'))
      assert.ok(regions.some(region => region.nodeId === 'n1' && region.subPath === 'items.1'))
    }
    if (layoutIntent === 'image-text') {
      assert.ok(regions.some(region => region.nodeId === 'n2' && region.subPath === 'caption'))
    }

    const preview = decodeSlidePreviewPayload(renderSolvedSlideToSvgDataUrl(solved))
    assert.equal(preview.kind, 'image')
    assert.equal(preview.mediaType, 'image/svg+xml')
    const svg = Buffer.from(preview.dataUrl.slice('data:image/svg+xml;base64,'.length), 'base64').toString('utf8')
    assert.ok(svg.includes('viewBox="0 0 1280 720"'))
    assert.ok(svg.includes('Slide &lt;Title&gt; &amp; &quot;Plan&quot;'))
    assert.equal(svg.includes('<script'), false)
    if (layoutIntent === 'image-text' || layoutIntent === 'image-pair') {
      assert.ok(svg.includes('data:image/png;base64,'))
    }
  }
})

test('emits ARTIFACT_OVERFLOW layout warnings when text exceeds box capacity', () => {
  const longText = 'Overflowing slide sentence '.repeat(80)
  const solved = solvePptxSlide(
    makeDoc('cover', [{ id: 'n1', kind: 'subtitle', text: longText }], 'Short title'),
    design,
    [],
    fonts,
  )
  const warnings = decodeLayoutWarnings(solved.warnings)
  assert.ok(warnings.some(warning => warning.code === 'ARTIFACT_OVERFLOW' && warning.path === 'document.n1'))
})
