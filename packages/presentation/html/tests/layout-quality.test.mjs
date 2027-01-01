/**
 * Tests: each controlled layout keeps its text, its images and the logo legible in their own regions, with normal
 * content and with the largest content that the layout permits.
 * Environment: the built packages in `lib/` and a local Chrome or Edge without network. A fake reader of the logo.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/html/tests/layout-quality.test.mjs
 * Expected values source: docs/UCs/deck.md for the layouts (BR-018.V4) and the cards (BR-018.V5),
 * docs/UCs/design-systems.md for the logo (BR-017.V8), the title alignment (BR-017.V10), the title size (BR-017.V16),
 * the top and bottom margins (BR-017.V17) and the lists (BR-017.V18). The sizes are the theme values of DeckAgent
 * Neutral: display 48 px, heading 36 px, body 24 px, a margin of 32 px.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, listTemplates, resolveDesign } from '@deckagent/design'
import { browserSession } from '../../../../scripts/lib/browser-session.mjs'
import { layoutFixtures } from '../../../../scripts/lib/layout-fixtures.mjs'
import { HtmlFormatAdapter, inspectControlledLayout } from '../lib/index.js'

const logoId = `ba-${'c'.repeat(64)}`
const logoImage = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 1"><path d="M0 0h4v1H0z"/></svg>')
const { theme } = builtInDesignCatalog.designSystems[0]

/** The neutral theme with a logo at a corner in a size, and with a slide layout. */
const design = ({ corner, size, slideLayout }) =>
  resolveDesign(
    { designSystem: { id: 'ds-look', version: 1 }, template: { id: 'html-basic', version: 4 } },
    createDesignCatalog([
      {
        id: 'ds-look',
        version: 1,
        name: 'Look',
        theme,
        rules: [],
        brandAssets: corner
          ? [
              {
                id: logoId,
                kind: 'logo',
                name: 'logo.svg',
                mediaType: 'image/svg+xml',
                role: null,
                placement: { corner, size },
              },
            ]
          : [],
        ...(slideLayout ? { slideLayout } : {}),
      },
    ]),
  )

const adapter = new HtmlFormatAdapter(undefined, asset =>
  asset === logoId ? { mediaType: 'image/svg+xml', bytes: logoImage } : undefined,
)

const fixtures = await layoutFixtures({
  imagePaths: [
    new URL('../../../../apps/host/tests/fixtures/attachments/sample.png', import.meta.url),
    new URL('../../../../apps/host/tests/fixtures/attachments/sample.jpg', import.meta.url),
  ],
})

const fixture = layoutId => structuredClone(fixtures.find(f => f.layoutId === layoutId))
const capacities = listTemplates('html').find(t => t.version === 4).layouts
const phrase = length => 'Protect the environment with practical actions every day. '.repeat(12).slice(0, length)

/** Each fixture with the largest content that its layout permits. */
const boundary = fixtures.map(f => {
  const { capacity } = capacities.find(c => c.id === f.layoutId)
  const list = () => Array.from({ length: capacity.maxBullets }, () => phrase(capacity.bullet))
  const nodes = f.document.nodes.map(n => {
    if (n.kind === 'bullets') return { ...n, items: list() }
    if (n.kind === 'image') return { ...n, caption: phrase(capacity.caption) }
    if (n.kind === 'columns')
      return {
        ...n,
        columns: Array.from({ length: capacity.maxColumns ?? capacity.columns }, () => ({ bullets: list() })),
      }
    if (n.kind === 'metrics')
      return {
        ...n,
        items: Array.from({ length: capacity.maxMetrics }, () => ({
          value: phrase(capacity.value),
          label: phrase(capacity.label),
        })),
      }
    return { ...n, text: phrase(capacity[n.kind === 'source-note' ? 'note' : n.kind]) }
  })
  return { ...f, name: f.name + '-capacity', document: { ...f.document, title: phrase(capacity.title), nodes } }
})

/** Shows a slide and measures its regions. The policy check of the Host must accept it. */
async function measure(browser, context) {
  await browser.page(adapter.build(adapter.context(context).starter, context).preview)
  assert.equal(await browser.evaluate(`(${inspectControlledLayout.toString()})()`), undefined, context.name)
  return browser.evaluate(`(()=>{
    const rect=r=>({x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom});
    const box=e=>rect(e.getBoundingClientRect());
    const line=e=>{const range=document.createRange();range.selectNodeContents(e);return rect(range.getBoundingClientRect())};
    const all=selector=>[...document.querySelectorAll(selector)];
    const title=document.querySelector('h1');const content=document.querySelector('.da3-composition');
    const logo=getComputedStyle(document.body,'::after');
    const list=document.querySelector('li');
    return {title:line(title),content:content?box(content):null,images:[...document.images].map(box),
      columns:all('.da3-column-grid>ul').map(box),frames:all('.da3-metric,.da3-column-grid>ul').map(box),
      words:all('li,p,strong,figcaption').map(line),
      bodyWidth:document.body.scrollWidth,bodyHeight:document.body.scrollHeight,
      bodyFont:getComputedStyle(document.body).fontSize,titleFont:getComputedStyle(title).fontSize,
      wordFonts:all('li,p,strong,figcaption').map(e=>parseFloat(getComputedStyle(e).fontSize)),
      listAlign:list&&getComputedStyle(list).textAlign.replace('start','left'),
      logo:logo.content==='none'?null:{height:parseFloat(logo.height),width:parseFloat(logo.width),top:parseFloat(logo.top),
        bottom:parseFloat(logo.bottom),left:parseFloat(logo.left),right:parseFloat(logo.right)}};
  })()`)
}

/** Each text, image and card is inside the margins, and no text is on the title. */
function assertInside(geometry, name, edges = {}) {
  const { top = 32, bottom = 688, side = 32 } = edges
  assert.equal(geometry.bodyWidth, 1280, name)
  assert.equal(geometry.bodyHeight, 720, name)
  for (const r of [geometry.title, ...geometry.words, ...geometry.images, ...geometry.frames])
    assert.ok(
      r.width > 0 &&
        r.height > 0 &&
        r.x >= side - 1 &&
        r.y >= top - 1 &&
        r.right <= 1281 - side &&
        r.bottom <= bottom + 1 &&
        (r === geometry.title || r.y >= geometry.title.bottom),
      `${name}: ${JSON.stringify(r)}`,
    )
  if (geometry.content) assert.ok(geometry.title.bottom + 20 <= geometry.content.y, name)
}

const heroes = ['cover', 'section', 'closing']

/** The px of the bottom margin that a slide with a logo can use: only the largest content of a layout uses some. */
const spare = context => (boundary.includes(context) ? 12 : 0)

test('the 14 layouts keep real text and images legible in their own regions', { timeout: 60000 }, async t => {
  const browser = await browserSession()
  t.after(() => browser.close())
  assert.equal(fixtures.length, 14)
  const unevenPair = fixture('image-pair')
  unevenPair.name = 'image-pair-uneven-captions'
  unevenPair.document.nodes[0].caption = phrase(100)
  unevenPair.document.nodes[1].caption = 'Sea'
  const portraitData = await browser.evaluate(
    `(()=>{const c=document.createElement('canvas');c.width=600;c.height=1000;const x=c.getContext('2d');x.fillStyle='#256c78';x.fillRect(0,0,c.width,c.height);return c.toDataURL('image/png').split(',')[1]})()`,
  )
  const portrait = fixture('image-text')
  portrait.name = 'image-text-portrait'
  portrait.assets[0].bytes = Buffer.from(portraitData, 'base64')
  portrait.assets[0].byteSize = portrait.assets[0].bytes.length
  for (const context of [...fixtures, ...boundary, unevenPair, portrait]) {
    const geometry = await measure(browser, context)
    assertInside(geometry, context.name)
    assert.equal(geometry.bodyFont, '24px', context.name)
    if (context.layoutId === 'image-text') {
      assert.equal(geometry.images.length, 1)
      assert.ok(geometry.images[0].width >= 650 && geometry.images[0].height >= 320, JSON.stringify(geometry))
      assert.ok(geometry.images[0].x > 450)
    }
    if (context.layoutId === 'image-pair') {
      assert.equal(geometry.images.length, 2)
      const [a, b] = geometry.images
      assert.ok(
        Math.abs(a.y - b.y) < 2 &&
          Math.abs(a.width - b.width) < 2 &&
          Math.abs(a.height - b.height) < 2 &&
          a.right + 20 <= b.x,
      )
      assert.ok(a.height >= 240 && b.height >= 240)
    }
    if (context.layoutId === 'two-column') {
      const [a, b] = geometry.columns
      assert.ok(
        a.right + 32 <= b.x && Math.abs(a.width - b.width) < 2 && Math.abs(a.y - b.y) < 2,
        `Two columns must start at the same height: ${JSON.stringify([a, b])}`,
      )
    }
  }
  await measure(browser, fixture('image-text'))
  await browser.evaluate(`document.querySelector('img').style.width='80px';true`)
  assert.equal((await browser.evaluate(`(${inspectControlledLayout.toString()})()`)).code, 'ARTIFACT_LAYOUT_GEOMETRY')
})

test('the title has the display size on a cover, a section and a closing, and the heading size on content', async t => {
  const browser = await browserSession()
  t.after(() => browser.close())
  for (const context of fixtures) {
    const { titleFont, wordFonts } = await measure(browser, context)
    const isHero = heroes.includes(context.layoutId)
    assert.equal(titleFont, isHero ? '48px' : '36px', context.name)
    // Only figures and a quote are as large as the title of their slide.
    if (!isHero && !['key-figures', 'big-number', 'timeline', 'quote'].includes(context.layoutId))
      assert.ok(Math.max(...wordFonts) <= 24, `${context.name}: ${wordFonts}`)
  }
})

test('a logo has its full height and free space in its margin, and no content of a full slide touches it', async t => {
  const browser = await browserSession()
  t.after(() => browser.close())
  const cases = [
    { corner: 'bottom-right', size: 'small', height: 24, margin: 56 },
    { corner: 'bottom-right', size: 'medium', height: 32, margin: 64 },
    { corner: 'bottom-left', size: 'large', height: 40, margin: 72 },
    { corner: 'top-right', size: 'large', height: 40, margin: 72 },
  ]
  for (const { corner, size, height, margin } of cases) {
    const isTop = corner.startsWith('top')
    for (const context of [...fixtures, ...boundary]) {
      const geometry = await measure(browser, { ...context, design: design({ corner, size }) })
      const name = `${corner} ${size} ${context.name}`
      const bottom = (isTop ? 688 : 720 - margin) + spare(context)
      assertInside(geometry, name, isTop ? { top: margin, bottom } : { bottom })
      assert.equal(geometry.logo.height, height, name)
      // A logo that is up to 8 times as wide as high keeps its full height.
      assert.equal(geometry.logo.width, height * 8, name)
      // The logo has 16 px of free space above and below, and starts at the left or right margin of the slide.
      assert.equal(isTop ? geometry.logo.top : geometry.logo.bottom, 16, name)
      assert.equal(corner.endsWith('left') ? geometry.logo.left : geometry.logo.right, 32, name)
    }
  }
})

test('a wide margin of the design system moves the left and right edges only, also on full slides', async t => {
  const browser = await browserSession()
  t.after(() => browser.close())
  const look = design({ corner: 'bottom-right', size: 'large', slideLayout: { margin: 96 } })
  // A table with 24 cells of 40 characters needs the width of the default margin.
  for (const context of [...fixtures, ...boundary.filter(f => f.layoutId !== 'table')]) {
    const geometry = await measure(browser, { ...context, design: look })
    assertInside(geometry, context.name, { bottom: 648 + spare(context), side: 96 })
    assert.deepEqual([geometry.logo.height, geometry.logo.bottom, geometry.logo.right], [40, 16, 96], context.name)
  }
})

test('centred titles are in the middle, and lists keep their text at the marker', async t => {
  const browser = await browserSession()
  t.after(() => browser.close())
  const centred = design({ slideLayout: { titleAlign: 'center' } })
  for (const context of fixtures) {
    const geometry = await measure(browser, { ...context, design: centred })
    assertInside(geometry, context.name)
    assert.ok(Math.abs((geometry.title.x + geometry.title.right) / 2 - 640) < 2, context.name)
    if (geometry.listAlign) assert.equal(geometry.listAlign, 'left', context.name)
  }
  // The block of a short list is below its centred title.
  const { words } = await measure(browser, { ...fixture('agenda'), design: centred })
  const middle = (Math.min(...words.map(r => r.x)) + Math.max(...words.map(r => r.right))) / 2
  assert.ok(Math.abs(middle - 640) < 30, String(middle))
})

test('the cards of a slide have one height, also when their texts have different lengths', async t => {
  const browser = await browserSession()
  t.after(() => browser.close())
  const cards = fixture('cards')
  const [node] = cards.document.nodes
  const texts = [phrase(10), phrase(70), phrase(40)]
  const nodes = [{ ...node, columns: texts.map(text => ({ bullets: ['Card', text] })) }]
  const context = { ...cards, document: { ...cards.document, nodes }, design: design({}) }
  const { columns } = await measure(browser, context)
  assert.equal(columns.length, 3)
  assert.equal(new Set(columns.map(card => card.height)).size, 1, JSON.stringify(columns))
})

test('the title and the subtitle of a closing slide have one alignment', async t => {
  const browser = await browserSession()
  t.after(() => browser.close())
  const style = align => ({ slideLayout: { cover: { background: '#1D262B', text: '#FFFFFF', align, frame: false } } })
  const middle = r => (r.x + r.right) / 2
  for (const look of [design({}), design(style('center'))]) {
    const { title, words } = await measure(browser, { ...fixture('closing'), design: look })
    assert.ok(Math.abs(middle(title) - 640) < 2 && Math.abs(middle(words[0]) - 640) < 2, JSON.stringify(words))
  }
  const { title, words } = await measure(browser, { ...fixture('closing'), design: design(style('left')) })
  assert.deepEqual([title.x, words[0].x], [32, 32])
})
