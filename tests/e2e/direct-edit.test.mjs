/**
 * Checks editing, undo, redo, draft retention, save, reload, and slide reordering in the real Browser.
 * Uses a local Host, headless Chrome, and a seeded HTML deck. The fixture renderer supplies title bounds.
 * User saves use the real Host renderer. No provider runs.
 * Run: node --test tests/e2e/direct-edit.test.mjs or pnpm test:e2e after pnpm build.
 * Expected behavior follows docs/build/merge/README.md and the owner's three defect fixes.
 * Phase 2 faults: an inline-flex filmstrip button shrinks its preview. A zero-height stage lets the iframe cover the toolbar at 390px.
 * The geometry assertions fail on these faults before the CSS fixes.
 * The Notes color assertion fails when pressed-state styling applies only to the toolbar size.
 * Its expected color is the light accent-soft token in apps/web/DESIGN.md.
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { promisify } from 'node:util'
import { DeckStore } from '@deckagent/deck'
import { HtmlFormatAdapter } from '@deckagent/html-format'
import { startLocalWeb } from '@deckagent/host'
import { openSessionStore } from '../fixtures/host/session-store.mjs'
import { brief } from '../fixtures/deck/brief.mjs'
import { browserSession } from '../../scripts/lib/browser-session.mjs'

async function eventually(check, message) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const value = await check()
    if (value) return value
    await delay(25)
  }
  throw new Error(message)
}

async function seed(dataDir) {
  const chats = openSessionStore(join(dataDir, 'db', 'sessions.sqlite'))
  await chats.bind('editing-chat', { provider: 'fixture', model: 'workflow' })
  await chats.append('editing-chat', [{ role: 'user', content: 'Edit these two slides' }])
  chats.close()
  const decks = new DeckStore(join(dataDir, 'db', 'decks.sqlite'), {
    formats: [new HtmlFormatAdapter()],
    artifactRoot: join(dataDir, 'files', 'decks'),
    activeRequest: () => true,
    renderCheck: async () => ({
      regions: [{ nodeId: '__title', bounds: { x: 64, y: 48, width: 1152, height: 72 } }],
      warnings: [],
    }),
  })
  try {
    const draft = {
      ...brief(),
      template: { id: 'html-basic', version: 3 },
      purpose: 'Explain',
      proposedSlideCount: 2,
      sources: { material: false, modelKnowledge: true, publicResearch: false, refs: [] },
      answers: [{ topic: 'images', value: 'None' }],
    }
    const b = decks.saveBrief('editing-chat', { expectedVersion: 0, draft })
    const outline = decks.proposeBoundOutline('editing-chat', {
      requestId: 'review',
      responseIndex: 1,
      expectedOutline: null,
      expectedBrief: { briefId: b.briefId, version: 1 },
      draft: {
        overview: 'Plan',
        revisionSuggestions: [],
        slides: ['First', 'Second'].map(title => ({
          title,
          content: 'A short point',
          blocks: [{ kind: 'bullets', items: ['A short point'] }],
          sources: [],
        })),
      },
    })
    const receipt = decks.confirmGeneration(
      'editing-chat',
      {
        confirmationId: 'confirm',
        outlineId: outline.outlineId,
        outlineVersion: 1,
        briefId: b.briefId,
        briefVersion: 1,
      },
      { provider: 'fixture', model: 'workflow' },
    )
    decks.admitGeneration('editing-chat', receipt.intentId, receipt.requestId)
    const grant = decks.startGeneration('editing-chat', receipt.intentId, receipt.requestId)
    const cap = decks.generationCapability(grant, new AbortController().signal)
    for (const slide of outline.slides) {
      const stage = cap.begin(slide.slideId, 'title-body')
      cap.provenance(stage.stageId, [
        { text: slide.title, kind: 'wording', origin: 'general-knowledge' },
        { text: slide.content, kind: 'wording', origin: 'general-knowledge' },
      ])
      cap.append(stage.stageId, { sequence: 0, text: stage.starter, final: true })
      await cap.publish({
        stageId: stage.stageId,
        slideId: slide.slideId,
        expectedRevision: 0,
        publicationId: slide.slideId,
      })
    }
    decks.finishGeneration('editing-chat', receipt.intentId, receipt.requestId, 'completed')
    return outline.slides.map(slide => slide.slideId)
  } finally {
    decks.close()
  }
}

test('edits a V2 deck and preserves saved content and order after reload', { timeout: 60000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'direct-edit-browser-'))
  let app, browser
  t.after(async () => {
    await browser?.close()
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const dataDir = join(dir, 'data')
  const [firstId, secondId] = await seed(dataDir)
  app = await startLocalWeb({ dataDir })
  browser = await browserSession()
  await browser.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
  await browser.call('Network.setBlockedURLs', { urls: ['https://*'] })
  await browser.call('Page.navigate', { url: `${app.origin}/chats/editing-chat#token=${app.token}` })
  const evaluate = browser.evaluate
  const click = label =>
    evaluate(
      `(() => { const button = [...document.querySelectorAll('.published-deck-sidebar button')].find(b => (b.getAttribute('aria-label') ?? b.textContent.trim()) === ${JSON.stringify(label)}); button.click(); return true })()`,
    )
  await eventually(
    () => evaluate(`!!document.querySelector('.deck-edit-toggle:not(:disabled)')`),
    'The deck did not open',
  )
  assert.equal(await evaluate(`Math.round(document.querySelector('.thumbnail').getBoundingClientRect().width)`), 124)
  await click('Edit slide')
  await eventually(() => evaluate(`!!document.querySelector('[data-region-key="__title"]')`), 'The editor did not open')
  await click('Notes')
  await eventually(
    () => evaluate(`!!document.querySelector('textarea[placeholder^="Add speaker notes"]')`),
    'The notes field did not open',
  )
  assert.equal(
    await evaluate(
      `getComputedStyle([...document.querySelectorAll('.published-deck-sidebar button')].find(b=>b.textContent.trim()==='Notes')).backgroundColor`,
    ),
    'rgba(0, 102, 204, 0.12)',
  )
  await click('Notes')
  await browser.resize(390, 900)
  await eventually(
    () =>
      evaluate(
        `(() => { const stage = document.querySelector('.deck-stage').getBoundingClientRect(); const frame = document.querySelector('.deck-stage iframe').getBoundingClientRect(); return stage.height > 0 && frame.top >= stage.top - 1 && frame.bottom <= stage.bottom + 1 })()`,
      ),
    'The slide covers the editor toolbar at 390px',
  )
  await browser.resize(1280, 720)
  await evaluate(
    `document.querySelector('[data-region-key="__title"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); true`,
  )
  await eventually(
    () => evaluate(`!!document.querySelector('[aria-label="Edit slide text"]')`),
    'The text editor did not open',
  )
  await evaluate(
    `(() => { const input = document.querySelector('[aria-label="Edit slide text"]'); input.focus(); input.select(); return true })()`,
  )
  await browser.call('Input.insertText', { text: 'Edited in V2' })
  await evaluate(`document.querySelector('[aria-label="Edit slide text"]').blur(); true`)
  await eventually(
    () => evaluate(`document.querySelector('[data-dirty=true]')?.textContent.includes('Edited in V2')`),
    'The title input did not update the draft',
  )
  await click('Undo')
  await eventually(() => evaluate(`!document.querySelector('[data-dirty=true]')`), 'Undo did not restore the title')
  await click('Redo')
  await eventually(
    () => evaluate(`document.querySelector('[data-dirty=true]')?.textContent.includes('Edited in V2')`),
    'Redo did not restore the edit',
  )
  await evaluate(`document.querySelector('[data-slide-id="${secondId}"]').click(); true`)
  await eventually(
    () => evaluate(`document.querySelector('[data-slide-id="${secondId}"]').getAttribute('aria-current') === 'true'`),
    'The second slide did not open',
  )
  await eventually(
    () =>
      evaluate(`document.querySelector('[data-region-key="__title"]') && !document.querySelector('[data-dirty=true]')`),
    'The second slide content did not load',
  )
  await evaluate(`document.querySelector('[data-slide-id="${firstId}"]').click(); true`)
  await eventually(
    () => evaluate(`document.querySelector('[data-dirty=true]')?.textContent.includes('Edited in V2')`),
    'The draft did not survive navigation',
  )
  await click('Save')
  await eventually(
    () => evaluate(`document.querySelector('.deck-stage iframe').srcdoc.includes('Edited in V2')`),
    'The edit did not save',
  )
  await browser.call('Page.reload')
  await eventually(
    () =>
      evaluate(`document.querySelector('.published-deck-sidebar .deck-stage iframe')?.srcdoc.includes('Edited in V2')`),
    'Reload lost the saved edit',
  )
  assert.equal(await evaluate(`document.querySelector('.deck-stage iframe').getAttribute('sandbox')`), '')
  await click('Edit slide')
  await eventually(
    () => evaluate(`document.querySelector('[data-slide-id="${secondId}"]')?.draggable`),
    'The filmstrip did not enable reordering',
  )
  await evaluate(
    `(() => { window.__editDrag = new DataTransfer(); document.querySelector('[data-slide-id="${secondId}"]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: window.__editDrag })); return true })()`,
  )
  await evaluate(
    `document.querySelector('[data-slide-id="${firstId}"]').dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: window.__editDrag })); true`,
  )
  await eventually(
    () => evaluate(`document.querySelector('.deck-slide-list button')?.dataset.slideId === '${secondId}'`),
    'The slide order did not save',
  )
  await browser.call('Page.reload')
  await eventually(
    () => evaluate(`document.querySelector('.deck-slide-list button')?.dataset.slideId === '${secondId}'`),
    'Reload lost the slide order',
  )
  await browser.close()
  browser = undefined
  await app.close()
  app = undefined
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import { startLocalWeb } from '@deckagent/host';
    const host = await startLocalWeb({ dataDir: process.argv[1] });
    try {
      const headers = { authorization: 'Bearer ' + host.token };
      const root = host.origin + '/api/sessions/editing-chat/deck';
      const deck = await (await fetch(root, { headers })).json();
      const slide = deck.slides.find(item => item.slideId === process.argv[2]);
      const content = await (await fetch(root + '/slides/' + slide.slideId + '/revisions/' + slide.revision, { headers })).json();
      process.stdout.write(JSON.stringify({ deck, content }));
    } finally { await host.close(); }
  `,
      dataDir,
      firstId,
    ],
    { windowsHide: true },
  )
  const reopened = JSON.parse(stdout)
  assert.deepEqual(
    reopened.deck.slides.map(slide => slide.slideId),
    [secondId, firstId],
  )
  assert.equal(reopened.content.document.title, 'Edited in V2')
  assert.match(reopened.content.html, /Edited in V2/)
})
