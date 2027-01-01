// Checks the steps Review and Save of the design system setup: the source of each value, the rules that are not
// used, a conflict that blocks the save, a taken name and the save of a change.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (UC-010 steps 3 and 4, UC-010.A2, UC-010.A7, UC-010.A10,
// FR-096 to FR-096.c, FR-097.b, FR-097.d, FR-096.g, FR-096.h, FR-099.j, FR-163, FR-169, FR-171) and apps/web/DESIGN.md.
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { queryKeyPrefixesForNotice } from '../src/api/changes.ts'
import { configureApiClient } from '../src/api/client.ts'
import { DesignSystemSetup } from '../src/pages/design-systems/design-system-setup.tsx'
import type { SetupStart } from '../src/pages/design-systems/design-system-setup.tsx'

const origin = 'http://localhost:4321'

const theme = {
  'color.background': '#FFFFFF',
  'color.surface': '#F1F5F9',
  'color.text': '#0F172A',
  'color.muted': '#475569',
  'color.accent': '#2563EB',
  'color.accent2': '#0D9488',
  'color.accent3': '#D97706',
  'color.onAccent': '#FFFFFF',
  'color.border': '#CBD5E1',
  'font.heading': 'system-ui, sans-serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
} as const

const neutral = {
  id: 'deckagent-neutral',
  version: 1,
  name: 'DeckAgent Neutral',
  origin: 'built-in',
  theme,
  rules: [],
  brandAssets: [],
  frame: [],
  savedAt: null,
} as const

const garden = {
  ...neutral,
  id: 'custom-garden',
  version: 2,
  name: 'Garden Editorial',
  origin: 'custom',
  savedAt: '2026-11-12T09:00:00.000Z',
} as const

const river = {
  id: 'river',
  displayName: 'River',
  protocol: 'chat-completions',
  baseUrl: 'https://example.com/v1',
  models: ['river-small', 'river-large'],
  hasKey: true,
  keyAvailable: true,
  builtIn: false,
}

const settings = (providers: readonly unknown[]) => ({
  providers,
  builtIns: [],
  providersVersion: 3,
  preferencesVersion: 2,
  persistentKeys: true,
  runtime: { available: true },
})

const chat = {
  sessionId: 'chat-1',
  createdAt: '2026-12-07T09:00:00.000Z',
  updatedAt: '2026-12-07T09:00:00.000Z',
  messageCount: 2,
  selectable: true,
  workspaceId: 'default',
  readable: true,
  selection: { provider: 'river', model: 'river-large' },
}

const sources = Object.fromEntries(Object.keys(theme).map(role => [role, role === 'color.accent' ? 'words' : 'kept']))

const view = (status: string, extra: Record<string, unknown> = {}) => ({
  requestId: 'req-1',
  setupId: 'setup-1',
  status,
  selection: { provider: 'river', model: 'river-large' },
  errorCode: null,
  proposal: null,
  ...extra,
})

const server = setupServer(
  http.get(`${origin}/api/settings`, () => HttpResponse.json(settings([river]))),
  http.get(`${origin}/api/sessions`, () => HttpResponse.json([chat])),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => server.close())

function mount(start: SetupStart, background = '/', onDone = () => {}) {
  configureApiClient({ origin, token: 'test-token' })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <QueryClientProvider client={client}>
      <DesignSystemSetup
        start={start}
        designSystems={[neutral, garden]}
        listVersion={3}
        background={background}
        onDone={onDone}
      />
    </QueryClientProvider>,
  )
  return { client, container }
}

const proposal = (extra: Record<string, unknown> = {}) => ({
  from: { id: 'deckagent-neutral', version: 1, name: 'DeckAgent Neutral' },
  target: null,
  theme: { ...theme, 'color.accent': '#F26B1D' },
  sources,
  rules: ['One idea per slide.'],
  notUsed: [
    { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.', from: null },
    { kind: 'font', role: 'font.heading', value: 'Bahnschrift SemiBold' },
  ],
  conflicts: [],
  fileSources: {},
  ruleSources: [null],
  brandAssets: [],
  deck: null,
  logoPlacementFrom: null,
  logoPlacementFile: null,
  frame: [],
  frameFrom: null,
  frameFile: null,
  slideLayout: null,
  slideLayoutFrom: null,
  slideLayoutFile: null,
  ...extra,
})

async function review(value: unknown, start: SetupStart, onDone = () => {}) {
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, () => HttpResponse.json(view('reading'), { status: 202 })),
    http.get(`${origin}/api/design-systems/proposals/req-1`, () =>
      HttpResponse.json(view('proposed', { proposal: value })),
    ),
  )
  const user = userEvent.setup()
  const rendered = mount(start, '/', onDone)
  await user.type(screen.getByRole('textbox', { name: 'Brand and style' }), 'Accent is #F26B1D.')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Create preview' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Create preview' }))
  await screen.findByRole('heading', { name: 'Preview your design' }, { timeout: 3000 })
  return { user, ...rendered }
}

it('keeps the draft separate from library refreshes while saving', async () => {
  const { user, client } = await review(proposal(), { from: neutral, change: false, chooseStart: false })
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  const readDraft = vi.fn()
  server.use(
    http.get(`${origin}/api/design-systems/proposals/req-1`, () => {
      readDraft()
      return new HttpResponse(null, { status: 404 })
    }),
  )
  const prefixes = queryKeyPrefixesForNotice({ topic: 'design-systems', key: 'host', version: 4 })
  for (const queryKey of prefixes) await client.invalidateQueries({ queryKey })
  expect(readDraft).not.toHaveBeenCalled()
  expect(screen.getByRole('heading', { name: 'Name and save' })).toBeVisible()
})

it('shows the source of each value and the rules that are not used, and saves with a free name', async () => {
  const bodies: unknown[] = []
  const onDone = vi.fn()
  server.use(
    http.post(`${origin}/api/design-systems`, async ({ request }) => {
      const body = await request.json()
      bodies.push(body)
      if (bodies.length === 1)
        return HttpResponse.json(
          {
            error: { code: 'DESIGN_SYSTEM_NAME_TAKEN', message: 'taken', detail: { designSystemId: 'custom-garden' } },
          },
          { status: 409 },
        )
      return HttpResponse.json({
        saved: { id: 'ds-1', version: 1 },
        list: { version: 4, designSystems: [neutral, garden] },
      })
    }),
  )
  const { user, container } = await review(proposal(), { from: neutral, change: false, chooseStart: false }, onDone)
  expect(screen.getByText('Accent is #F26B1D.')).toBeVisible()
  expect(screen.getByRole('button', { name: /Colors/ })).toBeVisible()
  expect(screen.getByRole('button', { name: /Typography/ })).toBeVisible()
  expect(screen.getByText('Design details and sources').closest('details')).not.toHaveAttribute('open')
  await user.click(screen.getByText('Design details and sources'))
  const accent = within(screen.getByRole('row', { name: /^Accent color / }))
  expect(accent.getByText('#F26B1D')).toBeVisible()
  expect(accent.getByText('Your rules')).toBeVisible()
  expect(
    within(screen.getByRole('row', { name: /^Background / })).getByText('Kept from DeckAgent Neutral'),
  ).toBeVisible()
  expect(screen.getByText('One idea per slide.')).toBeVisible()
  expect(screen.getByText('Animate each chart. · Slides have no motion.')).toBeVisible()
  expect(
    screen.getByText('Bahnschrift SemiBold for font.heading · DeckAgent uses the system font in this version.'),
  ).toBeVisible()
  expect(container.querySelector('[data-part="design-sample"]')).not.toBeNull()
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  expect(screen.getByRole('heading', { name: 'Name and save' })).toBeVisible()
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Garden Editorial')
  await user.click(screen.getByRole('button', { name: 'Review' }))
  expect(screen.getByRole('region', { name: 'Draft preview' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Garden Editorial')
  await user.click(screen.getByRole('button', { name: 'Save design system' }))
  expect(
    await screen.findByText('The design system Garden Editorial has this name. Choose another name.'),
  ).toBeVisible()
  await user.clear(screen.getByRole('textbox', { name: 'Name' }))
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Acme Brand')
  await user.click(screen.getByRole('button', { name: 'Save design system' }))
  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  expect(bodies).toEqual([
    { requestId: 'req-1', name: 'Garden Editorial', expectedVersion: 3 },
    { requestId: 'req-1', name: 'Acme Brand', expectedVersion: 3 },
  ])
})

it('does not save a proposal with a conflict and goes back to the brand rules with the words', async () => {
  const conflicts = [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }]
  const { user } = await review(proposal({ conflicts }), { from: neutral, change: false, chooseStart: false })
  expect(screen.getByText('Choose one accent color. The options are #F26B1D and #E4572E.')).toBeVisible()
  expect(screen.getByText('You can save when no rules disagree.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Edit request' }))
  expect(screen.getByRole('textbox', { name: 'Brand and style' })).toHaveValue('Accent is #F26B1D.')
  // The draft stays, so the user can go back to it.
  await user.click(screen.getByRole('button', { name: 'Back to preview' }))
  expect(screen.getByRole('heading', { name: 'Preview your design' })).toBeVisible()
  expect(screen.getByText('Choose one accent color. The options are #F26B1D and #E4572E.')).toBeVisible()
})

it('offers each value of a conflict that the draft can take', async () => {
  const updates = recordUpdates(proposal())
  const conflicts = [
    { subject: 'color.accent', values: ['#F26B1D (old.pptx, accent1)', '#E4572E (new.pptx, accent1)'] },
    { subject: 'type.body', values: ['20', '28 (brand.pdf, page 3)'] },
    { subject: 'layout.cards', values: ['Always use cards.', 'Never use cards.'] },
    { subject: 'color.text', values: ['#111111', '#222222'], scope: 'cards' },
  ]
  const { user } = await review(proposal({ conflicts }), newDesign)
  const options = screen.getAllByRole('button', { name: /^Use / }).map(button => button.textContent)
  // Two texts, and two values for the cards only, need another request.
  expect(options).toEqual(['Use #F26B1D', 'Use #E4572E', 'Use 20 px', 'Use 28 px'])
  await user.click(screen.getByRole('button', { name: 'Use 28 px' }))
  await waitFor(() => expect(updates).toEqual([{ theme: { 'type.body': 28 } }]))
})

it('keeps the keys of the browser and moves between the sample slides with the arrow keys', async () => {
  const { user } = await review(proposal(), newDesign)
  const shown = () => screen.getByRole('button', { name: 'Cover' }).getAttribute('aria-pressed')
  expect(shown()).toBe('true')
  await user.keyboard('{Alt>}{ArrowRight}{/Alt}')
  expect(shown()).toBe('true')
  await user.keyboard('{ArrowRight}')
  expect(shown()).toBe('false')
})

it('resolves a color conflict with the option that the user selects', async () => {
  const updates: unknown[] = []
  server.use(
    http.patch(`${origin}/api/design-systems/proposals/req-1/review`, async ({ request }) => {
      updates.push(await request.json())
      return HttpResponse.json(view('proposed', { proposal: proposal() }))
    }),
  )
  const conflicts = [{ subject: 'color.accent', values: ['#F26B1D', '#E4572E'] }]
  const { user } = await review(proposal({ conflicts }), { from: neutral, change: false, chooseStart: false })
  await user.click(screen.getByRole('button', { name: 'Use #E4572E' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to save' })).toBeEnabled())
  expect(updates).toEqual([{ theme: { 'color.accent': '#E4572E' } }])
})

it('does not save a proposal with an open question', async () => {
  const open = { blocking: [], warnings: [], inheritedRules: [], questions: ['Should the diagrams be redrawn?'] }
  await review(proposal({ review: open }), { from: neutral, change: false, chooseStart: false })
  expect(screen.getByText('To save, answer each question and select Update preview.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeDisabled()
})

it('sends answers with the correct question numbers and keeps the change request separate', async () => {
  const open = { blocking: [], warnings: [], inheritedRules: [], questions: ['Which color?', 'Which audience?'] }
  const { user } = await review(proposal({ review: open }), { from: neutral, change: false, chooseStart: false })
  const requests: unknown[] = []
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, async ({ request }) => {
      requests.push(await request.json())
      return HttpResponse.json(view('reading', { requestId: 'req-2' }), { status: 202 })
    }),
    http.get(`${origin}/api/design-systems/proposals/req-2`, () => HttpResponse.json(view('reading'))),
  )
  await user.type(screen.getByRole('textbox', { name: 'Which audience?' }), 'Students')
  await user.click(screen.getByRole('button', { name: /Colors/ }))
  await user.click(screen.getAllByRole('button', { name: 'Discard edits' })[0])
  expect(screen.getByRole('textbox', { name: 'Which audience?' })).toHaveValue('Students')
  await user.type(screen.getByLabelText('What would you like to change?'), 'Use more space.')
  await user.click(screen.getByRole('button', { name: 'Update preview' }))
  await waitFor(() =>
    expect(requests).toEqual([
      expect.objectContaining({ previousRequestId: 'req-1', words: 'Q2: Students\nUse more space.' }),
    ]),
  )
})

it('shows suggested colors without codes, and compares the same slide with the starting style', async () => {
  const draft = proposal({ sources: { ...sources, 'color.accent': 'inferred' } })
  const { user } = await review(draft, { from: neutral, change: false, chooseStart: false })
  await user.click(screen.getByText('Design details and sources'))
  expect(within(screen.getByRole('row', { name: /^Accent color / })).getByText('Model suggestion')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Content' }))
  await user.click(screen.getByRole('button', { name: 'Compare with starting style' }))
  const original = screen.getByRole('region', { name: 'Starting style' })
  expect(within(original).getByText('Audience overview')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Show draft' }))
  expect(screen.getByRole('button', { name: 'Content' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('region', { name: 'Draft preview' })).toBeVisible()
})

it('shows similarly frequent slide colors as samples and keeps other notes and the option to save', async () => {
  const warnings = [
    'Observed accent colors are close. Review #CC3300, #0066CC and #118833.',
    'Observed heading colors are close. Review #FFFFFF and #222222.',
    'No preferred layout was identified.',
  ]
  const draft = proposal({ review: { blocking: [], warnings, inheritedRules: [] } })
  await review(draft, { from: neutral, change: false, chooseStart: false })
  const notes = screen.getByRole('complementary', { name: 'Review notes' })
  expect(notes).toHaveTextContent('No preferred layout. You can still use this design.')
  expect(notes).not.toHaveTextContent('#CC3300')
  expect(within(notes).getByText('Heading text')).toBeVisible()
  expect(within(notes).getByRole('img', { name: '#0066CC' })).toHaveStyle({ backgroundColor: 'rgb(0, 102, 204)' })
  expect(within(notes).getAllByRole('img')).toHaveLength(5)
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeEnabled()
})

it('uses the cover colors, gradient, frame and alignment from the resolved preview only on the cover', async () => {
  const cover = { background: '#112233', text: '#FFFFFF', gradient: '#223344', align: 'center', frame: false }
  const frame = [{ kind: 'rect', x: 0, y: 0, width: 1, height: 0.05, fill: '#123456' }]
  const content = { theme, brandAssets: [], frame, slideLayout: { cover } }
  const preview = {
    content,
    cover: {
      ...content,
      theme: { ...theme, 'color.background': '#112233', 'color.text': '#FFFFFF', 'color.muted': '#FFFFFF' },
      frame: [],
      slideLayout: { cover, titleAlign: 'center' },
    },
  }
  const { user, container } = await review(proposal({ ...content, preview }), {
    from: neutral,
    change: false,
    chooseStart: false,
  })
  const slide = () => container.querySelector('[data-part="design-sample"]')
  expect(slide()).toHaveStyle({ backgroundColor: 'rgb(17, 34, 51)' })
  expect(slide()?.getAttribute('style')).toContain('linear-gradient')
  expect(slide()?.querySelector('[data-part="cover-sample"]')).toHaveStyle({ textAlign: 'center' })
  expect(slide()?.querySelector('[data-part="sample-title"]')).toHaveStyle({ color: 'rgb(255, 255, 255)' })
  expect(slide()?.querySelector('[data-part="slide-frame"]')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Content' }))
  expect(slide()).toHaveStyle({ backgroundColor: 'rgb(255, 255, 255)' })
  expect(slide()?.querySelector('[data-part="slide-frame"] rect')).toHaveAttribute('fill', '#123456')
})

it('names the open items when the Host refuses the save', async () => {
  server.use(
    http.post(`${origin}/api/design-systems`, () =>
      HttpResponse.json({ error: { code: 'DESIGN_PROPOSAL_CONFLICT', message: 'x' } }, { status: 409 }),
    ),
  )
  const { user } = await review(proposal(), { from: neutral, change: false, chooseStart: false })
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Garden Editorial')
  await user.click(screen.getByRole('button', { name: 'Save design system' }))
  expect(
    await screen.findByText(
      'The draft still has a conflict, an open question or a failed check. Check the review, then try again.',
    ),
  ).toBeVisible()
})

it('shows the file name of a brand font, not its internal family', async () => {
  const brandAssets = [
    {
      id: 'ba-' + 'a'.repeat(64),
      kind: 'font',
      name: 'Metropolis-Bold.otf',
      mediaType: 'font/otf',
      role: 'font.heading',
    },
  ]
  const value = proposal({ brandAssets, theme: { ...theme, 'font.heading': 'da-aaaaaaaaaaaaaaaa, sans-serif' } })
  await review(value, { from: neutral, change: false, chooseStart: false })
  expect(screen.getAllByText('Metropolis-Bold').length).toBeGreaterThan(0)
  expect(screen.queryByText('da-aaaaaaaaaaaaaaaa')).toBeNull()
})

it('saves a change with the old name and the next version', async () => {
  const bodies: unknown[] = []
  server.use(
    http.post(`${origin}/api/design-systems`, async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({
        saved: { id: 'custom-garden', version: 3 },
        list: { version: 4, designSystems: [neutral, { ...garden, version: 3 }] },
      })
    }),
  )
  const target = { id: 'custom-garden', version: 2, name: 'Garden Editorial' }
  const { user } = await review(proposal({ from: target, target }), { from: garden, change: true, chooseStart: false })
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  expect(screen.getByText('The design system keeps its name Garden Editorial and gets version 3.')).toBeVisible()
  expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Save design system' }))
  await waitFor(() => expect(bodies).toEqual([{ requestId: 'req-1', name: null, expectedVersion: 3 }]))
})

const fileProposal = () =>
  proposal({
    sources: { ...sources, 'color.accent': 'file' },
    fileSources: { 'color.accent': { file: 'brand.pdf', location: 'p. 3' } },
    ruleSources: [{ file: 'brand.pdf', location: 'p. 4' }],
    notUsed: [
      {
        kind: 'other',
        text: 'logo.svg',
        reason: 'DeckAgent does not read or save logo and font files in this version.',
        from: null,
      },
      {
        kind: 'other',
        text: 'Animate each chart.',
        reason: 'Slides have no motion.',
        from: { file: 'brand.pdf', location: 'p. 9' },
      },
    ],
  })

it('shows the file of each value and the note that rules can be missed', async () => {
  const { user } = await review(fileProposal(), { from: neutral, change: false, chooseStart: false }, vi.fn())
  expect(screen.getByText('Design details and sources').closest('details')).not.toHaveAttribute('open')
  await user.click(screen.getByText('Design details and sources'))
  const accent = within(screen.getByRole('row', { name: /^Accent color / }))
  expect(accent.getByText('brand.pdf, p. 3')).toBeVisible()
  expect(
    within(screen.getByRole('row', { name: /^Background / })).getByText('Kept from DeckAgent Neutral'),
  ).toBeVisible()
  expect(screen.getByText('One idea per slide.')).toBeVisible()
  expect(screen.getByText('brand.pdf, p. 4')).toBeVisible()
  expect(
    screen.getByText('logo.svg · DeckAgent does not read or save logo and font files in this version.'),
  ).toBeVisible()
  expect(screen.getByText('Animate each chart. · Slides have no motion. · brand.pdf, p. 9')).toBeVisible()
  expect(screen.getByRole('img', { name: 'DeckAgent may not have found every rule in your text.' })).toBeVisible()
})

it('shows the line above a rule and the kind of each file, and changes or removes a rule', async () => {
  const rules = ['Stretch the logo.', 'Use one font.']
  const from = { file: 'brand.docx', location: 'lines 1-9' }
  const profile = (...ruleKinds: string[]) => ({ layouts: [], tokens: {}, visual: {}, ruleKinds })
  const draft = proposal({
    rules,
    ruleSources: [from, null],
    profile: profile('forbidden', 'preferred'),
    linesAbove: ['Don\u2019t', null],
    readFiles: [
      { file: 'brand.docx', kind: 'guideline' },
      { file: 'plan.docx', kind: 'document' },
    ],
  })
  const bodies: unknown[] = []
  server.use(
    http.patch(`${origin}/api/design-systems/proposals/req-1/review`, async ({ request }) => {
      bodies.push(await request.json())
      const changed =
        bodies.length === 1
          ? { ...draft, profile: profile('forbidden', 'required') }
          : { ...draft, rules: [rules[1]], ruleSources: [null], linesAbove: [null], profile: profile('required') }
      return HttpResponse.json(view('proposed', { proposal: changed }))
    }),
  )
  const { user } = await review(draft, { from: neutral, change: false, chooseStart: false })
  expect(screen.getByText('Below \u201cDon\u2019t\u201d')).toBeVisible()
  expect(screen.getByText('brand.docx · Brand guideline')).toBeVisible()
  expect(screen.getByText('plan.docx · Document, not used for design rules')).toBeVisible()
  expect(screen.getByRole('combobox', { name: 'Priority of the rule: Stretch the logo.' })).toHaveValue('forbidden')

  await user.selectOptions(screen.getByRole('combobox', { name: 'Priority of the rule: Use one font.' }), 'Required')
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Priority of the rule: Use one font.' })).toHaveValue('required'),
  )
  await user.click(screen.getByRole('button', { name: 'Remove the rule: Stretch the logo.' }))
  await waitFor(() => expect(screen.queryByText('Stretch the logo.')).toBeNull())
  expect(bodies).toEqual([
    { changeRule: { text: 'Use one font.', kind: 'required' } },
    { changeRule: { text: 'Stretch the logo.', kind: 'removed' } },
  ])
})

it('lists the logo and the fonts of the proposal', async () => {
  server.use(
    http.get(
      `${origin}/api/design-systems/assets/:assetId`,
      () => new HttpResponse(new Uint8Array([1]), { headers: { 'content-type': 'font/ttf' } }),
    ),
  )
  vi.stubGlobal('FontFace', function FontFace() {})
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: vi.fn() } })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:logo', revokeObjectURL: vi.fn() }))
  const brandAssets = [
    { id: `ba-${'f'.repeat(64)}`, kind: 'logo', name: 'logo.png', mediaType: 'image/png', role: null },
    { id: `ba-${'a'.repeat(64)}`, kind: 'font', name: 'Head.ttf', mediaType: 'font/ttf', role: 'font.heading' },
  ]
  await review(proposal({ brandAssets }), { from: neutral, change: false, chooseStart: false }, vi.fn())
  expect(screen.getByRole('heading', { name: 'Logo and fonts' })).toBeVisible()
  expect(screen.getByText('Logo · logo.png')).toBeVisible()
  expect(screen.getByText('Heading font · Head.ttf')).toBeVisible()
})

it('takes away a font of the proposal and shows the proposal that the Host gives back', async () => {
  const logo = {
    id: `ba-${'f'.repeat(64)}`,
    kind: 'logo',
    name: 'logo.png',
    mediaType: 'image/png',
    role: null,
    placement: { corner: 'top-right', size: 'medium' },
  }
  const font = {
    id: `ba-${'a'.repeat(64)}`,
    kind: 'font',
    name: 'Head.ttf',
    mediaType: 'font/ttf',
    role: 'font.heading',
  }
  const removed: string[] = []
  server.use(
    http.get(
      `${origin}/api/design-systems/assets/:assetId`,
      () => new HttpResponse(new Uint8Array([1]), { headers: { 'content-type': 'font/ttf' } }),
    ),
    http.delete(`${origin}/api/design-systems/proposals/req-1/assets/:assetId`, ({ params }) => {
      removed.push(String(params.assetId))
      return HttpResponse.json(
        view('proposed', { proposal: proposal({ brandAssets: [logo], logoPlacementFrom: 'words' }) }),
      )
    }),
  )
  vi.stubGlobal('FontFace', function FontFace() {})
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: vi.fn() } })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:logo', revokeObjectURL: vi.fn() }))
  const { user } = await review(proposal({ brandAssets: [logo, font], logoPlacementFrom: 'words' }), {
    from: neutral,
    change: false,
    chooseStart: false,
  })
  expect(screen.getByRole('button', { name: 'Remove logo.png' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Remove Head.ttf' }))
  await waitFor(() => expect(screen.queryByText('Heading font · Head.ttf')).toBeNull())
  expect(removed).toEqual([`ba-${'a'.repeat(64)}`])
  expect(screen.getByText('Logo · logo.png')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  expect(screen.queryByRole('button', { name: 'Remove logo.png' })).toBeNull()
})

it('shows the slide frame on the sample and removes it', async () => {
  const frame = [{ kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' }]
  let removed = 0
  server.use(
    http.delete(`${origin}/api/design-systems/proposals/req-1/frame`, () => {
      removed += 1
      return HttpResponse.json(view('proposed', { proposal: proposal() }))
    }),
  )
  const framed = proposal({ frame, frameFrom: 'file', frameFile: { file: 'brand.pptx', location: 'slides' } })
  const { user } = await review(framed, { from: neutral, change: false, chooseStart: false })
  expect(screen.getByRole('heading', { name: 'Slide frame' })).toBeVisible()
  expect(screen.getByText('1 shape from brand.pptx (slides)')).toBeVisible()
  const ellipse = document.querySelector('[data-part="design-sample"] svg[data-part="slide-frame"] ellipse')
  expect(ellipse).toHaveAttribute('fill', '#E8F6F8')
  expect(ellipse).toHaveAttribute('cx', '1280')
  expect(ellipse).toHaveAttribute('ry', '180')
  await user.click(screen.getByRole('button', { name: 'Remove the slide frame' }))
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Slide frame' })).toBeNull())
  expect(removed).toBe(1)
  expect(document.querySelector('svg[data-part="slide-frame"]')).toBeNull()
})

it('shows the slide layout and removes it', async () => {
  const slideLayout = {
    margin: 58,
    titleAlign: 'left',
    section: { background: '#1D262B', text: '#FFFFFF', align: 'center', frame: false },
    chrome: [{ role: 'page-number', corner: 'bottom-right' }],
  } as const
  let removed = 0
  server.use(
    http.delete(`${origin}/api/design-systems/proposals/req-1/slide-layout`, () => {
      removed += 1
      return HttpResponse.json(view('proposed', { proposal: proposal() }))
    }),
  )
  const laid = proposal({
    slideLayout,
    slideLayoutFrom: 'file',
    slideLayoutFile: { file: 'brand.pptx', location: 'slides' },
  })
  const { user } = await review(laid, { from: neutral, change: false, chooseStart: false })
  expect(screen.getByRole('heading', { name: 'Slide layout' })).toBeVisible()
  expect(screen.getByText('From brand.pptx (slides)')).toBeVisible()
  expect(screen.getByText('Margin 58 px')).toBeVisible()
  expect(screen.getByText('Titles on the left')).toBeVisible()
  expect(screen.getByText('Section slide')).toBeVisible()
  expect(screen.getByText('Page number in the bottom right corner')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Remove the slide layout' }))
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Slide layout' })).toBeNull())
  expect(removed).toBe(1)
})

it('keeps the reviewed style and excludes a detected layout before naming the design system', async () => {
  const profile = {
    layouts: [
      { id: 'cards', source: 'sample', gap: 32 },
      { id: 'two-column', source: 'agent' },
    ],
    tokens: { gridColumns: 12 },
    visual: { chart: 'Use direct labels.' },
    ruleKinds: ['required'],
  }
  const reviewed = proposal({
    profile: { ...profile, layouts: profile.layouts.slice(1) },
    notUsed: [{ kind: 'other', text: 'cards', reason: 'You removed this layout during review.', from: null }],
  })
  server.use(
    http.delete(`${origin}/api/design-systems/proposals/req-1/layouts/cards`, () =>
      HttpResponse.json(view('proposed', { proposal: reviewed })),
    ),
  )
  const { user } = await review(proposal({ profile }), { from: neutral, change: false, chooseStart: false })
  await user.click(screen.getByText('Design details and sources'))
  expect(screen.getByText('32 px')).toBeVisible()
  expect(screen.getByText('Required')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Remove cards' }))
  expect(await screen.findByText(/You removed this layout during review/)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Remove cards' })).toBeNull()
  expect(screen.getByText('Use direct labels.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Continue to save' }))
  expect(screen.getByText(/Two columns/)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Remove two-column' })).toBeNull()
})

it('Review the proposed design', async () => {
  const { user } = await review(proposal(), { from: neutral, change: false, chooseStart: false })
  await user.click(screen.getByRole('button', { name: /Colors/ }))
  expect(screen.getByLabelText('Accent color')).toBeVisible()
  expect(screen.getByRole('region', { name: 'Live preview' })).toBeVisible()
})

it('previews a direction, applies it to the draft and keeps the review open', async () => {
  const updates: unknown[] = []
  server.use(
    http.patch(`${origin}/api/design-systems/proposals/req-1/review`, async ({ request }) => {
      updates.push(await request.json())
      return HttpResponse.json(
        view('proposed', {
          proposal: proposal({ review: { direction: 'Modular', blocking: [], warnings: [], inheritedRules: [] } }),
        }),
      )
    }),
  )
  const { user } = await review(proposal(), { from: neutral, change: false, chooseStart: false })
  await user.click(screen.getByRole('button', { name: 'Content' }))
  await user.click(screen.getByRole('button', { name: /Layout & spacing/ }))
  expect(screen.getByRole('button', { name: 'Content' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'Modular' }))
  expect(screen.getByLabelText('Design direction')).toHaveValue('Modular')
  expect(updates).toHaveLength(0)
  await user.click(screen.getByRole('button', { name: 'Apply to draft' }))
  await screen.findByRole('button', { name: /Layout & spacing/ })
  expect(screen.getByRole('button', { name: 'Content' })).toHaveAttribute('aria-pressed', 'true')
  expect(updates).toEqual([
    expect.objectContaining({ direction: 'Modular', tokens: expect.objectContaining({ border: 1 }) }),
  ])
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeEnabled()
})

const newDesign = { from: neutral, change: false, chooseStart: false }

/** Records the changes of the draft and gives the draft back without a change. */
function recordUpdates(draft: unknown) {
  const updates: unknown[] = []
  server.use(
    http.patch(`${origin}/api/design-systems/proposals/req-1/review`, async ({ request }) => {
      updates.push(await request.json())
      return HttpResponse.json(view('proposed', { proposal: draft }))
    }),
  )
  return updates
}

it('keeps each character that the user types in the fields of a section', async () => {
  const draft = proposal({
    profile: { layouts: [], tokens: { radius: 12 }, visual: { image: 'Use old maps.' }, ruleKinds: ['preferred'] },
  })
  const updates = recordUpdates(draft)
  const { user } = await review(draft, newDesign)

  await user.click(screen.getByRole('button', { name: /Typography/ }))
  await user.clear(screen.getByLabelText('Heading size'))
  await user.type(screen.getByLabelText('Heading size'), '44')
  await user.clear(screen.getByLabelText('Line height'))
  await user.type(screen.getByLabelText('Line height'), '1.4')
  expect(screen.getByLabelText('Heading size')).toHaveValue(44)
  expect(screen.getByLabelText('Line height')).toHaveValue(1.4)
  await user.click(screen.getByRole('button', { name: 'Apply to draft' }))

  await user.click(await screen.findByRole('button', { name: /Layout & spacing/ }))
  await user.type(screen.getByLabelText('Design direction'), 'Warm paper and new light')
  expect(screen.getByLabelText('Design direction')).toHaveValue('Warm paper and new light')
  await user.clear(screen.getByLabelText('Corner radius'))
  await user.type(screen.getByLabelText('Corner radius'), '20')
  expect(screen.getByLabelText('Corner radius')).toHaveValue(20)
  await user.click(screen.getByRole('button', { name: 'Apply to draft' }))

  await user.click(await screen.findByRole('button', { name: /Images & icons/ }))
  const guidance = screen.getByLabelText('Guidance for the selected element')
  await user.clear(guidance)
  expect(guidance).toHaveValue('')
  await user.type(guidance, 'Use warm photos ')
  expect(guidance).toHaveValue('Use warm photos ')
  await user.click(screen.getByRole('button', { name: 'Apply to draft' }))
  await screen.findByRole('button', { name: /Images & icons/ })

  expect(updates).toEqual([
    { theme: { 'type.heading': 44, 'type.lineHeight': 1.4 } },
    { direction: 'Warm paper and new light', tokens: { radius: 20 } },
    { visual: { image: 'Use warm photos' } },
  ])
})

it('does not apply a size that no slide can show, and keeps the value of an empty field', async () => {
  const updates = recordUpdates(proposal())
  const { user } = await review(proposal(), newDesign)
  await user.click(screen.getByRole('button', { name: /Typography/ }))
  const heading = screen.getByLabelText('Heading size')
  await user.clear(heading)
  // The empty field shows the value that stays.
  expect(heading).toHaveValue(null)
  expect(heading).toHaveAttribute('placeholder', '36')
  await user.type(heading, '3644')
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Use up to 200 px for a text size, up to 96 px for the spacing unit and up to 3 for the line height.',
  )
  expect(screen.getByRole('button', { name: 'Apply to draft' })).toBeDisabled()
  // Another correct field does not hide the wrong one.
  await user.clear(screen.getByLabelText('Body size'))
  await user.type(screen.getByLabelText('Body size'), '26')
  expect(screen.getByRole('button', { name: 'Apply to draft' })).toBeDisabled()
  await user.clear(heading)
  await user.click(screen.getByRole('button', { name: 'Apply to draft' }))
  await waitFor(() => expect(updates).toEqual([{ theme: { 'type.body': 26 } }]))
})

it.each([
  [/Layout & spacing/, 'Border', '1.5'],
  [/Layout & spacing/, 'Grid columns', '25'],
  [/Components/, 'Corner radius', '97'],
])('tells the limits of a number of %s when %s is %s', async (section, label, value) => {
  const { user } = await review(proposal(), newDesign)
  await user.click(screen.getByRole('button', { name: section }))
  await user.clear(screen.getByLabelText(label))
  await user.type(screen.getByLabelText(label), value)
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Use whole numbers: up to 96 px for a radius or a spacing, up to 8 px for a border and up to 24 grid columns.',
  )
  expect(screen.getByRole('button', { name: 'Apply to draft' })).toBeDisabled()
})

it('tells in the editor why the Host refused the change', async () => {
  const { user } = await review(proposal(), newDesign)
  server.use(
    http.patch(`${origin}/api/design-systems/proposals/req-1/review`, () =>
      HttpResponse.json({ error: { code: 'DESIGN_PROPOSAL_NOT_FOUND', message: 'x' } }, { status: 404 }),
    ),
  )
  await user.click(screen.getByRole('button', { name: /Typography/ }))
  await user.clear(screen.getByLabelText('Body size'))
  await user.type(screen.getByLabelText('Body size'), '26')
  await user.click(screen.getByRole('button', { name: 'Apply to draft' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('The proposal is no longer there.')
  expect(screen.getByLabelText('Body size')).toHaveValue(26)
})

it('says which colors the slides do not use', async () => {
  const { user } = await review(proposal(), newDesign)
  await user.click(screen.getByRole('button', { name: /Colors/ }))
  const row = (name: RegExp) => screen.getByRole('button', { name })
  expect(row(/^Second accent/)).toHaveTextContent('Guidance, not on slides')
  expect(row(/^Third accent/)).toHaveTextContent('Guidance, not on slides')
  expect(row(/^Accent color/)).not.toHaveTextContent('Guidance')
})

it('tells how many parts of the files are not used, and opens their list', async () => {
  const from = { file: 'brand.pdf', location: 'page 2' }
  const notUsed = [
    { kind: 'other', text: 'Animate each chart.', reason: 'Slides have no motion.', from },
    { kind: 'other', text: 'Use a wide logo.', reason: 'No such size.', from },
    { kind: 'font', role: 'font.heading', value: 'Bahnschrift SemiBold' },
    { kind: 'other', text: '40', reason: 'Changed during review.', from: null },
  ]
  const { user } = await review(proposal({ notUsed }), newDesign)
  const details = screen.getByText('Design details and sources').closest('details')
  expect(details).not.toHaveAttribute('open')
  await user.click(screen.getByRole('button', { name: '4 parts of your request or your files are not used. See why' }))
  expect(details).toHaveAttribute('open')
  expect(screen.getByText(/Animate each chart/)).toBeVisible()
})

it.each([
  [
    'DESIGN_PROPOSAL_MISSING',
    'The model gave no design system. Nothing is saved. Try again or choose another model. Your last draft is still available.',
  ],
  ['RUNTIME_FAILED', 'The request did not complete. Your last draft is still available.'],
])('restores the previous draft if the model fails to revise it (%s)', async (errorCode, message) => {
  const { user } = await review(proposal(), { from: neutral, change: false, chooseStart: false })
  server.use(
    http.post(`${origin}/api/design-systems/proposals`, () =>
      HttpResponse.json(view('failed', { requestId: 'req-2', errorCode }), { status: 202 }),
    ),
  )
  await user.type(screen.getByLabelText('What would you like to change?'), 'Change the gap')
  await user.click(screen.getByRole('button', { name: 'Update preview' }))
  // The message is in the toolbar, which stays in view, and it has the reason.
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(screen.getByLabelText('What would you like to change?')).toHaveValue('Change the gap')
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeEnabled()
})

it('explains a failed contrast check once and shows the edit action without the settings table', async () => {
  const { user } = await review(
    proposal({
      review: {
        blocking: [
          'Increase contrast between color.text and color.background.',
          'Increase contrast between color.text and color.surface.',
        ],
        warnings: [],
        inheritedRules: [],
      },
    }),
    { from: neutral, change: false, chooseStart: false },
  )
  expect(screen.getByRole('alert')).toHaveTextContent(
    'The text is hard to read: Text color is too close to Background and Surface. Change one of these colors.',
  )
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeDisabled()
  expect(screen.getByText('Design details and sources').closest('details')).not.toHaveAttribute('open')
  await user.click(screen.getByRole('button', { name: 'Adjust colors' }))
  await user.click(screen.getByRole('button', { name: /^Text color/ }))
  expect(screen.getByLabelText('Text color')).toBeVisible()
  expect(screen.queryByLabelText('Grid columns')).toBeNull()
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeDisabled()
  await user.click(screen.getAllByRole('button', { name: 'Discard edits' })[0])
  expect(screen.getByRole('button', { name: 'Continue to save' })).toBeDisabled()
})

it('shows sample layouts and read locations in design details', async () => {
  const layoutCoverage = [
    { sample: 1, file: 'a.pptx', unit: 'layout', index: 1, read: [1, 3], status: 'mapped', target: 'cards' },
    { sample: 1, file: 'a.pptx', unit: 'slide', index: 2, read: [2], status: 'approximated', target: 'two-column' },
    { sample: 2, file: 'a.pptx', unit: 'layout', index: 1, read: [], status: 'unmapped', target: null },
    { sample: 3, file: 'b.pdf', unit: 'page', index: 1, read: [1], status: 'unmapped', target: null },
  ]
  const details = { layoutCoverage, blocking: [], warnings: [], inheritedRules: [] }
  const { user } = await review(proposal({ review: details }), { from: neutral, change: false, chooseStart: false })
  await user.click(screen.getByText('Design details and sources'))
  const list = screen.queryByRole('list', { name: 'Sample layouts' })
  if (!list) throw new Error('SAMPLE_LAYOUTS_MISSING')
  expect(Array.from(list.children, li => li.textContent)).toEqual([
    '1. a.pptx / Layout 1 / Slides 1, 3 / Mapped to Cards',
    '1. a.pptx / Slide 2 / Approximated by Two columns',
    '2. a.pptx / Layout 1 / No slides / Unmapped',
    '3. b.pdf / Page 1 / Unmapped',
  ])
})
