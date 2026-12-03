import { readFile } from 'node:fs/promises'
import { resolveDesign } from '../../packages/presentation/design/lib/index.js'

const image = (id, assetId, caption) => ({ id, kind: 'image', assetId, caption })
const bullets = items => ({ id: 'points', kind: 'bullets', items })

export async function layoutFixtures({ imagePaths = [] } = {}) {
  const bytes = await Promise.all(
    [0, 1].map(i =>
      readFile(
        imagePaths[i] ?? new URL(`../../tests/fixtures/attachments/sample.${i ? 'jpg' : 'png'}`, import.meta.url),
      ),
    ),
  )
  const assets = bytes.map((data, i) => ({ assetId: `asset-${i}`, byteSize: data.length, bytes: data }))
  const cases = [
    [
      'cover',
      'The environment and everyday life',
      [{ id: 'subtitle', kind: 'subtitle', text: 'Understand your surroundings and start with everyday actions' }],
    ],
    [
      'section',
      'Why protect the environment?',
      [
        { id: 'lead', kind: 'lead', text: 'Protecting the environment protects life.' },
        {
          id: 'body',
          kind: 'text',
          text: 'Air, water, soil and ecosystems shape everyday life. Each person can help protect the environment through practical actions.',
        },
      ],
    ],
    [
      'title-body',
      'What is the environment?',
      [
        bullets([
          'The natural and human-made elements around us.',
          'The living space of people and other organisms.',
          'The conditions for living, learning and development.',
        ]),
      ],
    ],
    [
      'two-column',
      'Two views of the environment',
      [
        {
          id: 'columns',
          kind: 'columns',
          columns: [
            {
              bullets: [
                'The natural environment includes soil, water, air and living organisms.',
                'These elements connect to each other.',
              ],
            },
            {
              bullets: [
                'Our surroundings also include homes, schools and roads.',
                'People can protect or change the environment.',
              ],
            },
          ],
        },
      ],
    ],
    [
      'key-figures',
      'Three action groups — presentation example',
      [
        {
          id: 'metrics',
          kind: 'metrics',
          items: [
            { value: '01', label: 'Reduce waste' },
            { value: '02', label: 'Save resources' },
            { value: '03', label: 'Care for trees' },
          ],
        },
        {
          id: 'note',
          kind: 'source-note',
          text: 'The numbers identify action groups. They are not statistics.',
        },
      ],
    ],
    [
      'image-text',
      'Forests',
      [
        bullets([
          'Forests retain soil and water and regulate the climate.',
          'Forests provide habitats for many species.',
        ]),
        image('forest', 'asset-0', 'Green forests and life'),
      ],
    ],
    [
      'image-pair',
      'Forests and oceans',
      [
        image('forest', 'asset-0', 'Forests — terrestrial ecosystems'),
        image('ocean', 'asset-1', 'Oceans — marine ecosystems'),
        bullets(['Each ecosystem has its own role in the environment.']),
      ],
    ],
  ]
  return cases.map(([layoutId, title, nodes]) => ({
    name: layoutId,
    design: resolveDesign({ template: { id: 'html-basic', version: 3 } }),
    layoutId,
    document: { schemaVersion: 1, slideId: layoutId, title, layoutIntent: layoutId, nodes, provenance: [] },
    assets: assets.filter(a => nodes.some(n => n.kind === 'image' && n.assetId === a.assetId)),
  }))
}
