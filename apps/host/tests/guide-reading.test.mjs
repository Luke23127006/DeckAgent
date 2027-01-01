/**
 * Checks how the Host joins and checks the reply of the model about the brand files: the quotes, the kind of each file,
 * the line above a rule, the banned colors and the color of each role.
 * Environment: the built modules in lib/ without a database, a model or a file.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/guide-reading.test.mjs
 * Expected values: docs/UCs/design-systems.md (UC-010.A7, UC-010.A12, FR-096.b, FR-096.k, FR-099.b, FR-163, FR-164,
 * FR-168). Two colors with a CIEDE2000 difference of at most 2.0 are no conflict (plan decision `Conflicts`).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog } from '@deckagent/design'
import { quoteFinder } from '../lib/types/modules/design-systems/file-quotes.js'
import {
  decodeGuideReply,
  fileKind,
  fileKinds,
  joinReplies,
  linesAbove,
  openFacts,
} from '../lib/types/modules/design-systems/guide-reply.js'
import {
  applyGuide,
  checkColours,
  guideConflicts,
  guidelineColours,
  openColours,
  withColourBans,
  withoutBan,
} from '../lib/types/modules/design-systems/guideline-colours.js'

const from = { file: 'brand.docx', location: 'lines 1-9' }
const rule = (text, kind = 'required', place = from) => ({ text, kind, from: place })
const colour = (value, role, quote, use = 'allowed', place = from) => ({ value, role, use, quote, from: place })
const file = (name, label, ...lines) => ({ name, parts: [{ label, text: lines.join('\n') }] })
const brand = (...lines) => file(from.file, from.location, ...lines)
const base = builtInDesignCatalog.designSystems[0]

test('an answer of the model adds items and changes none', () => {
  const first = decodeGuideReply(
    {
      theme: { 'color.accent': '#1D3557' },
      rules: [rule('Use flat fills.')],
      files: [{ file: 'brand.docx', kind: 'guideline' }],
      colors: [colour('#1D3557', 'accent', 'Primary #1D3557')],
    },
    [],
  )
  const answer = decodeGuideReply(
    {
      files: [
        { file: 'brand.docx', kind: 'document' },
        { file: 'plan.docx', kind: 'document' },
      ],
      colors: [
        colour('#1D3557', 'none', 'Primary #1D3557', 'banned'),
        colour('#C1121F', 'none', 'Not #C1121F', 'banned'),
      ],
    },
    [],
  )
  const joined = joinReplies(first, answer)
  assert.deepEqual(joined.rest, { theme: { 'color.accent': '#1D3557' } })
  assert.deepEqual(joined.rules, [rule('Use flat fills.')])
  assert.deepEqual(joined.files, [
    { file: 'brand.docx', kind: 'guideline' },
    { file: 'plan.docx', kind: 'document' },
  ])
  assert.deepEqual(
    joined.colours.map(item => [item.value, item.use]),
    [
      ['#1D3557', 'allowed'],
      ['#C1121F', 'banned'],
    ],
  )

  // A complete reading replaces its lists, but an empty list tells nothing new.
  const same = joinReplies(joined, decodeGuideReply({ theme: {}, rules: [], files: [], colors: [] }, []))
  assert.deepEqual([same.rules, same.files, same.colours], [joined.rules, joined.files, joined.colours])
  assert.deepEqual(same.rest, { theme: {} })
  const next = joinReplies(joined, decodeGuideReply({ theme: {}, rules: [rule('Use one font.')] }, []))
  assert.deepEqual(next.rules, [rule('Use one font.')])
})

test('the kind of a file in a ZIP file can have three names', () => {
  const label = 'lines 1-3 (plan.docx)'
  for (const [name, kind] of [
    ['plan.docx', 'document'],
    ['kit.zip (plan.docx)', 'document'],
    ['kit.zip', 'document'],
    ['other.docx', null],
  ])
    assert.equal(fileKind([{ file: name, kind: 'document' }], 'kit.zip', label), kind, name)
  // The name of the file comes before the name of the ZIP file.
  const kinds = [
    { file: 'kit.zip', kind: 'guideline' },
    { file: 'plan.docx', kind: 'document' },
  ]
  const zip = {
    name: 'kit.zip',
    parts: ['lines 1-3 (brand.md)', 'lines 4-6 (brand.md)', label].map(part => ({ label: part, text: 'A' })),
  }
  assert.deepEqual(fileKinds([zip, file('deck.pptx', 'slide 1', 'A')], kinds), [
    { file: 'brand.md', kind: 'guideline' },
    { file: 'plan.docx', kind: 'document' },
  ])
})

test('a quote is one or more complete lines or sentences at its place', () => {
  const lines = ['Set the spacing to 1.5 lines. Keep two columns.', 'Leave a free', 'zone around the logo.']
  const pdf = { file: 'brand.pdf', location: 'p. 1' }
  const quotes = quoteFinder([
    brand(...lines),
    file('other.docx', from.location, 'Use one font.'),
    file('brand.pdf', 'p. 1', ...lines),
  ])
  for (const [quote, place, isFound] of [
    ['Keep two columns.', from, true],
    ['Set the spacing to 1.5 lines. Keep two columns.', from, true],
    ['5 lines.', from, false],
    ['Set the spacing to 1', from, false],
    ['Use one font.', from, false],
    ['Use one font.', { ...from, file: 'other.docx' }, true],
    // A new line starts a new sentence in each file type but PDF, because a PDF has no paragraphs.
    ['zone around the logo.', from, true],
    ['zone around the logo.', pdf, false],
    ['Leave a free zone around the logo.', pdf, true],
  ])
    assert.equal(quotes.has(quote, place), isFound, `${quote} ${place.file}`)
})

test('the line above a rule is the nearest text that is no rule of the same place', () => {
  const long = 'Heading ' + 'word '.repeat(60).trim()
  const files = [
    brand("Don't", '- - -', 'Stretch the logo.', 'Tilt the logo.', long, 'Use one font.'),
    file('deck.pptx', 'slide 1', 'Agenda', 'Use cards.'),
  ]
  const slide = { file: 'deck.pptx', location: 'slide 1' }
  const above = (rules, ruleSources, notUsed = []) => linesAbove(files, { rules, ruleSources, notUsed })
  assert.deepEqual(above(['Stretch the logo.', 'Tilt the logo.'], [from, from]), ["Don't", "Don't"])
  assert.deepEqual(above(['Use cards.', 'Tilt the logo.'], [slide, null]), [null, null])

  const unused = (reason, place = from) => [{ kind: 'other', text: 'Stretch the logo.', reason, from: place }]
  for (const [notUsed, line] of [
    [unused('Replaced by your rules.'), "Don't"],
    [unused('You removed this rule during review.'), "Don't"],
    [unused('Replaced by your rules.', { ...from, location: 'lines 10-19' }), 'Stretch the logo.'],
    [unused('Slides have no motion.'), 'Stretch the logo.'],
  ])
    assert.deepEqual(above(['Tilt the logo.'], [from], notUsed), [line])

  const [cut] = above(['Use one font.'], [from])
  assert.equal(cut.length <= 161 && cut.endsWith('\u2026') && long.startsWith(cut.slice(0, -1)), true)
})

test('only the text of a guideline has open colors', () => {
  const files = [brand('Primary #1D3557', 'Not #C1121F'), file('plan.docx', from.location, 'Status #00FF00')]
  const reply = decodeGuideReply(
    { files: [{ file: 'plan.docx', kind: 'document' }], colors: [colour('#1D3557', 'accent', 'Primary #1D3557')] },
    [],
  )
  assert.deepEqual(openFacts(reply, files), { files: ['brand.docx'], colours: [{ value: '#C1121F', from }] })

  const slide = { file: 'deck.pptx', location: 'slide 1' }
  const sample = file(slide.file, slide.location, 'Primary #1D3557')
  const onSlide = { files: [], colours: [colour('#1D3557', 'accent', 'Primary #1D3557', 'allowed', slide)] }
  assert.deepEqual(checkColours(onSlide, quoteFinder([sample])), [])
})

const checked = (value, role, quote, isBanned = false, place = from) => ({ value, role, isBanned, quote, from: place })

test('a sentence that bans a color becomes one rule', () => {
  const ban = checked('#C1121F', null, 'Never use #C1121F.', true)
  const added = rule('Never use #C1121F.', 'forbidden')
  for (const [name, rules, colours, expected] of [
    ['a new sentence', [], [ban], [added]],
    ['a known rule', [rule('never use #c1121f', 'forbidden')], [ban], [rule('never use #c1121f', 'forbidden')]],
    [
      'a sentence that also allows a color',
      [],
      [
        checked('#0E7C93', 'color.accent', 'Use #0E7C93, not #D9531E.'),
        checked('#D9531E', null, 'Use #0E7C93, not #D9531E.', true),
      ],
      [],
    ],
  ])
    assert.deepEqual(withColourBans(rules, colours), expected, name)

  const other = checked('#D9531E', null, 'Avoid #D9531E.', true)
  const primary = checked('#0E7C93', 'color.accent', 'Primary #0E7C93')
  const facts = { files: [], colours: [ban, other, primary] }
  assert.deepEqual(withoutBan(facts, 'Never use #C1121F.').colours, [other, primary])
})

test('a guideline color replaces a color of the model, but not a color of the user or of a later turn', () => {
  const files = [brand('Primary #1D3557', 'Never use #C1121F.')]
  const guide = guidelineColours(files, { files: [], colours: [checked('#1D3557', 'color.accent', 'Primary #1D3557')] })
  const reading = source => ({
    theme: { ...base.theme, 'color.accent': '#D9531E' },
    sources: { ...Object.fromEntries(Object.keys(base.theme).map(role => [role, 'kept'])), 'color.accent': source },
    fileSources: {},
    rules: [],
    ruleSources: [],
    notUsed: [],
    conflicts: [],
  })
  const request = { words: '', roles: new Set() }
  const accent = (source, fill) => applyGuide(base, reading(source), guide, [], request, fill).theme['color.accent']
  assert.equal(accent('file', 'all'), '#1D3557')
  assert.equal(accent('words', 'all'), '#D9531E')
  assert.equal(accent('file', 'none'), '#D9531E')
})

test('two guidelines conflict only for a visible difference that the user did not decide', () => {
  const second = { file: 'kit.md', location: 'lines 1-1' }
  const conflicts = (value, active = []) => {
    const quote = 'Primary ' + value
    const files = [brand('Primary #1D3557'), file(second.file, second.location, quote)]
    const colours = [
      checked('#1D3557', 'color.accent', 'Primary #1D3557'),
      checked(value, 'color.accent', quote, false, second),
    ]
    return guideConflicts(files, guidelineColours(files, { files: [], colours }), active)
  }
  const values = ['#1D3557 (brand.docx, lines 1-9)', '#C1121F (kit.md, lines 1-1)']
  assert.deepEqual(conflicts('#C1121F'), [{ subject: 'color.accent', values }])
  assert.deepEqual(conflicts('#1D3558'), [])
  assert.deepEqual(
    conflicts('#C1121F', [{ subject: 'color.accent', scope: 'all', operator: 'set', value: '#1D3557' }]),
    [],
  )
})

test('the unused list has each color of a guideline that the draft does not show', () => {
  const files = [
    brand('Primary #1D3557', 'Never use #C1121F.', 'Old #D9531E'),
    file('plan.docx', from.location, '#00FF00'),
  ]
  const facts = {
    files: [{ file: 'plan.docx', kind: 'document' }],
    colours: [checked('#C1121F', null, 'Never use #C1121F.', true)],
  }
  const draft = rules => ({ theme: { ...base.theme, 'color.accent': '#1D3557' }, rules, notUsed: [] })
  const open = {
    kind: 'other',
    text: '#D9531E',
    reason: 'The reading does not tell how the guideline uses this color.',
    from,
  }
  const ban = { kind: 'other', text: '#C1121F', reason: 'The brand guideline bans this color.', from }
  assert.deepEqual(openColours(files, facts, draft([])), [ban, open])
  assert.deepEqual(openColours(files, facts, draft(['Never use #C1121F.'])), [open])
})
