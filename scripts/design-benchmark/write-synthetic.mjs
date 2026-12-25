// Writes the synthetic decks of the PowerPoint oracle measurement (Tasks 136 and 165) to the folder of the first argument.
// Usage: node scripts/design-benchmark/write-synthetic.mjs <folder>
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { officeTheme, syntheticPptx } from '../../apps/host/tests/fixtures/synthetic-pptx.mjs'

const folder = process.argv[2]
if (!folder) throw new Error('Give the output folder as the first argument.')

const direct = {
  text: 'Title 1',
  box: [609600, 457200, 10972800, 914400],
  run: { font: 'Arial', size: 3600, srgb: '3D5A80' },
}

const base = { slides: [{ title: { text: 'Title 1' }, body: { text: 'Body 1' } }] }

const heading = { title: { text: 'Title 1' } }

const upper = [914400, 914400, 1828800, 914400]

const lower = [914400, 2743200, 1828800, 914400]

const one = options => ({ slides: [{ ...heading, ...options }] })

const decks = {
  'p1-theme.pptx': base,
  'p2-master.pptx': { ...base, masterTitleColor: { srgb: 'C8553D' } },
  'p3-layout.pptx': { ...base, layoutTitle: { box: [838200, 2743200, 10515600, 1371600], scheme: 'accent1' } },
  'p4-direct.pptx': { slides: [{ title: direct }] },
  'p5-office.pptx': {
    theme: officeTheme,
    slides: [
      {
        title: { text: 'Title 1', run: { font: 'Calibri Light', size: 4400, srgb: '0B2A4A' } },
        body: { text: 'Body 1' },
      },
    ],
  },
  'p6-order.pptx': {
    slides: [{ title: { ...direct, text: 'Title 1' } }, { title: { ...direct, text: 'Title 2' } }],
    order: [2, 1],
  },
  'p7-picture.pptx': { slides: [{ picture: { box: [0, 0, 12192000, 6858000] } }] },
  'p8-size.pptx': { size: { cx: 9144000, cy: 6858000 }, slides: [{ title: direct }] },
  'p9-fill.pptx': one({
    shapes: [
      { prst: 'rect', box: upper, fill: { srgb: 'F2A541' } },
      { prst: 'rect', box: lower, fill: { scheme: 'accent2' } },
    ],
  }),
  'p10-stroke.pptx': one({
    shapes: [{ prst: 'rect', box: upper, fill: { srgb: 'FFFFFF' }, line: { width: 25400, srgb: '3D5A80' } }],
  }),
  'p11-radius.pptx': one({ shapes: [{ prst: 'roundRect', box: upper, fill: { srgb: 'FFFFFF' }, adj: 25000 }] }),
  'p12-group.pptx': one({
    group: {
      box: [914400, 914400, 1828800, 1828800],
      child: [0, 0, 914400, 914400],
      shape: { prst: 'rect', box: [0, 0, 457200, 457200], fill: { srgb: '98C1D9' } },
    },
  }),
  'p13-table.pptx': one({
    table: {
      box: [914400, 914400, 3657600, 457200],
      cells: [
        { text: 'A', srgb: 'EEF1F5' },
        { text: 'B', srgb: '0B6E4F' },
      ],
    },
  }),
  'p14-background.pptx': {
    slides: [
      { ...heading, background: { srgb: '1F2A44' } },
      { ...heading, background: { ref: 1001, scheme: 'accent1' } },
    ],
  },
  'p15-transform.pptx': one({
    shapes: [
      { prst: 'rect', box: upper, fill: { scheme: 'accent1', lumMod: 75000 } },
      { prst: 'rect', box: lower, fill: { scheme: 'accent1', lumMod: 60000, lumOff: 40000 } },
    ],
  }),
}

for (const [name, options] of Object.entries(decks)) await writeFile(join(folder, name), await syntheticPptx(options))
