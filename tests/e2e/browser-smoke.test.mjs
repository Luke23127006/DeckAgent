// Checks Browser workflows with a real Local Host, headless Chrome, and local provider fixtures.
// Run: pnpm test:e2e after pnpm build.
// Phase 2 control names follow docs/build/merge/phase-2-ui-execution.md.
// Removing the Previous accessible name makes the Deck Canvas test fail before navigation.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { access, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { join, parse } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { startLocalWeb } from '@deckagent/host'
import { DeckStore } from '@deckagent/deck'
import { validateLegacySlideHtml } from '@deckagent/html-format'
import { openSessionStore } from '../fixtures/host/session-store.mjs'
import { brief } from '../fixtures/deck/brief.mjs'

async function eventually(operation, message, { retries = 200, intervalMs = 50, describe } = {}) {
  for (let i = 0; i < retries; i++) {
    const value = await operation()
    if (value) return value
    await delay(intervalMs)
  }
  throw new Error(describe ? `${message}: ${JSON.stringify(await describe())}` : message)
}

/** Presses a chip of the composer and then the item of its menu, as a user does. */
async function chooseOption(evaluate, choice, value) {
  await eventually(
    () => evaluate(`!!document.querySelector('[data-choice="${choice}"]:not(:disabled)')`),
    `The chip ${choice} is not ready`,
  )
  await evaluate(`document.querySelector('[data-choice="${choice}"]').click(); true`)
  await eventually(
    () => evaluate(`!!document.querySelector('[role=menu]:not([hidden]) [data-value="${value}"]')`),
    `The menu of ${choice} did not open`,
  )
  await evaluate(`document.querySelector('[role=menu]:not([hidden]) [data-value="${value}"]').click(); true`)
}

/** Opens the plus menu of the composer when it is closed, as a press on the plus button does. */
async function openComposerMenu(evaluate) {
  await evaluate(
    `(() => { if (document.querySelector('[data-composer-menu]').hidden) document.querySelector('.attachment-action').click(); return true })()`,
  )
  await eventually(
    () => evaluate(`!document.querySelector('[data-composer-menu]').hidden`),
    'The plus menu did not open',
  )
  // The menu opens with a short fade and scale; measure it only when it stands still.
  await eventually(
    () => evaluate(`document.querySelector('[data-composer-menu]').getAnimations().length === 0`),
    'The plus menu did not stop moving',
  )
}

/** Closes an open menu with Escape, as a user does. */
const closeMenu = evaluate => evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`)

/** Turns a choice of the plus menu on or off with a press on its row, then closes the menu. */
async function toggleMenuItem(evaluate, name) {
  await openComposerMenu(evaluate)
  await evaluate(`document.querySelector('[data-menu-item="${name}"]').click(); true`)
  await closeMenu(evaluate)
}

/** Opens a list of the plus menu and picks one of its values, then closes the menu. */
async function chooseInMenu(evaluate, list, value) {
  await openComposerMenu(evaluate)
  await evaluate(`document.querySelector('[data-menu-item="${list}"]').click(); true`)
  await eventually(
    () => evaluate(`!document.querySelector('[data-view="${list}"]').hidden`),
    `The list ${list} did not open`,
  )
  await evaluate(`document.querySelector('[data-view="${list}"] [data-value="${value}"]').click(); true`)
  await closeMenu(evaluate)
}

/** Opens the `...` menu of a workspace row and picks one action. */
async function workspaceAction(evaluate, action, workspaceId) {
  await eventually(async () => {
    const opened = await evaluate(
      `(() => {
        const scoped = ${JSON.stringify(workspaceId ?? '')} ? document.querySelector('[data-workspace-id="' + ${JSON.stringify(workspaceId ?? '')} + '"]') : document.querySelector('.workspace-controls [aria-current=location]')?.closest('[data-workspace-id]');
        const button = scoped?.querySelector('[data-part=actions]:not(:disabled)');
        if (!button) return false;
        if (button.getAttribute('aria-expanded') !== 'true') button.click();
        return true;
      })()`,
    )
    return opened && (await evaluate(`!!document.querySelector('[role=menu]:not([hidden]) [data-action="${action}"]')`))
  }, `Workspace action ${action} did not open`)
  await evaluate(`document.querySelector('[role=menu]:not([hidden]) [data-action="${action}"]').click(); true`)
}

/** Reads and clicks a button of the open native confirmation dialog. */
async function confirmDialog(evaluate, label) {
  await eventually(
    () =>
      evaluate(`!![...document.querySelectorAll('dialog[open]')].find(d => d.querySelector('#confirm-dialog-title'))`),
    'Confirmation dialog did not open',
  )
  await evaluate(`(() => {
    const dialog = [...document.querySelectorAll('dialog[open]')].find(d => d.querySelector('#confirm-dialog-title'));
    const button = [...dialog.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(label)});
    if (!button) throw new Error('Confirmation button missing');
    button.click();
    return true;
  })()`)
}

async function chooseChat(evaluate, id) {
  const selector = `.chat-navigation button[data-session-id="${id}"]`
  await eventually(
    () => evaluate(`!!document.querySelector(${JSON.stringify(selector)}+':not(:disabled)')`),
    'Chat navigation is not ready',
  )
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).click(); true`)
  await eventually(
    () =>
      evaluate(`(() => {
        if (sessionStorage.getItem('deckagent-session') !== ${JSON.stringify(id)}) return false;
        const button = document.querySelector(${JSON.stringify(selector)});
        return !button || (button.getAttribute('aria-current') === 'true' && !button.disabled);
      })()`),
    'Selected Chat did not finish opening',
  )
}

async function waitForBrowserPort(profile, browser) {
  return eventually(
    async () => {
      if (browser.exitCode !== null) throw new Error(`Browser exited before startup (exit ${browser.exitCode})`)
      try {
        return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]
      } catch {
        return undefined
      }
    },
    'Browser did not start',
    { retries: 600 },
  )
}

async function browserPath() {
  const candidates = [
    process.env.CHROME_BIN,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean)
  for (const candidate of candidates) {
    try {
      await access(candidate)
      return candidate
    } catch {
      /* Try another installed browser. */
    }
  }
  throw new Error('Chrome/Edge required; set CHROME_BIN to its executable')
}

async function resizeDeck(protocol, evaluate, selector, width, { releaseOnly = false } = {}) {
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
  const start = await evaluate(`(() => {
    const panel = document.querySelector(${JSON.stringify(selector)});
    const divider = panel.querySelector('[role=separator]').getBoundingClientRect();
    return { x: divider.x + divider.width / 2, y: divider.y + 80, width: panel.getBoundingClientRect().width };
  })()`)
  const end = start.x + start.width - width
  await protocol.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: start.x, y: start.y })
  if (releaseOnly) {
    // Register before pointerdown installs the resizer's window listener. Move the native mouse
    // normally, but omit that DOM move from the resizer; teleporting CDP mouseReleased across
    // an out-of-process iframe can lose pointerup before it reaches the page.
    await evaluate(
      `window.addEventListener('pointermove', event => event.stopImmediatePropagation(), {capture: true, once: true})`,
    )
  }
  await protocol.call('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: start.x,
    y: start.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  assert.equal(
    await evaluate(`document.querySelector('.deck-resize-overlay') !== null`),
    true,
    `Divider must capture drag at ${JSON.stringify(start)}`,
  )
  await evaluate(`new Promise(resolve=>requestAnimationFrame(resolve))`)
  assert.equal(
    await evaluate(
      `document.elementFromPoint(Math.max(1,Math.min(${end},innerWidth-1)),${start.y})?.classList.contains('deck-resize-overlay')`,
    ),
    true,
    'Overlay must cover slide iframe hit targets',
  )
  await protocol.call('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: end,
    y: start.y,
    button: 'left',
    buttons: 1,
  })
  await evaluate(`new Promise(resolve=>requestAnimationFrame(resolve))`)
  if (releaseOnly) {
    assert.equal(
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().width`),
      start.width,
      'Omitted move must not resize before pointerup',
    )
  }
  await protocol.call('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: end,
    y: start.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
  await eventually(
    () => evaluate(`document.querySelector('.deck-resize-overlay') === null`),
    `Resize overlay must be removed after dragging (${JSON.stringify({ start, end, releaseOnly })})`,
  )
  assert.equal(
    await evaluate(`document.body.classList.contains('deck-resizing')`),
    false,
    'Dragging must restore the cursor and iframe interaction',
  )
}

async function connect(url) {
  const socket = new WebSocket(url)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  let next = 0
  const pending = new Map()
  const listeners = new Set()
  socket.addEventListener('message', event => {
    const response = JSON.parse(String(event.data))
    const waiter = pending.get(response.id)
    if (!waiter) {
      for (const listener of listeners) listener(response)
      return
    }
    pending.delete(response.id)
    clearTimeout(waiter.timeout)
    if (response.error) waiter.reject(new Error('Browser protocol failed'))
    else waiter.resolve(response.result)
  })
  socket.addEventListener('close', () => {
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timeout)
      waiter.reject(new Error('Browser closed'))
    }
    pending.clear()
  })
  return {
    call(method, params = {}, sessionId) {
      return new Promise((resolve, reject) => {
        const id = ++next
        const timeout = setTimeout(() => {
          pending.delete(id)
          reject(new Error('Browser command timed out'))
        }, 10000)
        pending.set(id, { resolve, reject, timeout })
        socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
      })
    },
    onEvent(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    close: () => socket.close(),
  }
}

async function openBrowser(dir, width = 1600, height = 1000) {
  const profile = join(dir, 'chrome')
  const browser = spawn(
    await browserPath(),
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: 'ignore', windowsHide: true },
  )
  const port = await waitForBrowserPort(profile, browser)
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  const protocol = await connect(target.webSocketDebuggerUrl)
  await protocol.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const evaluate = async expression => {
    const result = await protocol.call('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    })
    if (result.exceptionDetails) throw new Error(`Browser script failed: ${JSON.stringify(result.exceptionDetails)}`)
    return result.result.value
  }
  const pageErrors = []
  const cspViolations = []
  protocol.onEvent(message => {
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails
      pageErrors.push(details.exception?.description ?? details.text ?? 'Uncaught exception')
    }
    if (message.method === 'Log.entryAdded') {
      const entry = message.params.entry
      if (entry.source === 'security' || /Content Security Policy/i.test(entry.text ?? ''))
        cspViolations.push(entry.text ?? entry.source)
    }
  })
  return { browser, protocol, evaluate, pageErrors, cspViolations }
}

async function closeBrowser(session) {
  if (!session) return
  await session.protocol.call('Browser.close').catch(() => {})
  session.protocol.close()
  if (session.browser.exitCode === null) session.browser.kill()
}

// A provider bootstrapped from configuration makes a model selectable without any request being sent.
const fixtureProvider = model => ({
  selection: { provider: 'fixture', model },
  connections: [{ id: 'fixture', protocol: 'chat-completions', baseUrl: 'http://127.0.0.1:1' }],
})

async function requestCount(app, sessionId) {
  return (
    await (
      await fetch(`${app.origin}/api/sessions/${sessionId}/requests`, {
        headers: { authorization: `Bearer ${app.token}` },
      })
    ).json()
  ).length
}

// B02: requests run through the OpenCode CLI; the fake CLI fixture stands in for it (never live-model evidence).
const fakeOpenCode = dir => ({
  executable: process.execPath,
  launcherArgs: [
    fileURLToPath(new URL('../fixtures/host/fake-opencode.mjs', import.meta.url)),
    join(dir, 'opencode.log'),
  ],
  version: 'fake-1.0.0',
})

test('chat and deck controls show one effective research choice and matching input guidance', {
  timeout: 45000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-intent-ui-'))
  let app, session
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  app = await startLocalWeb({ dataDir: join(dir, 'data'), openCode: fakeOpenCode(dir) })
  const created = await (
    await fetch(`${app.origin}/api/sessions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      body: '{}',
    })
  ).json()
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(() => evaluate(`!!document.querySelector('.workspace-page-title h1')`), 'Workspace page missing')
  assert.equal(await evaluate(`sessionStorage.getItem('deckagent-session')`), null)
  assert.equal(await evaluate(`document.querySelector('.workspace-page-title h1').textContent`), 'Default workspace')
  assert.equal(
    await evaluate(`document.querySelector('.composer textarea').placeholder`),
    'New chat in Default workspace',
  )
  await protocol.call('Page.navigate', { url: `${app.origin}/chats/${created.sessionId}#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.workspace-page-title h1') && !!document.querySelector('[data-choice="mode"]:not(:disabled)')`,
      ),
    'Conversation mode is not ready',
  )
  const mode = value => chooseOption(evaluate, 'mode', value)
  // The page moves its parts in with script animations; read the chip until two reads 100 ms apart agree.
  const modeTop = async () => {
    const read = () =>
      evaluate(`Math.round(document.querySelector('[data-choice="mode"]').getBoundingClientRect().top)`)
    let last = await read()
    for (let i = 0; i < 40; i++) {
      await delay(100)
      const next = await read()
      if (next === last) return next
      last = next
    }
    return last
  }
  // The serif title changes its height when its font loads; measure after the fonts are ready.
  await evaluate(`document.fonts.ready.then(() => true)`)
  const topInChat = await modeTop()
  await mode('deck')
  assert.equal(
    await evaluate(`document.querySelector('.composer textarea').placeholder`),
    'Describe the deck or answer the questions…',
  )
  assert.equal(
    await evaluate(`!!document.querySelector('.workspace-page-title')`),
    true,
    'Preparing a deck keeps the page of the workspace',
  )
  // Within 2 pixels: the line boxes round to whole pixels in another way when the placeholder changes.
  const topInDeck = await modeTop()
  assert.ok(
    Math.abs(topInDeck - topInChat) <= 2,
    `The chip of the mode does not move when the mode changes: ${topInChat} then ${topInDeck}`,
  )
  assert.equal(
    await evaluate(`!!document.querySelector('.deck-workflow[data-page] [aria-label="Open questions"]:not([hidden])')`),
    true,
    'The questions of the interview come below the composer on the page',
  )
  assert.equal(
    await evaluate(`!!document.querySelector('.workspace-recents:not([hidden])')`),
    false,
    'The recent chats give way to the interview',
  )
  await openComposerMenu(evaluate)
  assert.equal(
    await evaluate(`document.querySelector('.public-research-choice').checkVisibility()`),
    false,
    'The deck mode hides the research choice of a normal chat',
  )
  assert.equal(await evaluate(`document.querySelector('[data-menu-item="research"]').checkVisibility()`), true)
  assert.equal(
    await evaluate(`document.querySelector('[data-menu-item="research"] input').disabled`),
    true,
    'Unconfigured research must not look available in deck mode',
  )
  await closeMenu(evaluate)
  await mode('chat')
  assert.ok(Math.abs((await modeTop()) - topInChat) <= 2, 'The chip of the mode is back where it was')
  assert.equal(
    await evaluate(`!!document.querySelector('.workspace-recents')`),
    true,
    'The chat mode shows the recent chats again',
  )
  await openComposerMenu(evaluate)
  assert.equal(await evaluate(`document.querySelector('.public-research-choice').checkVisibility()`), true)
  assert.equal(
    await evaluate(`document.querySelector('[data-menu-item="research"]').checkVisibility()`),
    false,
    'The chat mode hides the research choice of a deck',
  )
  assert.equal(await evaluate(`document.querySelector('[data-menu-item="research-setup"]').textContent`), 'Set up')
  assert.equal(
    await evaluate(`!!document.querySelector('[data-menu-item="sources"]')`),
    false,
    'No found sources without a key',
  )
  await closeMenu(evaluate)
  assert.equal(
    await evaluate(`document.querySelector('.public-research-choice').checked`),
    false,
    'Changing mode must not grant generic Chat research',
  )
  assert.equal(
    await evaluate(`document.querySelector('.composer textarea').placeholder`),
    'New chat in Default workspace',
  )
})

test('research row of the plus menu keeps its name on one line and stays clickable on desktop and mobile without sending a request', {
  timeout: 45000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-research-control-'))
  let app, session
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    researchAccess: {
      key: 'local-research-fixture',
      fetch: async () =>
        Response.json({
          key: { usage: 0, limit: null },
          account: { current_plan: 'Researcher', plan_usage: 0, plan_limit: 1000, paygo_usage: 0, paygo_limit: null },
        }),
    },
  })
  session = await openBrowser(dir, 900, 800)
  const { protocol, evaluate } = session
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () => evaluate(`!!document.querySelector('.workspace-page-title h1')`),
    'Chat is not ready for research selection',
  )
  await eventually(
    () => evaluate(`!!document.querySelector('.public-research-choice:not(:disabled)')`),
    'Research control not ready',
  )
  for (const width of [900, 390]) {
    await protocol.call('Emulation.setDeviceMetricsOverride', {
      width,
      height: 800,
      deviceScaleFactor: 1,
      mobile: width === 390,
    })
    // A resize closes an open menu, so the menu opens only after the new window size settles.
    await eventually(() => evaluate(`innerWidth === ${width}`), `The window did not become ${width}px wide`)
    await delay(300)
    await openComposerMenu(evaluate)
    const geometry = await evaluate(`(() => {
      const input=document.querySelector('.public-research-choice');const row=input.closest('label');
      const name=document.getElementById(input.getAttribute('aria-labelledby')).getBoundingClientRect();
      const box=row.getBoundingClientRect();const menu=document.querySelector('[data-composer-menu]').getBoundingClientRect();
      return { name: name.height, row: box.height, rowLeft: box.left, rowRight: box.right, menuLeft: menu.left, menuRight: menu.right, width: innerWidth };
    })()`)
    assert.ok(
      geometry.name <= 20 &&
        geometry.row >= 40 &&
        geometry.rowLeft >= geometry.menuLeft &&
        geometry.rowRight <= geometry.menuRight &&
        geometry.menuLeft >= 0 &&
        geometry.menuRight <= geometry.width,
      `The research row keeps its name on one line inside the window at ${width}px: ${JSON.stringify(geometry)}`,
    )
    await closeMenu(evaluate)
    assert.equal(
      await evaluate(
        `document.querySelector('.composer').scrollWidth<=document.querySelector('.composer').clientWidth`,
      ),
      true,
    )
  }
  assert.deepEqual(
    await evaluate(`(() => {
    const input=document.querySelector('.public-research-choice');const label=input.closest('label');label.click();
    return { checked:input.checked,disabled:input.disabled,associated:label.control===input };
  })()`),
    { checked: true, disabled: false, associated: true },
  )
  assert.equal(await evaluate(`sessionStorage.getItem('deckagent-session')`), null)
  assert.deepEqual(
    await (await fetch(`${app.origin}/api/sessions`, { headers: { authorization: `Bearer ${app.token}` } })).json(),
    [],
    'Choosing a research control must not create a chat or start a request',
  )
  const created = await (
    await fetch(`${app.origin}/api/sessions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      body: '{}',
    })
  ).json()
  await protocol.call('Page.navigate', { url: `${app.origin}/chats/${created.sessionId}#token=${app.token}` })
  await eventually(
    () => evaluate(`!!document.querySelector('.public-research-choice:not(:disabled)')`),
    'Research control not ready in the chat',
  )
  await evaluate(`(() => {
    const input=document.querySelector('.public-research-choice');
    if (!input.checked) input.closest('label').click();
    return input.checked;
  })()`)
  await openComposerMenu(evaluate)
  await evaluate(`document.querySelector('[data-menu-item="sources"]').click(); true`)
  assert.equal(await evaluate(`document.querySelector('.research-dialog').open`), true)
  assert.equal(
    await evaluate(`document.querySelector('.public-research-choice').checked`),
    true,
    'Opening service information must not toggle the research choice',
  )
})

test('Outline review names its exact target, hides resolved interview questions and selects revision explicitly', {
  timeout: 45000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-review-ui-'))
  let app, session
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const database = join(dir, 'data', 'db')
  const chats = openSessionStore(join(database, 'sessions.sqlite'))
  await chats.bind('review-controls', { provider: 'fixture', model: 'review' })
  await chats.append('review-controls', [
    { role: 'user', content: 'Create an Outline' },
    { role: 'assistant', content: 'First version' },
    { role: 'user', content: 'Revise the introduction' },
    {
      role: 'assistant',
      content:
        '# Outline updated\n\n**Two tasks**\n\n- Read the document\n- See [source](https://example.com/source)\n\n```html\n<script>window.__unsafeMessage=true</script>\n```\n\n<img src=x onerror="window.__unsafeMessage=true">\n\n[Do not open](javascript:alert(1))\n\n![Image](https://example.com/image.png)',
    },
  ])
  chats.close()
  const decks = new DeckStore(join(database, 'decks.sqlite'), { legacyHtmlPolicy: validateLegacySlideHtml })
  const b = decks.saveBrief('review-controls', {
    expectedVersion: 0,
    draft: {
      ...brief(),
      purpose: 'Explain',
      proposedSlideCount: 1,
      answers: [{ topic: 'images', value: 'None' }],
      sources: { material: false, modelKnowledge: true, publicResearch: false, refs: [] },
    },
  })
  const draft = {
    overview: 'Review the plan',
    revisionSuggestions: [],
    slides: [
      {
        title: 'Introduction',
        content: 'Explain the purpose',
        blocks: [{ kind: 'bullets', items: ['Explain the purpose'] }],
        sources: [],
      },
    ],
  }
  const first = decks.proposeBoundOutline('review-controls', {
    requestId: 'review-first',
    responseIndex: 1,
    expectedOutline: null,
    expectedBrief: { briefId: b.briefId, version: b.version },
    draft,
  })
  const current = decks.proposeBoundOutline('review-controls', {
    requestId: 'review-second',
    responseIndex: 3,
    expectedOutline: { outlineId: first.outlineId, version: first.version },
    expectedBrief: { briefId: b.briefId, version: b.version },
    draft: { ...draft, overview: 'Updated plan' },
  })
  decks.close()
  app = await startLocalWeb({ dataDir: join(dir, 'data'), ...fixtureProvider('review'), openCode: fakeOpenCode(dir) })
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () => evaluate(`!!document.querySelector('[data-session-id="review-controls"]:not(:disabled)')`),
    'Chat navigation not ready',
  )
  await evaluate(`document.querySelector('[data-session-id="review-controls"]').click(); true`)
  await eventually(
    () => evaluate(`!!document.querySelector('.outline-proposal[data-status=current]')`),
    'Outline missing',
  )
  assert.equal(
    await evaluate(`document.querySelectorAll('.message.assistant h2').length`),
    1,
    'Assistant headings and lists should be readable rather than literal Markdown',
  )
  assert.equal(await evaluate(`document.querySelector('.message.assistant strong')?.textContent`), 'Two tasks')
  assert.equal(await evaluate(`document.querySelector('.message.assistant a')?.href`), 'https://example.com/source')
  assert.equal(
    await evaluate(`document.querySelectorAll('.message.assistant a').length`),
    1,
    'Image syntax must remain literal text',
  )
  assert.equal(
    await evaluate(
      `document.querySelectorAll('.message.assistant script,.message.assistant img,.message.assistant a[href^="javascript:"]').length`,
    ),
    0,
  )
  assert.equal(await evaluate(`window.__unsafeMessage===undefined`), true)
  assert.equal(
    await evaluate(
      `document.querySelector('.outline-dock').textContent.includes('Outline v${current.version} - 1 slide - Brief v${b.version}')`,
    ),
    true,
  )
  assert.equal(await evaluate(`document.querySelector('.outline-dock').dataset.outlineId`), current.outlineId)
  assert.equal(await evaluate(`document.querySelector('.deck-workflow [aria-label="Open questions"]').hidden`), true)
  assert.equal(
    await evaluate(
      `document.querySelector('.outline-proposal[data-status=current] [aria-label="Planned content"]').textContent.split('Explain the purpose').length-1`,
    ),
    1,
    'Structured content must not repeat the same legacy content paragraph',
  )
  await chooseInMenu(evaluate, 'action', 'question')
  await evaluate(`{
    const input=document.querySelector('.composer textarea');input.value='Keep this draft';input.dispatchEvent(new Event('input'));
    [...document.querySelectorAll('.outline-dock button')].find(b=>b.textContent==='Ask for outline changes').click();
  } true`)
  assert.equal(
    await evaluate(`document.querySelector('[data-menu-item="action"]').getAttribute('aria-label')`),
    'Outline request type: Revise',
  )
  assert.equal(await evaluate(`document.querySelector('.composer textarea').value`), 'Keep this draft')
  assert.equal(await evaluate(`document.activeElement===document.querySelector('.composer textarea')`), true)
  await protocol.call('Page.reload')
  await eventually(
    () => evaluate(`document.querySelector('.outline-dock')?.dataset.outlineId===${JSON.stringify(current.outlineId)}`),
    'Reload lost the current target',
  )
})

test('Create deck UI collects missing answers, revises, confirms once, previews and reopens published slides', {
  timeout: 90000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deck-workflow-ui-'))
  let app, session
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const draft = {
    ...brief(),
    purpose: 'Explain',
    proposedSlideCount: 3,
    answers: [{ topic: 'images', value: 'None' }],
    sources: { material: false, modelKnowledge: true, publicResearch: false, refs: [] },
  }
  const incomplete = { ...draft, requestedFormat: 'HTML', themeOverrides: null }
  delete incomplete.purpose
  const log = join(dir, 'opencode.log')
  await writeFile(`${log}.workflow.json`, JSON.stringify({ brief: incomplete, repairBrief: true }))
  await writeFile(`${log}.generation.json`, '{}')
  app = await startLocalWeb({ dataDir: join(dir, 'data'), ...fixtureProvider('workflow'), openCode: fakeOpenCode(dir) })
  const created = await (
    await fetch(`${app.origin}/api/sessions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ selection: { provider: 'fixture', model: 'workflow' } }),
    })
  ).json()
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () =>
      evaluate(`!!document.querySelector('.chat-navigation [data-session-id="${created.sessionId}"]:not(:disabled)')`),
    'Deck chat missing',
  )
  await chooseChat(evaluate, created.sessionId)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.composer textarea') && !document.querySelector('[aria-label="Select model"]').disabled`,
      ),
    'Composer missing',
  )
  await evaluate(`document.querySelector('[aria-label="Select model"]').click(); true`)
  await eventually(
    () =>
      evaluate(`!!document.querySelector('[data-provider-group="fixture"] button[title="workflow"]:not(:disabled)')`),
    'Model missing',
  )
  await evaluate(`document.querySelector('[data-provider-group="fixture"] button[title="workflow"]').click(); true`)
  await eventually(() => evaluate(`!document.querySelector('.send-action').disabled`), 'Model not ready').catch(
    async error => {
      throw new Error(`${error.message}: ${await evaluate('document.body.innerText')}`)
    },
  )
  await chooseOption(evaluate, 'mode', 'deck')
  await toggleMenuItem(evaluate, 'knowledge')
  const send = async text => {
    await evaluate(
      `{const ta=document.querySelector('.composer textarea');ta.value=${JSON.stringify(text)};ta.dispatchEvent(new Event('input'));document.querySelector('.composer').requestSubmit()} true`,
    )
    await eventually(
      () =>
        evaluate(
          `document.querySelector('.composer textarea').value==='' && document.querySelector('.stop-action').hidden && !document.querySelector('.send-action').disabled`,
        ),
      'Request did not finish',
    )
  }
  await send('Create an introduction [workflow]')
  await eventually(
    () => evaluate(`document.querySelector('.deck-workflow').textContent.includes('after the presentation')`),
    'Missing interview questions',
  )
  assert.equal(await evaluate(`document.querySelectorAll('.outline-proposal').length`), 0)
  assert.equal(
    await evaluate(`document.querySelectorAll('.outline-dock button').length`),
    0,
    'Incomplete Brief must not offer confirmation',
  )
  await writeFile(`${log}.workflow.json`, JSON.stringify({ briefAttempts: [incomplete, incomplete, incomplete] }))
  await send('Keep the current request [workflow]')
  await eventually(
    () =>
      evaluate(
        `[...document.querySelectorAll('.request-state')].some(node=>node.textContent.includes('A valid Brief was not prepared'))`,
      ),
    'Brief repair exhaustion must have specific feedback',
  )
  assert.equal(await evaluate(`document.querySelectorAll('.outline-proposal').length`), 0)
  const plan = {
    overview: 'Three slides',
    revisionSuggestions: ['Clarify next steps'],
    slides: ['Purpose', 'Approach', 'Next steps'].map(title => ({
      title,
      content: 'Explain',
      blocks: [{ kind: 'bullets', items: ['Explain'] }],
      sources: [],
    })),
  }
  await writeFile(`${log}.workflow.json`, JSON.stringify({ brief: draft, outline: plan }))
  await send('Explain for beginners [workflow]')
  await eventually(
    () => evaluate(`!!document.querySelector('.outline-proposal[data-status=current]')`),
    'Outline not shown',
  )
  assert.equal(
    await evaluate(
      `[...document.querySelectorAll('.outline-actions button')].some(b=>b.textContent==='Cancel the outline')`,
    ),
    false,
  )
  const old = await evaluate(`document.querySelector('.outline-proposal[data-status=current]').dataset.outlineId`)
  await chooseInMenu(evaluate, 'action', 'question')
  await send('Why divide this into three sections? [workflow]')
  assert.equal(
    await evaluate(`document.querySelector('.outline-proposal[data-status=current]').dataset.outlineId`),
    old,
    'A pure question must keep the proposal',
  )
  await chooseInMenu(evaluate, 'action', 'revise')
  await writeFile(
    `${log}.workflow.json`,
    JSON.stringify({ brief: draft, outline: { ...plan, overview: 'Revised three slides' } }),
  )
  await send('Agree but revise the introduction [workflow]')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.outline-proposal[data-status=current]')?.dataset.outlineId !== ${JSON.stringify(old)}`,
      ),
    'Revision not shown',
  )
  assert.equal(
    await evaluate(`document.querySelector('[data-outline-id="${old}"] .outline-actions button')?.disabled ?? true`),
    true,
    'A superseded proposal cannot be confirmed',
  )
  assert.equal(
    await evaluate(`document.querySelector('.published-deck-sidebar iframe')?.hasAttribute('srcdoc') ?? false`),
    false,
  )
  // A mixed unsent draft cannot be silently discarded by confirmation.
  await evaluate(
    `{const ta=document.querySelector('.composer textarea');ta.value='Add one more slide';ta.dispatchEvent(new Event('input'));[...document.querySelectorAll('.outline-dock button')].find(b=>b.textContent.includes('Confirm')).click()} true`,
  )
  assert.equal(await evaluate(`document.querySelector('.request-status').textContent.includes('did not send')`), true)
  await evaluate(
    `{const original=window.fetch;window.__lostConfirmation=false;window.fetch=async(...args)=>{const response=await original(...args);if(String(args[0]).endsWith('/deck/confirm')&&!window.__lostConfirmation){window.__lostConfirmation=true;throw new TypeError('Simulated lost confirmation response')}return response}} true`,
  )
  await evaluate(
    `{const ta=document.querySelector('.composer textarea');ta.value='';ta.dispatchEvent(new Event('input'));const confirm=[...document.querySelectorAll('.outline-dock button')].find(b=>b.textContent.includes('Confirm'));confirm.click();confirm.click()} true`,
  )
  await eventually(
    () => evaluate(`document.querySelector('.deck-progress')?.textContent.includes('3/3')`),
    'Full deck not published',
  )
  assert.equal(
    await evaluate(`window.__lostConfirmation`),
    true,
    'The saved generation must remain discoverable after a lost confirmation response',
  )
  await eventually(
    () => evaluate(`!!document.querySelector('.published-deck-sidebar iframe[srcdoc]')`),
    'Preview missing',
  )
  assert.equal(await evaluate(`document.querySelector('.published-deck-sidebar iframe').getAttribute('sandbox')`), '')
  await protocol.call('Page.reload')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.deck-progress')?.textContent.includes('3/3') && document.querySelector('.deck-workflow').textContent.includes('The Brief is locked')`,
      ),
    'Reload lost confirmed output',
  )
  const savedChat = await evaluate(`sessionStorage.getItem('deckagent-session')`)
  await app.close()
  app = await startLocalWeb({ dataDir: join(dir, 'data'), ...fixtureProvider('workflow'), openCode: fakeOpenCode(dir) })
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.chat-navigation nav button[data-session-id="${savedChat}"]:not(:disabled)')`,
      ),
    'History missing after restart',
  )
  await evaluate(`document.querySelector('.chat-navigation nav button[data-session-id="${savedChat}"]').click(); true`)
  await eventually(
    () => evaluate(`document.querySelector('.deck-progress')?.textContent.includes('3/3')`),
    'Restart lost output',
  )
  const runs = (await readFile(log, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map(JSON.parse)
    .filter(r => r.command === 'run')
  assert.equal(
    runs.length,
    6,
    'The explicit failed Brief request is counted; duplicate confirmation, restart and reload must not replay generation',
  )
  await writeFile(`${log}.generation.json`, JSON.stringify({ stopAfterFirst: true }))
  const secondChat = await (
    await fetch(`${app.origin}/api/sessions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ selection: { provider: 'fixture', model: 'workflow' } }),
    })
  ).json()
  await protocol.call('Page.navigate', { url: `${app.origin}/chats/${secondChat.sessionId}#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.send-action') && !document.querySelector('.send-action').disabled && !document.querySelector('.outline-proposal[data-status=current]')`,
      ),
    'New chat not ready',
  )
  await chooseOption(evaluate, 'mode', 'deck')
  await toggleMenuItem(evaluate, 'knowledge')
  await send('Create a new deck [workflow]')
  await eventually(
    () => evaluate(`!!document.querySelector('.outline-proposal[data-status=current]')`),
    'Second Outline not shown',
    {
      describe: () =>
        evaluate(
          `({text:document.querySelector('.messages')?.innerText.slice(-3500),draft:document.querySelector('.composer textarea').value,stop:document.querySelector('.stop-action').hidden})`,
        ),
    },
  )
  await evaluate(
    `[...document.querySelectorAll('.outline-dock button')].find(b=>b.textContent.includes('Confirm')).click(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.deck-progress')?.textContent.includes('1/3') && !document.querySelector('.stop-action').hidden`,
      ),
    'Partial published slide missing',
  )
  await evaluate(`document.querySelector('.stop-action').click(); true`)
  await eventually(
    () => evaluate(`document.querySelector('.deck-progress')?.textContent.includes('Not complete')`),
    'Stopped deck not marked incomplete',
  )
  await protocol.call('Page.reload')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.deck-progress')?.textContent.includes('1/3') && document.querySelector('.deck-progress')?.textContent.includes('Not complete')`,
      ),
    'Reload lost the last published slide after Stop',
  )
  await writeFile(`${log}.generation.json`, '{}')
  await eventually(
    () =>
      evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent==='Continue the deck' && !b.disabled)`),
    'Incomplete deck does not offer explicit continuation',
  )
  await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Continue the deck').click(); true`)
  try {
    await eventually(
      () =>
        evaluate(
          `document.querySelector('.deck-progress')?.textContent.includes('3/3') && document.querySelector('.stop-action').hidden`,
        ),
      'Explicit continuation did not finish the remaining slides',
    )
  } catch (error) {
    throw new Error(
      `${error.message}: ${await evaluate(`JSON.stringify({status:document.querySelector('.request-status')?.textContent,progress:document.querySelector('.deck-progress')?.textContent})`)}`,
      { cause: error },
    )
  }
})

async function modelsEndpoint() {
  const server = createServer((req, res) => {
    if (req.url === '/v1/models')
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"data":[{"id":"wizard-model"}]}')
    else res.writeHead(404).end()
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    close: () =>
      new Promise(resolve => {
        server.closeAllConnections()
        server.close(resolve)
      }),
  }
}

test('web-image Outline completion clears request controls and history reopens after reload and Chat switching', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'web-outline-history-ui-'))
  let app, session
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const log = join(dir, 'opencode.log')
  const draft = {
    ...brief(),
    template: { id: 'html-basic', version: 2 },
    proposedSlideCount: 1,
    purpose: 'Explain',
    answers: [{ topic: 'images', value: 'Web illustration' }],
    sources: { material: false, modelKnowledge: true, publicResearch: false, refs: [] },
    images: { mode: 'public-research', provider: 'commons', attachmentIds: [], unmetRequirements: [] },
  }
  const plan = {
    overview: 'Forest overview',
    revisionSuggestions: [],
    slides: [
      {
        title: 'Forest',
        content: 'Explain',
        sources: [],
        blocks: [
          { kind: 'web-image', query: 'forest ecosystem', required: true },
          { kind: 'bullets', items: ['Explain'] },
        ],
      },
    ],
  }
  await writeFile(`${log}.workflow.json`, JSON.stringify({ brief: draft, outline: plan, selectImages: true }))
  let unknownLicence = false
  const png = await readFile(new URL('../fixtures/host/attachments/sample.png', import.meta.url))
  app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    ...fixtureProvider('workflow'),
    openCode: fakeOpenCode(dir),
    imageAccess: {
      fetch: async url =>
        String(url).includes('/w/api.php?')
          ? Response.json({
              query: {
                pages: [
                  {
                    title: 'Forest ecosystem',
                    imageinfo: [
                      {
                        thumburl: 'https://upload.wikimedia.org/wikipedia/commons/forest.png',
                        descriptionurl: 'https://commons.wikimedia.org/wiki/File:Forest.png',
                        extmetadata: {
                          Artist: { value: 'Forest photographer' },
                          LicenseShortName: { value: unknownLicence ? '' : 'CC BY 4.0' },
                          LicenseUrl: { value: unknownLicence ? '' : 'https://creativecommons.org/licenses/by/4.0/' },
                          ImageDescription: { value: 'A forest ecosystem with trees' },
                        },
                      },
                    ],
                  },
                ],
              },
            })
          : new Response(png, { headers: { 'content-type': 'image/png' } }),
    },
  })
  const create = async () =>
    (
      await (
        await fetch(`${app.origin}/api/sessions`, {
          method: 'POST',
          headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ selection: { provider: 'fixture', model: 'workflow' } }),
        })
      ).json()
    ).sessionId
  const other = await create(),
    target = await create()
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  await protocol.call('Page.navigate', { url: `${app.origin}/chats/${target}#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.workspace-page-title h1') && !document.querySelector('[data-choice="mode"]').disabled`,
      ),
    'Deck mode not ready',
  )
  await evaluate(
    `window.__originalOutlineFetch=window.fetch.bind(window);window.__outlineFaultSeen=false;window.fetch=async (...args)=>{const url=String(args[0]);if(url.endsWith('/outline')){const requests=await (await window.__originalOutlineFetch(url.replace(/\\/outline$/,'/requests'),args[1])).json();if(requests.some(r=>r.status==='completed')){window.__outlineFaultSeen=true;throw new Error('fixture Outline refresh unavailable')}}return window.__originalOutlineFetch(...args)};true`,
  )
  await chooseOption(evaluate, 'mode', 'deck')
  await toggleMenuItem(evaluate, 'knowledge')
  await chooseInMenu(evaluate, 'images', 'commons')
  await evaluate(
    `{ const input=document.querySelector('.composer textarea');input.value='Create the forest deck [workflow]';input.dispatchEvent(new Event('input'));document.querySelector('.composer').requestSubmit(); } true`,
  )
  await eventually(
    () => evaluate(`document.querySelector('.stop-action').hidden && !document.querySelector('.send-action').disabled`),
    'Completed request left composer active',
  )
  await eventually(
    () => evaluate('window.__outlineFaultSeen === true'),
    'The post-completion Outline failure must be exercised',
  )
  await evaluate(
    `window.fetch=window.__originalOutlineFetch;[...document.querySelectorAll('button')].find(b=>b.textContent==='Connect again / read history').click();true`,
  )
  await eventually(
    () => evaluate(`!!document.querySelector('.outline-proposal[data-status=current]')`),
    'Saved web-image Outline not shown',
  )
  await evaluate(`document.querySelector('.planned-slide').open=true;true`)
  await eventually(
    () => evaluate(`document.querySelector('.outline-image-review img')?.naturalWidth > 0`),
    'Prepared image thumbnail missing',
  )
  assert.equal(await evaluate(`document.querySelector('.outline-image-review img').src.startsWith('blob:')`), true)
  assert.equal(
    await evaluate(`document.querySelector('.outline-image-review a').href`),
    'https://commons.wikimedia.org/wiki/File:Forest.png',
  )
  assert.equal(await requestCount(app, target), 1)
  await protocol.call('Page.reload')
  await eventually(
    () => evaluate(`document.querySelector('.outline-proposal[data-status=current]')?.textContent.includes('Forest')`),
    'Reload lost web-image Outline',
  )
  await chooseChat(evaluate, other)
  await chooseChat(evaluate, target)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.messages')?.textContent.includes('Create the forest deck') && !!document.querySelector('.outline-proposal[data-status=current]')`,
      ),
    'Chat history did not reopen',
  )
  assert.equal(await requestCount(app, target), 1, 'Opening history must not replay the model request')
  await evaluate(`document.querySelector('.planned-slide').open=true;true`)
  await eventually(
    () => evaluate(`document.querySelector('.outline-image-review img')?.naturalWidth > 0`),
    'Reopened thumbnail missing',
  )
  await evaluate(
    `document.querySelector('.composer textarea').value='Keep this draft';document.querySelector('.outline-image-review button').click();true`,
  )
  assert.equal(await evaluate(`document.querySelector('.composer textarea').value.startsWith('Keep this draft')`), true)
  assert.equal(await evaluate(`document.querySelector('.composer textarea').value.includes('replace:true')`), true)
  assert.equal(await requestCount(app, target), 1, 'Replace prepares a review request, never sends it silently')
  unknownLicence = true
  const unresolved = structuredClone(plan)
  unresolved.slides[0].blocks[0].query = 'another forest ecosystem'
  await writeFile(`${log}.workflow.json`, JSON.stringify({ brief: draft, outline: unresolved, selectImages: true }))
  await evaluate(
    `{const input=document.querySelector('.composer textarea');input.value='Find another image [workflow]';input.dispatchEvent(new Event('input'));}true`,
  )
  await eventually(
    () => evaluate(`!document.querySelector('.send-action').disabled`),
    'Image revision is not ready to send',
  )
  await evaluate(`document.querySelector('.composer').requestSubmit();true`)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.outline-proposal[data-status=current] .outline-status')?.textContent.includes('1') && document.querySelector('.stop-action').hidden`,
      ),
    'Missing-image status not visible',
    {
      describe: () =>
        evaluate(
          `({text:document.querySelector('.messages')?.innerText.slice(-3500),status:document.querySelector('.outline-proposal[data-status=current] .outline-status')?.textContent,draft:document.querySelector('.composer textarea').value,stop:document.querySelector('.stop-action').hidden})`,
        ),
    },
  )
  assert.equal(await evaluate(`document.querySelector('.outline-actions button').disabled`), true)
  assert.equal(
    await evaluate(
      `document.querySelector('.outline-proposal[data-status=current] .outline-status').textContent.includes('not ready')`,
    ),
    true,
  )
  unknownLicence = false
  await writeFile(`${log}.workflow.json`, JSON.stringify({ resumeImages: true }))
  await evaluate(
    `{const input=document.querySelector('.composer textarea');input.value='Complete the missing images [workflow]';input.dispatchEvent(new Event('input'));document.querySelector('.composer').requestSubmit();}true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.outline-proposal[data-status=current] .outline-status')?.textContent.includes('waiting for your confirmation') && document.querySelector('.stop-action').hidden`,
      ),
    'Resumed image progress is not ready for confirmation',
  )
  assert.equal(await requestCount(app, target), 3)
  assert.equal(await evaluate(`document.querySelector('.outline-actions button').disabled`), false)
  await protocol.call('Page.reload')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.outline-proposal[data-status=current] .outline-status')?.textContent.includes('waiting for your confirmation')`,
      ),
    'Reload lost the resumed image progress',
  )
  assert.equal(await requestCount(app, target), 3, 'Reload does not replay image continuation')
})

test('saving a Custom API model ID from the input makes it available without a separate Add click', {
  timeout: 45000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-custom-provider-'))
  const endpoint = await modelsEndpoint()
  let app, session
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await endpoint.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  app = await startLocalWeb({ dataDir: join(dir, 'data'), openCode: fakeOpenCode(dir) })
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.workspace-page-title') && document.querySelector('[aria-label="Select model"]')?.disabled === false`,
      ),
    'Chat is not ready',
  )
  assert.equal(await evaluate(`sessionStorage.getItem('deckagent-session')`), null)
  await evaluate(
    `document.querySelector('[aria-label="Select model"]').click();document.querySelector('[aria-label="Add provider"]').click(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `location.pathname === '/settings/models' && !!document.querySelector('.settings-dialog[open] :is(.settings-start, .settings-form)')`,
      ),
    'Settings dialog missing',
  )
  await evaluate(
    `document.querySelector('.settings-start') && [...document.querySelectorAll('.settings-choice')].find(button => button.textContent.startsWith('Custom model API')).click(); true`,
  )
  await eventually(() => evaluate(`!!document.querySelector('[aria-label="Provider ID"]')`), 'Provider form missing')
  const setField = async (label, value, textarea = false) =>
    evaluate(`{
    const input = document.querySelector('[aria-label="' + ${JSON.stringify(label)} + '"]');
    Object.getOwnPropertyDescriptor(${textarea ? 'HTMLTextAreaElement' : 'HTMLInputElement'}.prototype, 'value').set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', {bubbles: true}));
  } true`)
  await setField('Provider ID', 'River AI')
  assert.equal(
    await evaluate(`document.querySelector('[aria-label="Provider ID"]').validity.patternMismatch`),
    true,
    'A display name with spaces must not be accepted as a provider URL identity',
  )
  await setField('Provider ID', 'custom-fixture')
  await setField('Display name', 'Custom fixture')
  await setField('Base URL', endpoint.baseUrl)
  await setField('Model ID', 'wizard-model')
  await evaluate(`document.querySelector('.settings-dialog form').requestSubmit();true`)
  await eventually(
    () => evaluate(`document.querySelector('.settings-dialog[open] [role=status]')?.textContent.includes('is saved')`),
    'Model save did not finish',
  )
  await protocol.call('Page.reload')
  await eventually(
    () =>
      evaluate(
        `location.pathname === '/settings/models' && document.querySelector('.settings-dialog nav[aria-label="Model settings"]')?.textContent.includes('Custom fixture')`,
      ),
    'Settings reload lost authentication or the saved provider',
    {
      describe: () =>
        evaluate(
          `({path:location.pathname,hasToken:location.hash.startsWith('#token='),text:document.body.innerText.slice(0,400)})`,
        ),
    },
  )
  await protocol.call('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 600,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await eventually(
    () => evaluate(`document.querySelector('.settings-dialog').getBoundingClientRect().width === innerWidth`),
    'Mobile Settings must fill the screen',
  )
  assert.equal(
    await evaluate(`getComputedStyle(document.querySelector('.settings-nav')).flexDirection`),
    'row',
    'Mobile Settings must show the providers as one strip',
  )
  assert.equal(
    await evaluate(
      `document.querySelector('.settings-scroll').scrollHeight > document.querySelector('.settings-scroll').clientHeight`,
    ),
    true,
    'Mobile Settings must scroll inside the dialog',
  )
  assert.equal(
    await evaluate(
      `document.querySelector('.settings-footer [type=submit]').getBoundingClientRect().bottom <= innerHeight`,
    ),
    true,
    'Mobile Settings must keep Save on the screen',
  )
  await protocol.call('Emulation.setDeviceMetricsOverride', {
    width: 1600,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await evaluate(`document.querySelector('[aria-label="Back to chat"]').click();true`)
  await eventually(
    () => evaluate(`document.querySelector('[aria-label="Select model"]')?.disabled === false`),
    'Chat not ready after Settings',
  )
  await evaluate(`document.querySelector('[aria-label="Select model"]').click();true`)
  await eventually(
    () => evaluate(`!!document.querySelector('[data-provider-group="custom-fixture"]')`),
    'Saved provider is missing',
  )
  assert.match(
    await evaluate(`document.querySelector('[data-provider-group="custom-fixture"]').textContent`),
    /Custom fixture/,
    'Saved provider display name is missing',
  )
  assert.equal(
    await evaluate(`!!document.querySelector('[data-provider-group="custom-fixture"] button[title="wizard-model"]')`),
    true,
    'Saved model is missing',
  )
  assert.equal(
    await evaluate(`sessionStorage.getItem('deckagent-session')`),
    null,
    'Adding a model must not create or choose a chat automatically',
  )
})

test('interactive composer: model choice, Send, live reply and Stop survive a reload; drafts stay per chat', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-interactive-'))
  let app, session
  const endpoint = await modelsEndpoint()
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await endpoint.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    ...fixtureProvider('interactive'),
    openCode: fakeOpenCode(dir),
  })
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.workspace-page-title') && !!document.querySelector('[aria-label="Select model"]')`,
      ),
    'Workspace page missing',
  )
  const send = `document.querySelector('.composer [aria-label="Send request"]')`
  const note = `document.querySelector('.requests-unavailable')`
  assert.equal(
    await evaluate(`sessionStorage.getItem('deckagent-session')`),
    null,
    'Opening the app must not create a chat before a real action',
  )
  assert.equal(
    await evaluate(`${send}.getAttribute('aria-disabled')`),
    'true',
    'Send is unavailable while the unsent page is empty',
  )
  assert.equal(
    await evaluate(`!!document.querySelector('[aria-label="Select model"]')`),
    true,
    'The composer must offer the provider/model popover',
  )
  await eventually(
    () => evaluate(`document.querySelector('[aria-label="Select model"]')?.disabled === false`),
    'Chat not ready for model selection',
  )
  await evaluate(`document.querySelector('[aria-label="Select model"]').click(); true`)
  await eventually(
    () => evaluate(`!!document.querySelector('[data-provider-group="fixture"] button[title="interactive"]')`),
    'Model popover empty',
  )
  await evaluate(`document.querySelector('[data-provider-group="fixture"] button[title="interactive"]').click(); true`)
  await eventually(
    () => evaluate(`document.querySelector('[aria-label="Select model"]')?.textContent.includes('interactive')`),
    'Selection not saved',
  )
  assert.equal(
    await evaluate(`sessionStorage.getItem('deckagent-session')`),
    null,
    'Selecting a model must not create a chat',
  )
  assert.deepEqual(
    await (await fetch(`${app.origin}/api/sessions`, { headers: { authorization: `Bearer ${app.token}` } })).json(),
    [],
    'Selecting a model must not start work',
  )
  await eventually(
    () => evaluate(`!${send}.disabled && !${note}.checkVisibility()`),
    'Send not offered after choosing a model',
  )
  // Send with Enter: the first send creates the chat, then the reply, activity and finished state appear.
  await evaluate(
    `{const ta=document.querySelector('.composer textarea'); ta.value='Xin chào'; ta.dispatchEvent(new Event('input')); ta.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))} true`,
  )
  await eventually(
    () =>
      evaluate(
        `[...document.querySelectorAll('.message.assistant')].some(n=>n.textContent.includes('Echo 1: Xin chào'))`,
      ),
    'Reply not shown',
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.request-record[data-status=completed] .request-state')?.textContent.startsWith('Done')`,
      ),
    'Completed state not shown',
  )
  let chatId
  await eventually(async () => {
    chatId = await evaluate(`sessionStorage.getItem('deckagent-session')`)
    return typeof chatId === 'string' && chatId.length > 0
  }, 'The first send did not create and open a chat')
  assert.equal(await evaluate(`document.querySelector('[data-activity-id="model-1"]')?.dataset.status`), 'completed')
  assert.equal(await evaluate(`document.querySelector('[data-activity-id="model-1"]')?.dataset.category`), 'model')
  assert.equal(
    await evaluate(`document.querySelector('[data-activity-id="model-1"]')?.textContent.includes('Model')`),
    true,
  )
  assert.equal(
    await evaluate(`document.querySelector('.composer textarea').value`),
    '',
    'An accepted request empties the composer',
  )
  assert.equal(await requestCount(app, chatId), 1)
  // A request that hangs: live text shows, a reload does not stop it, Stop does at once.
  await evaluate(
    `{const ta=document.querySelector('.composer textarea'); ta.value='Wait [hang]'; ta.dispatchEvent(new Event('input')); document.querySelector('.composer').requestSubmit()} true`,
  )
  await eventually(
    () => evaluate(`document.querySelector('.request-live-reply')?.textContent === 'Partial answer before Stop'`),
    'Live reply not shown',
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.stop-action').checkVisibility() && !document.querySelector('.send-action').hidden && !document.querySelector('.send-action').disabled`,
      ),
    'Send is not offered while a request runs',
  )
  await evaluate(
    `{const ta=document.querySelector('.composer textarea'); ta.value='Next draft while running'; ta.dispatchEvent(new Event('input'))} true`,
  )
  await delay(400)
  await protocol.call('Page.reload')
  await eventually(
    () => evaluate(`document.querySelector('.stop-action')?.checkVisibility() === true`),
    'Reload lost the running request',
  )
  await eventually(
    () => evaluate(`document.querySelector('.request-live-reply')?.textContent === 'Partial answer before Stop'`),
    'Reload lost the live reply',
  )
  assert.equal(
    await evaluate(`document.querySelector('.composer textarea').value`),
    'Next draft while running',
    'The draft survives the reload',
  )
  // Going to another chat stops nothing (UC-003 A13); coming back shows the request still running.
  await evaluate(`document.querySelector('.workspace-controls [aria-current=location]').click(); true`)
  await eventually(
    () => evaluate(`sessionStorage.getItem('deckagent-session') !== ${JSON.stringify(chatId)}`),
    'Another chat could not be opened while a request runs',
  )
  await eventually(
    () => evaluate(`!!document.querySelector('.chat-navigation [data-session-id="${chatId}"]:not(:disabled)')`),
    'Chat navigation is not ready to return',
  )
  await evaluate(`document.querySelector('.chat-navigation [data-session-id="${chatId}"]').click(); true`)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.stop-action')?.checkVisibility() === true && document.querySelector('.composer textarea').value === 'Next draft while running'`,
      ),
    'Returning lost the running request or its draft',
  )
  await evaluate(`document.querySelector('.stop-action').click(); true`)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.request-record[data-status=stopped] .request-state')?.textContent.startsWith('Stopped')`,
      ),
    'Stop not shown',
  )
  await eventually(
    () =>
      evaluate(
        `[...document.querySelectorAll('.message.assistant[data-interrupted=true]')].some(n=>n.textContent.includes('Partial answer before Stop'))`,
      ),
    'Finished text not kept after Stop',
  )
  await eventually(() => evaluate(`!${send}.hidden && !${send}.disabled`), 'Send not offered again after Stop')
  assert.equal(await requestCount(app, chatId), 2)
  // FR-079: the runtime summarized the conversation; the boundary sits right above the request's own message and
  // every earlier message stays readable.
  const boundary = `(()=>{const b=document.querySelector('.summary-boundary');const next=b?.nextElementSibling;return !!b&&b.checkVisibility()&&b.textContent.includes('summarized the conversation')&&next?.matches('.message.user')&&next.textContent.includes('Dài [overflow]')&&[...document.querySelectorAll('.message.user')].some(n=>n.textContent.includes('Xin chào'))})()`
  await evaluate(
    `{const ta=document.querySelector('.composer textarea'); ta.value='Dài [overflow]'; ta.dispatchEvent(new Event('input')); document.querySelector('.composer').requestSubmit()} true`,
  )
  await eventually(
    () =>
      evaluate(
        `[...document.querySelectorAll('.message.assistant')].some(n=>n.textContent.includes('Echo 1: Dài [overflow]'))`,
      ),
    'Reply after the summary not shown',
  )
  await eventually(() => evaluate(boundary), 'Summary boundary not shown above the request')
  assert.equal(
    await evaluate(`document.body.textContent.includes('SUMMARY-TEXT-FOR-THE-MODEL')`),
    false,
    'The summary the model reads is not shown as a reply',
  )
  await evaluate(
    `{const draftInput=document.querySelector('.composer textarea'); draftInput.value='Draft before reload';draftInput.dispatchEvent(new Event('input'))} true`,
  )
  await delay(400)
  await protocol.call('Page.reload')
  await eventually(
    () => evaluate(`document.querySelector('.composer textarea')?.value === 'Draft before reload'`),
    'Reload lost the draft',
  )
  await eventually(() => evaluate(boundary), 'Summary boundary lost after reload')
  assert.equal(
    await evaluate(`document.querySelector('.composer select').value.includes('interactive')`),
    true,
    'The chat keeps its selected model',
  )
  await evaluate(`document.querySelector('.nav-toggle').click(); true`)
  assert.equal(
    await evaluate(`document.querySelector('#app').dataset.nav`),
    'collapsed',
    'The toggle hides the chat list to a rail',
  )
  await eventually(
    () => evaluate(`Math.round(document.querySelector('.chat-navigation').getBoundingClientRect().width) === 64`),
    'Collapsed list is a narrow rail (after its short width transition)',
  )
  await evaluate(`document.querySelector('.nav-toggle').click(); true`)
  assert.equal(
    await evaluate(
      `document.querySelector('#app').dataset.nav === undefined && document.querySelector('.chat-navigation nav').checkVisibility()`,
    ),
    true,
    'The toggle restores the chat list',
  )
  await evaluate(
    `document.querySelector('[aria-label="Select model"]').click();document.querySelector('.model-manage').click();true`,
  )
  await eventually(
    () =>
      evaluate(
        `location.pathname === '/settings/models' && !!document.querySelector('.settings-dialog[open] :is(.settings-start, .settings-form)')`,
      ),
    'Settings dialog missing',
  )
  await evaluate(
    `document.querySelector('.settings-start') && [...document.querySelectorAll('.settings-choice')].find(button => button.textContent.startsWith('Custom model API')).click(); true`,
  )
  await eventually(() => evaluate(`!!document.querySelector('[aria-label="Provider ID"]')`), 'Provider form missing')
  const setProviderField = async (label, value, textarea = false) =>
    evaluate(`{
    const input = document.querySelector('[aria-label="' + ${JSON.stringify(label)} + '"]');
    Object.getOwnPropertyDescriptor(${textarea ? 'HTMLTextAreaElement' : 'HTMLInputElement'}.prototype, 'value').set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', {bubbles: true}));
  } true`)
  await setProviderField('Display name', 'Unsaved')
  await evaluate(`window.__settingsIndex=history.state.idx;history.back();true`)
  await confirmDialog(evaluate, 'Cancel')
  await eventually(
    () =>
      evaluate(
        `!document.querySelector('#confirm-dialog-title') && history.state.idx === window.__settingsIndex && location.pathname === '/settings/models'`,
      ),
    'History discard guard missing',
    {
      describe: () => evaluate(`({index:history.state.idx,expected:window.__settingsIndex,path:location.pathname})`),
    },
  )
  assert.equal(
    await evaluate(`document.querySelector('[aria-label="Display name"]').value`),
    'Unsaved',
    'Rejected history navigation must keep the draft',
  )
  await evaluate(`document.querySelector('[aria-label="Back to chat"]').click();true`)
  await confirmDialog(evaluate, 'Cancel')
  assert.equal(await evaluate(`location.pathname`), '/settings/models', 'Declining discard must keep Settings open')
  await evaluate(`document.querySelector('[aria-label="Back to chat"]').click();true`)
  await confirmDialog(evaluate, 'Discard changes')
  await eventually(() => evaluate(`!!document.querySelector('.composer select')`), 'Settings did not return to chat')
  await evaluate(
    `document.querySelector('[aria-label="Select model"]').click();document.querySelector('[aria-label="Add provider"]').click();true`,
  )
  await eventually(
    () =>
      evaluate(
        `location.pathname === '/settings/models' && !!document.querySelector('.settings-dialog[open] :is(.settings-start, .settings-form)')`,
      ),
    'Settings dialog missing',
  )
  await evaluate(
    `document.querySelector('.settings-start') && [...document.querySelectorAll('.settings-choice')].find(button => button.textContent.startsWith('Custom model API')).click(); true`,
  )
  await eventually(
    () => evaluate(`!!document.querySelector('[aria-label="Provider ID"]:not(:disabled)')`),
    'Provider form missing',
  )
  await setProviderField('Provider ID', 'wizard-api')
  await setProviderField('Display name', 'Wizard API')
  await setProviderField('Base URL', 'http://127.0.0.1:1/v1')
  await evaluate(`document.querySelector('.settings-dialog form').requestSubmit();true`)
  await eventually(
    () =>
      evaluate(`document.querySelector('.settings-dialog[open] [role=alert]')?.textContent.includes('did not answer')`),
    'A silent provider was not refused',
  )
  await setProviderField('Base URL', endpoint.baseUrl)
  await setProviderField('Model ID', 'wizard-model')
  await evaluate(`document.querySelector('.settings-dialog form').requestSubmit();true`)
  await eventually(
    () => evaluate(`document.querySelector('.settings-dialog[open] [role=status]')?.textContent.includes('is saved')`),
    'Provider save did not finish',
  )
  await evaluate(`document.querySelector('[aria-label="Back to chat"]').click();true`)
  await eventually(
    () => evaluate(`document.querySelector('.composer select')?.textContent.includes('wizard-model')`),
    'Saved model missing from chat',
  )
  assert.equal(
    await evaluate(`document.querySelector('.composer select').value.includes('interactive')`),
    true,
    'Adding a provider must not change the selected model',
  )
  assert.equal(
    await evaluate(`document.querySelector('.composer textarea').value`),
    'Draft before reload',
    'Settings keeps the draft',
  )
  await protocol.call('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
  assert.equal(
    await evaluate(`document.querySelector('.conversation').getBoundingClientRect().width >= 360`),
    true,
    'Mobile chat must wrap below the rail with usable width',
  )
  await evaluate(`document.querySelector('[aria-label="Select model"]').click();true`)
  assert.equal(
    await evaluate(
      `(() => {const panel=document.querySelector('.model-popover');const box=panel.getBoundingClientRect();return panel.checkVisibility()&&box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight;})()`,
    ),
    true,
    'Model popover must remain visible inside mobile viewport',
  )
  assert.equal(await requestCount(app, chatId), 3, 'Reload, Settings and the model popover start no work')
})

test('Deck Canvas renders saved revisions, keeps selection and restores content after Host restart', {
  timeout: 45000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-canvas-browser-'))
  let app, session
  t.after(async () => {
    try {
      await closeBrowser(session)
      await app?.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  // Seeded state stands in for decks that a later build publishes through the Agent runtime.
  const database = join(dir, 'data', 'db')
  const chats = openSessionStore(join(database, 'sessions.sqlite'))
  for (const [id, text] of [
    ['browser-deck', 'Publish slide 1 first'],
    ['large-deck', 'A long deck'],
  ]) {
    await chats.bind(id, { provider: 'fixture', model: 'canvas' })
    await chats.append(id, [
      { role: 'user', content: text },
      { role: 'assistant', content: `Saved ${id}` },
    ])
  }
  chats.close()
  const decks = new DeckStore(join(database, 'decks.sqlite'), { legacyHtmlPolicy: validateLegacySlideHtml })
  decks.confirm('browser-deck', {
    outlineId: 'confirmed',
    slides: [
      { slideId: 'intro', title: 'Introduction' },
      { slideId: 'second', title: 'Second' },
      { slideId: 'draft', title: 'Unpublished' },
    ],
  })
  decks.confirm('large-deck', {
    outlineId: 'large',
    slides: Array.from({ length: 60 }, (_, index) => ({
      slideId: `slide-${index}`,
      title: `Long deck slide ${index + 1}`,
    })),
  })
  for (const slideId of ['intro', 'second'])
    decks.publish('browser-deck', {
      outlineId: 'confirmed',
      slideId,
      expectedRevision: 0,
      publicationId: `publish-${slideId}`,
      html: `<style>body{background:#eef4dd}h1{color:rgb(0, 100, 0)}</style><h1>${slideId} published</h1>`,
    })
  decks.close()
  const options = { dataDir: join(dir, 'data'), ...fixtureProvider('canvas') }
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  app = await startLocalWeb(options)
  const navigate = async () => {
    await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
    await eventually(
      () => evaluate(`Boolean(document.querySelector('.chat-navigation [data-session-id="browser-deck"]'))`),
      'Fixture Session missing',
    )
    await eventually(
      () => evaluate(`!!document.querySelector('.chat-navigation [data-session-id="browser-deck"]:not(:disabled)')`),
      'Deck chat navigation is not ready',
    )
    await evaluate(`document.querySelector('.chat-navigation [data-session-id="browser-deck"]').click(); true`)
    await eventually(
      () => evaluate(`!!document.querySelector('.published-deck-sidebar .deck-slide-list [title*="Unpublished"]')`),
      'Deck plan missing',
    )
  }
  await navigate()
  assert.equal(
    await evaluate(`(() => {
      const progress=document.querySelector('.deck-progress');const rect=progress.getBoundingClientRect();
      return rect.width>1 && rect.height>1 && getComputedStyle(progress).clipPath==='none';
    })()`),
    true,
    'Saved slide progress must be visible outside presentation mode',
  )
  assert.equal(
    await evaluate(`document.querySelector('.chat-navigation nav button[aria-current=true] small').textContent`),
    'Has slides',
    'The chat list says the chat has slides',
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.published-deck-sidebar .deck-stage iframe').srcdoc.includes('intro published')`,
      ),
    'Saved content missing',
  )
  assert.equal(
    await evaluate(`document.querySelector('.published-deck-sidebar .deck-progress').textContent`),
    '2/3 slides saved',
  )
  assert.equal(await evaluate(`document.querySelector('.published-deck-sidebar .deck-placeholder').hidden`), true)
  assert.equal(
    await evaluate(
      `[...document.querySelectorAll('.published-deck-sidebar button')].find(button=>button.getAttribute('aria-label')==='Previous').disabled`,
    ),
    true,
    'Previous must be disabled at the first slide',
  )
  assert.equal(
    await evaluate(
      `document.querySelector('.published-deck-sidebar .deck-slide-list').getBoundingClientRect().top >= document.querySelector('.deck-stage').getBoundingClientRect().bottom`,
    ),
    true,
    'The slide filmstrip must sit under the canvas',
  )
  assert.equal(
    await evaluate(`document.querySelector('.published-deck-sidebar .deck-stage iframe').getAttribute('sandbox')`),
    '',
  )
  assert.equal(
    await evaluate(`document.querySelector('.published-deck-sidebar .deck-stage iframe').contentDocument === null`),
    true,
  )
  assert.equal(
    await evaluate(
      `document.querySelector('.published-deck-sidebar .deck-slide-list [aria-current=true]').getAttribute('aria-label')`,
    ),
    '1. Introduction - Version 1',
  )
  await evaluate(
    `[...document.querySelectorAll('.published-deck-sidebar button')].find(b=>b.getAttribute('aria-label')==='Next').click(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.published-deck-sidebar .deck-stage iframe').srcdoc.includes('second published')`,
      ),
    'Slide navigation failed',
  )
  await evaluate(
    `document.querySelector('.published-deck-sidebar .deck-slide-list [data-status=pending]').click(); true`,
  )
  assert.equal(
    await evaluate(
      `!document.querySelector('.published-deck-sidebar .deck-placeholder').hidden && document.querySelector('.published-deck-sidebar .deck-stage iframe').hidden`,
    ),
    true,
    'Selecting pending must show a placeholder without old HTML',
  )
  await evaluate(
    `[...document.querySelectorAll('.published-deck-sidebar button')].find(button=>button.getAttribute('aria-label')==='Previous').click(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.published-deck-sidebar .deck-stage iframe').srcdoc.includes('second published')`,
      ),
    'Returning from pending lost the saved slide',
  )
  await chooseChat(evaluate, 'large-deck')
  await eventually(
    () => evaluate(`document.querySelector('.published-deck-sidebar .deck-slide-list').children.length === 60`),
    'Large deck did not load',
  )
  assert.equal(
    await evaluate(
      `(() => { const strip=document.querySelector('.published-deck-sidebar .deck-slide-list'); const stage=document.querySelector('.deck-stage'); return strip.getBoundingClientRect().height <= 130 && strip.scrollWidth>strip.clientWidth && stage.getBoundingClientRect().height>=180 && stage.getBoundingClientRect().bottom<=strip.getBoundingClientRect().top; })()`,
    ),
    true,
    'Large decks must scroll the filmstrip sideways without crowding out the canvas',
  )
  await chooseChat(evaluate, 'browser-deck')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.published-deck-sidebar .deck-stage iframe')?.srcdoc.includes('second published')`,
      ),
    'Returning from large deck lost selection',
  )
  const savedModel = await evaluate(`document.querySelector('.composer select').value`)
  await evaluate(`document.querySelector('.workspace-controls [aria-current=location]').click(); true`)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.messages').children.length === 0 && document.querySelector('.composer select').value === ''`,
      ),
    'Empty chat did not open independently',
  )
  await chooseChat(evaluate, 'browser-deck')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.published-deck-sidebar .deck-stage iframe')?.srcdoc.includes('second published')`,
      ),
    'History did not restore the deck and its selected slide',
  )
  assert.equal(
    await evaluate(`document.querySelector('.composer select').value`),
    savedModel,
    'History must restore its own model',
  )
  assert.equal(await requestCount(app, 'browser-deck'), 0, 'Opening earlier chats must not send a request')
  await resizeDeck(protocol, evaluate, '.published-deck-sidebar', 640)
  assert.equal(await evaluate(`document.querySelector('.published-deck-sidebar').style.width`), '640px')
  assert.equal(
    await evaluate(`document.querySelector('.published-deck-sidebar input[type=range]') === null`),
    true,
    'Width slider must be removed',
  )
  await protocol.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft' })
  assert.equal(
    await evaluate(`document.querySelector('.published-deck-sidebar').style.width`),
    '656px',
    'Focused divider must support keyboard resizing',
  )
  await protocol.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft' })
  await protocol.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight' })
  await protocol.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight' })
  assert.equal(await evaluate(`document.querySelector('.published-deck-sidebar').style.width`), '640px')
  await resizeDeck(protocol, evaluate, '.published-deck-sidebar', 1100)
  assert.equal(
    await evaluate(`document.querySelector('.conversation').getBoundingClientRect().width >= 320`),
    true,
    'Dragging must preserve usable chat width',
  )
  assert.equal(
    await evaluate(`document.querySelector('.published-deck-sidebar').getBoundingClientRect().width <= 1000`),
    true,
  )
  await resizeDeck(protocol, evaluate, '.published-deck-sidebar', 200)
  assert.equal(await evaluate(`document.querySelector('.published-deck-sidebar').style.width`), '320px')
  await resizeDeck(protocol, evaluate, '.published-deck-sidebar', 1100)
  // The release coordinate must win even when Chrome omits the final pointermove.
  await resizeDeck(protocol, evaluate, '.published-deck-sidebar', 200, { releaseOnly: true })
  assert.equal(
    await evaluate(`document.querySelector('.published-deck-sidebar').style.width`),
    '320px',
    'Pointer release must commit the final position without a preceding move',
  )
  await resizeDeck(protocol, evaluate, '.published-deck-sidebar', 640)
  // Fullscreen needs a real user gesture; a scripted click() carries no activation.
  await eventually(
    () =>
      evaluate(`(()=>{
    const frame=document.querySelector('.published-deck-sidebar .deck-stage iframe');
    const stage=frame.parentElement;const rect=frame.getBoundingClientRect(),box=stage.getBoundingClientRect();
    const expected=Math.min(stage.clientWidth/1280,stage.clientHeight/720);
    return frame.offsetWidth===1280 && frame.offsetHeight===720 && Math.abs(rect.width-1280*expected)<1 &&
      Math.abs(rect.height-720*expected)<1 && Math.abs(rect.x+rect.width/2-box.x-box.width/2)<1;
  })()`),
    'Preview must scale the complete 1280x720 canvas without reflow or clipping',
  )
  // A CDP-created background tab can reject fullscreen as 'not granted' even after a real click.
  await protocol.call('Page.bringToFront')
  assert.equal(await evaluate('document.hasFocus()'), true, 'Presentation requires the active browser tab')
  const presentButton = await evaluate(
    `(() => { const r=[...document.querySelectorAll('.published-deck-sidebar button')].find(b=>b.textContent==='Present').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
  )
  await protocol.call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...presentButton })
  await protocol.call('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    ...presentButton,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  await protocol.call('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    ...presentButton,
    button: 'left',
    clickCount: 1,
  })
  await eventually(() => evaluate('Boolean(document.fullscreenElement)'), 'Published deck fullscreen failed')
  const presenting = `(() => { const p=document.fullscreenElement;const frame=p.querySelector('.deck-stage iframe'); const r=frame.getBoundingClientRect(); const hidden=selector => getComputedStyle(p.querySelector(selector)).display==='none'; return { ok: p.dataset.presenting==='true' && frame.offsetWidth===1280 && frame.offsetHeight===720 && hidden('header') && hidden('.deck-slide-list') && !p.querySelector('.deck-exit').hidden && Math.abs(r.width/r.height-16/9)<.02 && r.width<=innerWidth && r.height<=innerHeight, presenting: p.dataset.presenting, header: hidden('header'), list: hidden('.deck-slide-list'), exit: !p.querySelector('.deck-exit').hidden, w: r.width, h: r.height, iw: innerWidth, ih: innerHeight }; })()`
  // `presenting` is set by the fullscreenchange handler, which runs after fullscreenElement exists.
  let layout
  await eventually(async () => {
    layout = await evaluate(presenting)
    return layout.ok
  }, 'Presentation mode did not settle').catch(() => {})
  assert.equal(
    layout.ok,
    true,
    `Presentation mode must hide the panel chrome and keep the slide 16:9 inside the screen: ${JSON.stringify(layout)}`,
  )
  await evaluate(
    `document.fullscreenElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})); true`,
  )
  await eventually(
    () => evaluate(`document.fullscreenElement.querySelector('.deck-stage iframe').srcdoc.includes('intro published')`),
    'Arrow keys must move between slides while presenting',
  )
  await eventually(
    () =>
      evaluate(
        `document.fullscreenElement.dataset.idle==='true' && getComputedStyle(document.fullscreenElement.querySelector('.deck-controls')).opacity==='0'`,
      ),
    'Presentation controls must fade after the pointer rests',
  )
  await evaluate('document.exitFullscreen(); true')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.published-deck-sidebar .deck-panel').dataset.presenting==='false' && !document.querySelector('.published-deck-sidebar header').hidden`,
      ),
    'Leaving presentation must restore the panel',
  )
  await protocol.call('Page.reload')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.published-deck-sidebar .deck-stage iframe')?.srcdoc.includes('intro published')`,
      ),
    'Reload did not restore published content',
  )
  assert.equal(
    await evaluate(`document.querySelector('.published-deck-sidebar').style.width`),
    '640px',
    'Dragged width must survive reload',
  )
  await protocol.call('Emulation.setDeviceMetricsOverride', {
    width: 680,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  })
  assert.equal(
    await evaluate(`getComputedStyle(document.querySelector('.published-deck-sidebar [role=separator]')).display`),
    'none',
    'Stacked mobile layout must hide horizontal resizing',
  )
  assert.equal(
    await evaluate(`document.querySelector('.published-deck-sidebar').getBoundingClientRect().width <= innerWidth`),
    true,
  )
  await protocol.call('Emulation.setDeviceMetricsOverride', {
    width: 1600,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await app.close()
  app = await startLocalWeb(options)
  await navigate()
  assert.equal(
    await evaluate(`document.querySelector('.chat-navigation nav button[aria-current=true] strong').textContent`),
    'Publish slide 1 first',
    'History title must survive Host restart',
  )
  assert.equal(
    await evaluate(`document.querySelector('.chat-navigation nav button[aria-current=true] small').textContent`),
    'Has slides',
    'Published state must survive Host restart',
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.published-deck-sidebar .deck-stage iframe').srcdoc.includes('intro published')`,
      ),
    'Host restart lost slide content',
  )
  const slideFrame = await eventually(async () => {
    const tree = await protocol.call('Page.getFrameTree')
    const child = tree.frameTree.childFrames?.find(frame => frame.frame.url === 'about:srcdoc')
    if (child) return { frameId: child.frame.id }
    const targets = await protocol.call('Target.getTargets')
    const target = targets.targetInfos.find(info => info.type === 'iframe' && info.url === 'about:srcdoc')
    return target ? { targetId: target.targetId } : undefined
  }, 'Rendered iframe missing')
  let contextId, sessionId
  if (slideFrame.targetId)
    sessionId = (await protocol.call('Target.attachToTarget', { targetId: slideFrame.targetId, flatten: true }))
      .sessionId
  else
    contextId = (
      await protocol.call('Page.createIsolatedWorld', { frameId: slideFrame.frameId, worldName: 'deck-verification' })
    ).executionContextId
  const rendered = await eventually(async () => {
    const result = await protocol.call(
      'Runtime.evaluate',
      {
        expression: `document.querySelector('h1') && ({text:document.body.textContent,color:getComputedStyle(document.querySelector('h1')).color})`,
        ...(contextId ? { contextId } : {}),
        returnByValue: true,
      },
      sessionId,
    )
    return result.result.value?.text.includes('intro published') ? result.result.value : undefined
  }, 'Published HTML did not render')
  assert.match(rendered.text, /intro published/)
  assert.equal(rendered.color, 'rgb(0, 100, 0)', 'Static inline CSS must render under CSP')
  await protocol.call('Page.captureScreenshot', { format: 'png' }).then(async result => {
    await writeFile(
      process.env.DECKAGENT_CANVAS_SCREENSHOT ?? join(dir, 'canvas.png'),
      Buffer.from(result.data, 'base64'),
    )
  })
})

async function tree(folder) {
  const entries = []
  for (const name of (await readdir(folder)).toSorted()) {
    const info = await stat(join(folder, name))
    entries.push([name, info.size, info.mtimeMs, info.isDirectory() ? await tree(join(folder, name)) : null])
  }
  return entries
}

test('public research is explicit, config checks the free key and stored excerpts remain safe after reload', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-browser-research-'))
  let app,
    session,
    searches = 0
  const sourceText = 'Research marker 482 <script>window.researchInjected=true</script>'
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    home: dir,
    ...fixtureProvider('research'),
    openCode: fakeOpenCode(dir),
    researchAccess: {
      key: 'browser-research-secret',
      fetch: async url => {
        if (url.endsWith('/usage'))
          return Response.json({
            key: { usage: 0, limit: null },
            account: { current_plan: 'Researcher', plan_usage: 0, plan_limit: 1000, paygo_usage: 0, paygo_limit: null },
          })
        searches++
        return Response.json({
          results: [{ title: 'Public report', url: 'https://example.org/report', content: sourceText }],
        })
      },
    },
  })
  const created = await fetch(`${app.origin}/api/sessions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ selection: { provider: 'fixture', model: 'research' } }),
  })
  assert.equal(created.ok, true)
  const researchChat = await created.json()
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () => evaluate(`!!document.querySelector('.chat-navigation button[data-session-id="${researchChat.sessionId}"]')`),
    'Research Chat not listed',
  )
  await chooseChat(evaluate, researchChat.sessionId)
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.public-research-choice') && !document.querySelector('.public-research-choice').disabled`,
      ),
    'Research choice not ready',
  )
  await eventually(() => evaluate(`!document.querySelector('.send-action').disabled`), 'Research model not ready')
  assert.equal(await evaluate(`document.querySelector('.public-research-choice').checked`), false)
  await evaluate(
    `document.querySelector('.composer textarea').value='[mcp-research]'; document.querySelector('.composer textarea').dispatchEvent(new Event('input')); document.querySelector('.composer').requestSubmit(); true`,
  )
  await eventually(
    () => evaluate(`!!document.querySelector('.request-record[data-status=completed]')`),
    'Unselected request did not finish',
  )
  assert.equal(searches, 0)
  await eventually(
    () =>
      evaluate(
        `!document.querySelector('.public-research-choice').disabled && !document.querySelector('.send-action').disabled`,
      ),
    'Composer did not release the completed request',
  )
  await evaluate(
    `document.querySelector('.public-research-choice').click(); document.querySelector('.composer textarea').value='[mcp-research]'; document.querySelector('.composer textarea').dispatchEvent(new Event('input')); document.querySelector('.composer').requestSubmit(); true`,
  )
  await eventually(() => searches === 1, 'Selected research did not execute')
  await eventually(
    () => evaluate(`document.querySelectorAll('.request-record[data-status=completed]').length===2`),
    'Research request did not finish',
  )
  await protocol.call('Page.reload')
  await eventually(() => evaluate(`!!document.querySelector('.public-research-choice')`), 'Reload did not boot')
  assert.equal(
    await evaluate(`document.querySelector('.public-research-choice').checked`),
    false,
    'A new interface must not implicitly authorize outside research',
  )
  await eventually(
    () => evaluate(`document.querySelector('[data-menu-item="sources"]')?.getAttribute('aria-disabled') === null`),
    'Restored Chat sources are not ready',
  )
  await openComposerMenu(evaluate)
  await evaluate(`document.querySelector('[data-menu-item="sources"]').click(); true`)
  await eventually(
    () => evaluate(`document.querySelector('.research-dialog pre')?.textContent.includes('Research marker 482')`),
    'Saved excerpts not visible after reload',
  )
  assert.equal(await evaluate(`window.researchInjected === true`), false)
  assert.equal(
    await evaluate(`!!document.querySelector('.research-dialog input')`),
    false,
    'The found sources have no key field',
  )
  assert.equal(await evaluate(`document.querySelector('.research-dialog a').href`), 'https://example.org/report')
  await evaluate(
    `document.querySelector('.research-dialog').close(); document.querySelector('.account-trigger').click(); true`,
  )
  await eventually(
    () => evaluate(`!!document.querySelector('#account-menu:not([hidden])')`),
    'Settings menu did not open',
  )
  await evaluate(
    `[...document.querySelectorAll('#account-menu button')].find(b=>b.textContent.includes('Models & Runtimes')).click(); true`,
  )
  await eventually(
    () => evaluate(`location.pathname === '/settings/models' && !!document.querySelector('.settings-dialog[open]')`),
    'Settings did not open',
  )
  await evaluate(`document.querySelector('[data-settings-section="search"]').click(); true`)
  await eventually(
    () => evaluate(`location.pathname === '/settings/search' && !!document.querySelector('.research-settings')`),
    'Settings did not open at the Tavily key',
  )
  await evaluate(
    `[...document.querySelectorAll('.research-settings button')].find(b=>b.textContent==='Check the key from .env').click(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.research-settings [role=status]')?.textContent.includes('The environment key is valid')`,
      ),
    'Free environment key check not shown',
  )
})

test('attachments survive reload and Chat switching, preview safely, reject invalid input and send without text', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-browser-attachments-'))
  let app, session
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    home: dir,
    ...fixtureProvider('attachments'),
    openCode: fakeOpenCode(dir),
  })
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${app.origin}/api/${path}`, {
      method,
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    assert.equal(response.ok, true)
    return response.json()
  }
  const chat = await api('sessions', 'POST', { selection: { provider: 'fixture', model: 'attachments' } })
  const other = await api('sessions', 'POST', { selection: { provider: 'fixture', model: 'attachments' } })
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.chat-navigation button[data-session-id="${chat.sessionId}"]:not(:disabled)')`,
      ),
    'Chat list missing',
  )
  await chooseChat(evaluate, chat.sessionId)
  await eventually(
    () =>
      evaluate(
        `sessionStorage.getItem('deckagent-session') === '${chat.sessionId}' && !document.querySelector('.composer select').disabled`,
      ),
    'Selected attachment Chat did not finish opening',
  )
  await eventually(
    () => evaluate(`document.querySelector('[data-menu-item="files"]').getAttribute('aria-disabled') !== 'true'`),
    'Attachment action unavailable',
  )
  const add = async (name, content) =>
    evaluate(
      `(() => { const transfer = new DataTransfer(); transfer.items.add(new File([${content}], ${JSON.stringify(name)})); const picker = document.querySelector('.composer input[type=file]'); picker.files = transfer.files; picker.dispatchEvent(new Event('change', {bubbles:true})); return true; })()`,
    )
  await evaluate(
    `{const input=document.querySelector('.composer textarea');input.value='Retained draft';input.dispatchEvent(new Event('input'));} true`,
  )
  await add('safe.md', JSON.stringify('<script>window.attachmentExecuted=true</script>\nsource evidence'))
  await eventually(
    () => evaluate(`document.querySelector('.attachment-row')?.dataset.state === 'ready'`),
    'Uploaded file did not become ready',
  )
  await evaluate(`document.querySelector('.attachment-row button').click(); true`)
  await eventually(
    () => evaluate(`!!document.querySelector('dialog[open] [data-testid="attachment-preview-text"]')`),
    'Preview not shown',
  )
  assert.equal(
    await evaluate(
      `document.querySelector('[data-testid="attachment-preview-text"]').textContent.includes('<script>') && !window.attachmentExecuted`,
    ),
    true,
  )
  await evaluate(`document.querySelector('dialog[open] [aria-label="Close preview"]').click(); true`)
  const documentNode = await protocol.call('DOM.getDocument')
  const pickerNode = await protocol.call('DOM.querySelector', {
    nodeId: documentNode.root.nodeId,
    selector: '.composer input[type=file]',
  })
  await protocol.call('DOM.setFileInputFiles', {
    nodeId: pickerNode.nodeId,
    files: [fileURLToPath(new URL('../fixtures/host/attachments/sample.png', import.meta.url))],
  })
  await eventually(
    () =>
      evaluate(
        `[...document.querySelectorAll('.attachment-row')].some(row=>row.querySelector('.attachment-name').textContent==='sample.png'&&row.dataset.state==='ready')`,
      ),
    'Image attachment not ready',
  )
  await evaluate(
    `[...document.querySelectorAll('.attachment-row')].find(row=>row.querySelector('.attachment-name').textContent==='sample.png').querySelector('button').click(); true`,
  )
  await eventually(
    () => evaluate(`document.querySelector('dialog[open] img')?.naturalWidth > 0`),
    'Normalized image preview did not render',
  )
  await evaluate(
    `document.querySelector('dialog[open] [aria-label="Close preview"]').click(); [...document.querySelectorAll('.attachment-row')].find(row=>row.querySelector('.attachment-name').textContent==='sample.png').querySelector('[aria-label="Remove file"]').click(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelectorAll('.attachment-row').length===1&&document.querySelector('[data-menu-item="files"]').getAttribute('aria-disabled')!=='true'`,
      ),
    'Image removal did not settle',
  )
  await protocol.call('Page.reload')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.attachment-row')?.dataset.state === 'ready' && document.querySelector('.composer textarea').value === 'Retained draft'`,
      ),
    'Reload lost attachment or text',
  )
  await chooseChat(evaluate, other.sessionId)
  await eventually(() => evaluate(`!document.querySelector('.attachment-row')`), 'Attachment leaked to another Chat')
  await chooseChat(evaluate, chat.sessionId)
  await eventually(() => evaluate(`!!document.querySelector('.attachment-row')`), 'Switch lost attachment')
  await add('bad.txt', 'new Uint8Array([0,1,2])')
  await eventually(
    () => evaluate(`!!document.querySelector('.attachment-row[data-state=rejected]')`),
    'Rejected file not shown',
  )
  assert.equal(await evaluate(`document.querySelector('.send-action').disabled`), true)
  assert.equal(await evaluate(`document.querySelector('.composer textarea').value`), 'Retained draft')
  await evaluate(
    `Array.from(document.querySelector('.attachment-row[data-state=rejected]').querySelectorAll('button')).at(-1).click(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelectorAll('.attachment-row').length === 1 && !document.querySelector('.send-action').disabled`,
      ),
    'Remove did not restore a valid draft',
  )
  await evaluate(
    `{const input=document.querySelector('.composer textarea');input.value='';input.dispatchEvent(new Event('input'));document.querySelector('.composer').requestSubmit();} true`,
  )
  await eventually(
    async () => (await api(`sessions/${chat.sessionId}/requests`)).some(request => request.status === 'completed'),
    'Attachment-only request did not finish',
  )
  await eventually(
    () => evaluate(`document.querySelector('.message-attachments')?.textContent.includes('safe.md')`),
    'Saved attachment not rendered in conversation',
  )
  assert.deepEqual((await api(`sessions/${chat.sessionId}/draft`)).attachmentIds, [])
})

test('step approval survives reload and chat switching; refusal continues and Stop cancels a pending step', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-browser-approval-'))
  let app, session
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const outside = join(dir, 'outside.txt')
  await writeFile(outside, 'outside browser marker')
  app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    home: dir,
    ...fixtureProvider('approval'),
    openCode: fakeOpenCode(dir),
  })
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${app.origin}/api/${path}`, {
      method,
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    assert.equal(response.ok, true)
    return response.json()
  }
  const chat = await api('sessions', 'POST', { selection: { provider: 'fixture', model: 'approval' } })
  const other = await api('sessions', 'POST', { selection: { provider: 'fixture', model: 'approval' } })
  const request = await api('requests', 'POST', { sessionId: chat.sessionId, input: `[mcp-external] ${outside}` })
  await eventually(async () => (await api(`requests/${request.requestId}`)).pendingApproval, 'Approval was not saved')
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  const visit = async id => {
    await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
    await eventually(
      () => evaluate(`!!document.querySelector('.chat-navigation button[data-session-id="${id}"]:not(:disabled)')`),
      'Chat list missing',
    )
    await chooseChat(evaluate, id)
  }
  await visit(chat.sessionId)
  const visible = `document.querySelector('.step-approval:not([hidden])')`
  await eventually(() => evaluate(`!!${visible}`), 'Saved approval did not appear').catch(async error => {
    throw new Error(`${error.message}: ${await evaluate('document.body.innerText')}`)
  })
  assert.equal(await evaluate(`${visible}.textContent.includes('outside.txt')`), true)
  assert.equal(await evaluate(`document.querySelector('[aria-label="Stop the request"]').hidden`), false)
  await chooseChat(evaluate, other.sessionId)
  await eventually(() => evaluate(`!${visible}`), 'Approval leaked into another chat')
  await chooseChat(evaluate, chat.sessionId)
  await eventually(() => evaluate(`!!${visible}`), 'Approval lost on chat switch')
  await protocol.call('Page.reload')
  await eventually(() => evaluate(`!!${visible}`), 'Approval lost on reload')
  await evaluate(
    `Array.from(${visible}.querySelectorAll('button')).find(button => button.textContent === 'Refuse').click(); true`,
  )
  await eventually(
    async () => (await api(`requests/${request.requestId}`)).status === 'completed',
    'Refused request did not continue',
  )
  await eventually(
    () => evaluate(`document.querySelector('.messages').textContent.includes('Not done because you refused')`),
    'Refusal missing from saved closing reply',
  )
  const next = await api('requests', 'POST', { sessionId: chat.sessionId, input: `[mcp-external] ${outside}` })
  await protocol.call('Page.reload')
  await eventually(() => evaluate(`!!${visible}`), 'Next approval missing')
  await evaluate(`document.querySelector('[aria-label="Stop the request"]').click(); true`)
  await eventually(
    async () => (await api(`requests/${next.requestId}`)).status === 'stopped',
    'Stop failed during approval',
  )
  await eventually(() => evaluate(`!${visible}`), 'Cancelled approval controls remained visible')
})

test('real browser boots without a model: workspaces, chats, drafts and an unreadable chat', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-browser-'))
  let app, session
  t.after(async () => {
    try {
      await closeBrowser(session)
      if (app) await app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  const project = join(dir, 'Dự án tái chế')
  await mkdir(join(project, '.hidden'), { recursive: true })
  await writeFile(join(project, 'notes.md'), '# Notes')
  const before = await tree(project)
  // Seeded history stands in for requests that a later build sends.
  const database = join(dir, 'data', 'db')
  const chats = openSessionStore(join(database, 'sessions.sqlite'))
  await chats.open('recycling')
  await chats.append('recycling', [
    { role: 'user', content: 'Kế hoạch tái chế cho trường' },
    { role: 'assistant', content: 'Đã lưu dàn ý về giấy và nhựa' },
  ])
  await chats.open('budget')
  await chats.append('budget', [{ role: 'user', content: 'Ngân sách quý ba' }])
  await chats.open('damaged')
  await chats.append('damaged', [{ role: 'user', content: 'Will be damaged' }])
  chats.close()
  const raw = new DatabaseSync(join(database, 'sessions.sqlite'))
  raw.prepare("UPDATE messages SET payload='{broken' WHERE session_id='damaged'").run()
  raw.close()
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  app = await startLocalWeb({ dataDir: join(dir, 'data'), home: join(dir, 'home') })
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${app.origin}/api/${path}`, {
      method,
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    assert.equal(response.ok, true)
    return response.json()
  }
  await protocol.call('Page.enable')
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.workspace-page-title') && !!document.querySelector('.workspace-controls [data-part=pick]')`,
      ),
    'Browser boot failed',
  )
  assert.equal(
    await evaluate(`sessionStorage.getItem('deckagent-session')`),
    null,
    'Boot shows the unsent workspace page without creating a chat',
  )
  assert.equal(await evaluate(`document.querySelector('.conversation-header h1').textContent`), 'New chat')
  assert.equal(
    await evaluate(`document.querySelector('.composer textarea').getBoundingClientRect().height < 95`),
    true,
    'Empty Composer must be compact',
  )
  assert.equal(
    await evaluate(`document.querySelector('.composer [aria-label="Send request"]').getAttribute('aria-disabled')`),
    'true',
    'Send is unavailable while the unsent page is empty',
  )
  assert.equal(
    await evaluate(
      `[...document.querySelectorAll('.workspace-controls [data-part=pick]')].map(b=>b.getAttribute('aria-label')).join('|')`,
    ),
    'Default workspace - default',
    'First start uses the default workspace and asks for no folder',
  )
  assert.equal(
    await evaluate(
      `[...document.querySelectorAll('.chat-navigation nav button strong')].map(n=>n.textContent).includes('Kế hoạch tái chế cho trường')`,
    ),
    true,
    'Earlier chats from before the start are listed and named from their content',
  )
  assert.equal(
    await evaluate(`document.querySelector('.chat-navigation [data-session-id="damaged"] strong').textContent`),
    'Unreadable chat',
    'A chat whose saved work cannot be read stays listed',
  )
  const firstChat = 'recycling'
  await chooseChat(evaluate, firstChat)
  await evaluate(
    `{const ta=document.querySelector('.composer textarea'); ta.value='Nháp A'; ta.dispatchEvent(new Event('input'))} true`,
  )
  // UC-006 A3: the damaged chat is not opened; the current chat and its draft stay.
  await evaluate(`document.querySelector('.chat-navigation [data-session-id="damaged"]').click(); true`)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.conversation > [role=status]').hidden === false && document.querySelector('.conversation > [role=status]').textContent.includes('This chat cannot be opened')`,
      ),
    'Unreadable chat was not reported',
  )
  assert.equal(await evaluate(`sessionStorage.getItem('deckagent-session')`), firstChat)
  assert.equal(await evaluate(`document.querySelector('.composer textarea').value`), 'Nháp A')
  assert.equal(
    await evaluate(`!!document.querySelector('.chat-navigation [data-session-id="damaged"]')`),
    true,
    'The unreadable chat is not removed',
  )
  // UC-013 A9 and BR-019: a refused folder sets up no workspace.
  await evaluate(`document.querySelector('[data-action=add-workspace]').click(); true`)
  await eventually(() => evaluate(`document.querySelector('.workspace-dialog').open`), 'Workspace dialog did not open')
  await evaluate(
    `document.querySelector('.workspace-dialog input').value=${JSON.stringify(parse(dir).root)}; document.querySelector('.workspace-dialog form').requestSubmit(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.workspace-dialog [role=alert]').textContent.includes('root folder of a drive')`,
      ),
    'Drive root was not refused with its reason',
  )
  assert.equal(await evaluate(`document.querySelectorAll('.workspace-controls [data-part=pick]').length`), 1)
  // UC-013 S2: set up a workspace for a folder; it becomes the workspace in use; the open chat and draft stay.
  await evaluate(
    `document.querySelector('.workspace-dialog input').value=${JSON.stringify(project)}; document.querySelector('.workspace-dialog form').requestSubmit(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `!document.querySelector('.workspace-dialog').open && document.querySelector('.workspace-controls [aria-current=location] [data-part=name]')?.textContent === 'Dự án tái chế'`,
      ),
    'Workspace was not set up and selected',
  )
  assert.equal(
    await evaluate(`sessionStorage.getItem('deckagent-session')`),
    firstChat,
    'Adding a workspace keeps the open chat',
  )
  assert.equal(
    await evaluate(`document.querySelector('.composer textarea').value`),
    'Nháp A',
    'Adding a workspace keeps the open chat and its draft',
  )
  // UC-012: a new chat joins the workspace in use, with an empty draft, as an unsent page until the first action.
  await evaluate(`document.querySelector('.workspace-controls [aria-current=location]').click(); true`)
  await eventually(
    () =>
      evaluate(
        `sessionStorage.getItem('deckagent-session') === null && document.querySelector('.composer textarea').value === '' && document.querySelector('.workspace-page-title h1')?.textContent === 'Dự án tái chế'`,
      ),
    'New chat did not open in the workspace',
  )
  const projectChat = (await api('sessions', 'POST', {})).sessionId
  assert.notEqual(projectChat, firstChat)
  await api(`sessions/${projectChat}/draft`, 'PUT', { text: 'Nháp B', expectedRevision: 0 })
  await protocol.call('Page.navigate', { url: `${app.origin}/chats/${projectChat}#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.composer textarea') && document.querySelector('.composer textarea').value === 'Nháp B' && sessionStorage.getItem('deckagent-session') === '${projectChat}'`,
      ),
    'Project chat did not open with its draft',
  )
  // UC-013 A7: switch back to the default workspace; then open the first chat with its own draft.
  await evaluate(
    `document.querySelector('.workspace-controls [data-workspace-id=default] [data-part=pick]').click(); true`,
  )
  await eventually(
    () => evaluate(`!!document.querySelector('.chat-navigation [data-session-id="${firstChat}"]')`),
    'Switching workspace did not show its chats',
  )
  // FR-071.e: choosing a workspace by its name opens a new chat in it; the chat that the user left keeps its draft.
  await eventually(
    () =>
      evaluate(
        `sessionStorage.getItem('deckagent-session') !== ${JSON.stringify(projectChat)} && document.querySelector('.composer textarea').value === ''`,
      ),
    'Choosing the workspace did not open a new chat with an empty draft',
  )
  await eventually(
    () => evaluate(`!!document.querySelector('.chat-navigation [data-session-id="${projectChat}"]')`),
    'The chat that the user left is not in the list with its draft',
  )
  await protocol.call('Page.navigate', { url: `${app.origin}/chats/${firstChat}#token=${app.token}` })
  await eventually(
    () => evaluate(`document.querySelector('.composer textarea')?.value === 'Nháp A'`),
    'Draft A did not come back with its chat',
  )
  await protocol.call('Page.reload')
  await eventually(
    () => evaluate(`document.querySelector('.composer textarea')?.value === 'Nháp A'`),
    'Reload lost the draft of the open chat',
  )
  // FR-141: rename with whitespace dropped.
  await eventually(
    () =>
      evaluate(
        `[...document.querySelectorAll('.workspace-controls [data-part=pick]')].some(b => b.querySelector('[data-part=name]')?.textContent.startsWith('Dự án') && !b.disabled)`,
      ),
    'Workspace pick not ready',
  )
  await evaluate(
    `[...document.querySelectorAll('.workspace-controls [data-part=pick]')].find(b=>b.querySelector('[data-part=name]').textContent.startsWith('Dự án')).click(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.workspace-controls [aria-current=location] [data-part=name]')?.textContent === 'Dự án tái chế'`,
      ),
    'Workspace not selected again',
  )
  // The workspace actions stay locked while the new chat of the page starts; the menu opens once the row unlocks.
  await workspaceAction(evaluate, 'rename-workspace')
  await eventually(() => evaluate(`document.querySelector('.workspace-dialog').open`), 'Rename dialog did not open')
  await evaluate(
    `document.querySelector('.workspace-dialog input').value='   '; document.querySelector('.workspace-dialog form').requestSubmit(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.workspace-dialog [role=alert]').textContent.includes('at least one character')`,
      ),
    'Empty name was not refused',
  )
  await evaluate(
    `document.querySelector('.workspace-dialog input').value='  Dự án Việt  '; document.querySelector('.workspace-dialog form').requestSubmit(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.workspace-controls [aria-current=location] [data-part=name]')?.textContent === 'Dự án Việt'`,
      ),
    'Rename failed',
  )
  // UC-013 A2: remove after confirm; its chats move to the default workspace; the default workspace is in use.
  await workspaceAction(evaluate, 'remove-workspace')
  await eventually(
    () => evaluate(`document.querySelector('.workspace-dialog').open`),
    'Remove confirmation did not open',
  )
  assert.equal(
    await evaluate(
      `document.querySelector('.workspace-dialog').textContent.includes('DeckAgent keeps the project folder and all its files')`,
    ),
    true,
    'The confirmation says what stays',
  )
  await evaluate(`document.querySelector('.workspace-dialog form').requestSubmit(); true`)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.workspace-controls [aria-current=location]').closest('[data-workspace-id]').dataset.workspaceId === 'default'`,
      ),
    'Default workspace not in use after remove',
  )
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.workspace-controls [data-workspace-id=default] [data-session-id="${projectChat}"]')`,
      ),
    'Chat of the removed workspace did not move to the default workspace',
  )
  assert.deepEqual(await tree(project), before, 'No file of the project folder was created, changed or deleted')
  await evaluate(`document.querySelector('.chat-navigation [data-session-id="${projectChat}"]').click(); true`)
  await eventually(
    () => evaluate(`document.querySelector('.composer textarea').value === 'Nháp B'`),
    'Moved chat lost its draft',
  )
  assert.equal(
    await evaluate(
      `document.querySelector('.workspace-controls [aria-current=location]').closest('[data-workspace-id]').dataset.workspaceId`,
    ),
    'default',
    'Opening a chat of the default workspace keeps the default workspace in use',
  )
  // The sample deck panel keeps its sandbox; samples are served with a sandbox CSP.
  await evaluate(
    `document.querySelector('.published-deck-sidebar').hidden=true; document.querySelector('.deck-sidebar').hidden=false; true`,
  )
  assert.equal(await evaluate(`document.querySelector('.deck-sidebar iframe').getAttribute('sandbox')`), '')
  const sample = await fetch(`${app.origin}/samples/2.html`)
  assert.match(sample.headers.get('content-security-policy'), /^sandbox;/)
  await protocol.call('Emulation.setDeviceMetricsOverride', {
    width: 900,
    height: 600,
    deviceScaleFactor: 1,
    mobile: false,
  })
  assert.equal(
    await evaluate(
      `(() => { const box=document.querySelector('.composer').getBoundingClientRect(); return box.bottom<=innerHeight && box.left>=0 && box.right<=innerWidth; })()`,
    ),
    true,
    'Compact Composer must remain usable in a narrow, short window',
  )
  if (process.env.DECKAGENT_BROWSER_SCREENSHOT) {
    const shot = await protocol.call('Page.captureScreenshot', { format: 'png' })
    await writeFile(process.env.DECKAGENT_BROWSER_SCREENSHOT, Buffer.from(shot.data, 'base64'))
  }
  for (const id of ['recycling', 'budget', firstChat, projectChat])
    assert.equal(await requestCount(app, id), 0, 'No step sent a request')
})

test('Browser updates workspaces from /api/changes and handles WORKSPACES_STALE without retrying', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-workspace-changes-'))
  let app, session
  t.after(async () => {
    try {
      await closeBrowser(session)
      if (app) await app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  const project = join(dir, 'Dự án từ tab khác')
  await mkdir(project, { recursive: true })
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  app = await startLocalWeb({ dataDir: join(dir, 'data'), home: join(dir, 'home') })
  await protocol.call('Page.enable')
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.workspace-controls [data-part=pick]') && !!document.querySelector('.workspace-page-title')`,
      ),
    'Browser boot failed',
  )

  const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${app.origin}/api/${path}`, {
      method,
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    return { status: response.status, data: await response.json() }
  }

  const added = await api('workspaces', 'POST', { folder: project, expectedVersion: 0 })
  assert.equal(added.status, 200)
  const addedId = added.data.selectedId
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.workspace-controls [aria-current=location] [data-part=name]')?.textContent === 'Dự án từ tab khác'`,
      ),
    'Browser did not refresh workspace list after /api/changes notice',
  )

  const renamed = await api(`workspaces/${addedId}`, 'PUT', { name: 'Tên mới bên ngoài', expectedVersion: 1 })
  assert.equal(renamed.status, 200)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.workspace-controls [aria-current=location] [data-part=name]')?.textContent === 'Tên mới bên ngoài'`,
      ),
    'Browser did not show renamed workspace after second /api/changes notice',
  )

  await evaluate(`{
    const original = window.fetch;
    window.__workspaceWrites = 0;
    window.__workspaceReads = 0;
    window.fetch = async (url, init) => {
      const target = String(url);
      if (target.endsWith('/api/workspaces') && (!init?.method || init.method === 'GET')) {
        window.__workspaceReads += 1;
      }
      if (target.endsWith('/api/workspaces/${addedId}') && init?.method === 'PUT') {
        window.__workspaceWrites += 1;
        const parsed = JSON.parse(String(init.body));
        return original(url, { ...init, body: JSON.stringify({ ...parsed, expectedVersion: 0 }) });
      }
      return original(url, init);
    };
  } true`)

  // The workspace actions stay locked while the new chat of the page starts; the menu opens once the row unlocks.
  await workspaceAction(evaluate, 'rename-workspace')
  await eventually(() => evaluate(`document.querySelector('.workspace-dialog').open`), 'Rename dialog did not open')
  await evaluate(
    `document.querySelector('.workspace-dialog input').value = 'Tên bị cũ'; document.querySelector('.workspace-dialog form').requestSubmit(); true`,
  )
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.workspace-dialog [role=alert]').textContent.includes('The workspace list changed in a different place') && window.__workspaceReads >= 1`,
      ),
    'WORKSPACES_STALE message or list refresh did not appear',
  )
  assert.equal(await evaluate(`window.__workspaceWrites`), 1, 'Browser must not resend the stale write')
  assert.equal(await evaluate(`document.querySelector('.workspace-dialog').open`), true)
  assert.equal(
    await evaluate(
      `document.querySelector('.workspace-controls [aria-current=location] [data-part=name]')?.textContent`,
    ),
    'Tên mới bên ngoài',
  )
})

test('Browser shows a chat that another client creates, from the chats notice of /api/changes', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-chat-changes-'))
  let app, session
  t.after(async () => {
    try {
      await closeBrowser(session)
      if (app) await app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  app = await startLocalWeb({ dataDir: join(dir, 'data'), home: join(dir, 'home'), ...fixtureProvider('chats') })
  await protocol.call('Page.enable')
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.workspace-controls [data-part=pick]') && !!document.querySelector('.composer select')`,
      ),
    'Browser boot failed',
  )
  await evaluate(`{
    const original = window.fetch;
    window.__chatListReads = 0;
    window.fetch = async (url, init) => {
      if (String(url).endsWith('/api/sessions') && (!init?.method || init.method === 'GET')) window.__chatListReads += 1;
      return original(url, init);
    };
  } true`)

  const response = await fetch(`${app.origin}/api/sessions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ selection: { provider: 'fixture', model: 'chats' } }),
  })
  assert.equal(response.status, 201)
  const created = await response.json()
  await eventually(
    () => evaluate(`!!document.querySelector('.chat-navigation nav button[data-session-id="${created.sessionId}"]')`),
    'Browser did not show the chat of another client after the chats notice',
  )
  assert.ok((await evaluate('window.__chatListReads')) >= 1, 'Browser must read the chat list again')
  assert.equal(
    await evaluate(`sessionStorage.getItem('deckagent-session') === '${created.sessionId}'`),
    false,
    'A chats notice must not open the new chat',
  )
})

async function openProviderChanges(t, name) {
  const dir = await mkdtemp(join(tmpdir(), `deckagent-${name}-`))
  const state = {}
  t.after(async () => {
    try {
      await closeBrowser(state.session)
      if (state.app) await state.app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  state.session = await openBrowser(dir)
  const providerAccess = { check: async () => {}, catalog: async () => [] }
  const options = {
    dataDir: join(dir, 'data'),
    home: join(dir, 'home'),
    ...fixtureProvider('providers'),
    providerAccess,
  }
  state.app = await startLocalWeb(options)
  const { protocol, evaluate } = state.session
  await protocol.call('Page.enable')
  await protocol.call('Page.navigate', { url: `${state.app.origin}/#token=${state.app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.workspace-controls [data-part=pick]') && document.querySelector('[aria-label="Select model"]')?.disabled === false && !document.querySelector('[aria-label="Select model"]')?.textContent.includes('No model')`,
      ),
    'Browser boot failed',
  )
  await delay(500)
  const saveOther = async () => {
    const response = await fetch(`${state.app.origin}/api/providers/other`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${state.app.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Other',
        protocol: 'chat-completions',
        baseUrl: 'http://127.0.0.1:1',
        models: ['other-model'],
        new: true,
        expectedVersion: 0,
      }),
    })
    assert.equal(response.status, 200)
  }
  const pickerShowsOther = async () => {
    await eventually(async () => {
      await evaluate(
        `(() => { const trigger = document.querySelector('[aria-label="Select model"]'); if (trigger?.getAttribute('aria-expanded') !== 'true') trigger?.click(); return true })()`,
      )
      return evaluate(`!!document.querySelector('[data-provider-group="other"]')`)
    }, 'Browser did not show the provider of another client after the providers notice')
    assert.match(
      await evaluate(`document.querySelector('[data-provider-group="other"]').textContent`),
      /Other/,
      'Browser did not show the display name of another provider',
    )
    await eventually(
      () => evaluate(`!!document.querySelector('[data-provider-group="other"] button[title="other-model"]')`),
      'Browser did not show the model of another provider',
    )
  }
  return { evaluate, saveOther, pickerShowsOther }
}

test('Browser shows a provider that another client saves, from the providers notice of /api/changes', {
  timeout: 60000,
}, async t => {
  const { saveOther, pickerShowsOther } = await openProviderChanges(t, 'provider-changes')
  await saveOther()
  await pickerShowsOther()
})

test('A settings save after a change in another client gets PROVIDERS_STALE, reads the settings again and does not send again', {
  timeout: 60000,
}, async t => {
  const { evaluate, saveOther } = await openProviderChanges(t, 'provider-stale')
  await evaluate(
    `document.querySelector('[aria-label="Select model"]').click();document.querySelector('.model-manage').click();true`,
  )
  await eventually(
    () =>
      evaluate(`location.pathname === '/settings/models' && !!document.querySelector('[aria-label="Provider ID"]')`),
    'Settings route missing',
  )
  await evaluate(
    `[...document.querySelectorAll('.settings-dialog nav button')].find(button => button.textContent.startsWith('fixture')).click();true`,
  )
  await eventually(
    () => evaluate(`document.querySelector('[aria-label="Display name"]').value === 'fixture'`),
    'Saved provider missing',
  )
  await evaluate(`{
    const input = document.querySelector('[aria-label="Display name"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Renamed');
    input.dispatchEvent(new Event('input', {bubbles: true}));
  } true`)
  await saveOther()
  await eventually(
    () =>
      evaluate(
        `[...document.querySelectorAll('.settings-dialog nav button')].some(button => button.textContent.startsWith('Other'))`,
      ),
    'Provider notice missing',
  )
  assert.equal(
    await evaluate(`document.querySelector('[aria-label="Display name"]').value`),
    'Renamed',
    'A notice must not replace the draft',
  )
  await evaluate(`{
    const original = window.fetch;
    window.__providerWrites = 0;
    window.fetch = async (url, init) => {
      if (String(url).endsWith('/api/providers/fixture') && init?.method === 'PUT') window.__providerWrites += 1;
      return original(url, init);
    };
    document.querySelector('.settings-dialog form').requestSubmit();
  } true`)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.settings-dialog[open] [role=status]')?.textContent.includes('The provider list changed')`,
      ),
    'Stale notice missing',
  )
  assert.equal(await evaluate(`document.querySelector('[aria-label="Display name"]').value`), 'fixture')
  assert.equal(
    await evaluate(
      `[...document.querySelectorAll('.settings-dialog nav button')].some(button => button.textContent.startsWith('Other'))`,
    ),
    true,
  )
  assert.equal(await evaluate('window.__providerWrites'), 1, 'The Browser must not retry a stale write')
})

test('Browser updates the open draft from the draft notice of /api/sessions/:sessionId/changes', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-draft-changes-'))
  const state = {}
  t.after(async () => {
    try {
      await closeBrowser(state.session)
      if (state.app) await state.app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  state.session = await openBrowser(dir)
  state.app = await startLocalWeb({ dataDir: join(dir, 'data'), home: join(dir, 'home') })
  const { protocol, evaluate } = state.session
  const headers = { authorization: `Bearer ${state.app.token}`, 'content-type': 'application/json' }
  const created = await fetch(`${state.app.origin}/api/sessions`, {
    method: 'POST',
    headers,
    body: '{}',
  })
  const sessionId = (await created.json()).sessionId
  await protocol.call('Page.enable')
  await protocol.call('Page.navigate', { url: `${state.app.origin}/chats/${sessionId}#token=${state.app.token}` })
  await eventually(
    () =>
      evaluate(
        `sessionStorage.getItem('deckagent-session') === '${sessionId}' && !!document.querySelector('.composer textarea')`,
      ),
    'Chat for draft notice missing',
  )
  await delay(300)
  const saved = await fetch(`${state.app.origin}/api/sessions/${sessionId}/draft`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ text: 'Draft from another client', expectedRevision: 0 }),
  })
  assert.equal(saved.status, 200)
  await eventually(
    () => evaluate(`document.querySelector('.composer textarea').value === 'Draft from another client'`),
    'Browser did not show the draft text from the draft notice',
  )
  const form = new FormData()
  form.append('expectedRevision', '1')
  form.append('file', new Blob(['remote evidence']), 'remote.txt')
  const uploaded = await fetch(`${state.app.origin}/api/sessions/${sessionId}/attachments`, {
    method: 'POST',
    headers: { authorization: `Bearer ${state.app.token}` },
    body: form,
  })
  assert.equal(uploaded.status, 202)
  await eventually(
    () => evaluate(`document.querySelector('.attachment-row')?.dataset.state === 'ready'`),
    'Browser did not show the ready attachment from the draft notice',
  )
})

test('A draft save after a change in another client gets DRAFT_CONFLICT, keeps the typed text and does not send again', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-draft-conflict-'))
  const state = {}
  t.after(async () => {
    try {
      await closeBrowser(state.session)
      if (state.app) await state.app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  state.session = await openBrowser(dir)
  state.app = await startLocalWeb({ dataDir: join(dir, 'data'), home: join(dir, 'home') })
  const { protocol, evaluate } = state.session
  const headers = { authorization: `Bearer ${state.app.token}`, 'content-type': 'application/json' }
  const created = await fetch(`${state.app.origin}/api/sessions`, {
    method: 'POST',
    headers,
    body: '{}',
  })
  const sessionId = (await created.json()).sessionId
  await protocol.call('Page.enable')
  await protocol.call('Page.navigate', { url: `${state.app.origin}/chats/${sessionId}#token=${state.app.token}` })
  await eventually(
    () =>
      evaluate(
        `sessionStorage.getItem('deckagent-session') === '${sessionId}' && !!document.querySelector('.composer textarea')`,
      ),
    'Chat for draft conflict missing',
  )
  await delay(300)
  await evaluate(`{
    const original = window.fetch;
    window.__draftPuts = 0;
    window.fetch = async (url, init) => {
      if (String(url).endsWith('/draft') && init?.method === 'PUT') window.__draftPuts += 1;
      return original(url, init);
    };
    const input = document.querySelector('.composer textarea');
    input.value = 'Local unsaved edit';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  } true`)
  const remote = await fetch(`${state.app.origin}/api/sessions/${sessionId}/draft`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${state.app.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'Remote edit', expectedRevision: 0 }),
  })
  assert.equal(remote.status, 200)
  await eventually(() => evaluate('window.__draftPuts === 1'), 'Browser did not send the draft save')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.request-status[role=status]')?.textContent.includes('The draft changed on a different screen')`,
      ),
    'Browser did not show the DRAFT_CONFLICT message',
  )
  await delay(400)
  assert.equal(
    await evaluate(`document.querySelector('.composer textarea').value`),
    'Local unsaved edit',
    'DRAFT_CONFLICT must keep the user text',
  )
  assert.equal(await evaluate('window.__draftPuts'), 1, 'The Browser must not send a stale draft write again')
})

const freeResearchUsage = {
  key: { usage: 0, limit: null },
  account: { current_plan: 'Researcher', plan_usage: 0, plan_limit: 1000, paygo_usage: 0, paygo_limit: null },
}

test('Browser updates research controls and theme from a preferences notice on /api/changes', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-preferences-changes-'))
  const state = {}
  t.after(async () => {
    try {
      await closeBrowser(state.session)
      if (state.app) await state.app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  state.session = await openBrowser(dir)
  state.app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    home: join(dir, 'home'),
    researchAccess: { key: 'notice-research-key', fetch: async () => Response.json(freeResearchUsage) },
  })
  const { protocol, evaluate } = state.session
  await protocol.call('Page.enable')
  await protocol.call('Page.navigate', { url: `${state.app.origin}/#token=${state.app.token}` })
  await eventually(
    () => evaluate(`!!document.querySelector('.public-research-choice:not(:disabled)')`),
    'Browser did not enable research from startup env key',
  )
  await delay(300)
  const headers = { authorization: `Bearer ${state.app.token}`, 'content-type': 'application/json' }
  const removed = await fetch(`${state.app.origin}/api/research`, {
    method: 'DELETE',
    headers,
    body: JSON.stringify({ expectedVersion: 0 }),
  })
  assert.equal(removed.status, 200)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.public-research-choice').disabled && !!document.querySelector('[data-menu-item="research-setup"]')`,
      ),
    'Browser did not disable research after preferences notice',
  )
  const themed = await fetch(`${state.app.origin}/api/preferences`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ theme: 'dark', expectedVersion: 1 }),
  })
  assert.equal(themed.status, 200)
  await eventually(
    () => evaluate(`document.documentElement.classList.contains('dark')`),
    'Browser did not apply dark theme after preferences notice',
  )
})

test('A research save after a change in another client gets PREFERENCES_STALE, refreshes settings and does not send again', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-preferences-stale-'))
  const state = {}
  let tavilyCalls = 0
  t.after(async () => {
    try {
      await closeBrowser(state.session)
      if (state.app) await state.app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  state.session = await openBrowser(dir)
  state.app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    home: join(dir, 'home'),
    researchAccess: {
      key: 'stale-research-key',
      fetch: async () => {
        tavilyCalls += 1
        return Response.json(freeResearchUsage)
      },
    },
  })
  const { protocol, evaluate } = state.session
  await protocol.call('Page.enable')
  await protocol.call('Page.navigate', { url: `${state.app.origin}/#token=${state.app.token}` })
  await eventually(
    () => evaluate(`!!document.querySelector('.public-research-choice:not(:disabled)')`),
    'Browser boot failed',
  )
  await delay(300)
  await evaluate(`document.querySelector('.account-trigger').click();true`)
  await eventually(
    () => evaluate(`!!document.querySelector('#account-menu:not([hidden])')`),
    'Settings menu did not open',
  )
  await evaluate(
    `[...document.querySelectorAll('#account-menu button')].find(b=>b.textContent.includes('Models & Runtimes')).click(); true`,
  )
  await eventually(
    () => evaluate(`location.pathname === '/settings/models' && !!document.querySelector('.settings-dialog[open]')`),
    'Settings did not open',
  )
  await evaluate(`document.querySelector('[data-settings-section="search"]').click(); true`)
  await eventually(() => evaluate(`!!document.querySelector('.research-settings')`), 'Tavily settings missing')
  await evaluate(
    `{const input=document.querySelector('.research-settings input[type=password]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'typed-in-dialog');input.dispatchEvent(new Event('input',{bubbles:true}))} true`,
  )
  const headers = { authorization: `Bearer ${state.app.token}`, 'content-type': 'application/json' }
  const remote = await fetch(`${state.app.origin}/api/research`, {
    method: 'DELETE',
    headers,
    body: JSON.stringify({ expectedVersion: 0 }),
  })
  assert.equal(remote.status, 200)
  await eventually(
    () =>
      evaluate(`document.querySelector('[data-settings-item="research:tavily"] small')?.textContent === 'Not set up'`),
    'Browser did not receive the preferences notice',
  )
  assert.equal(
    await evaluate(`document.querySelector('.research-settings input[type=password]').value`),
    'typed-in-dialog',
    'A preferences notice must not clear the open research input',
  )
  await evaluate(`{
    const original = window.fetch;
    window.__researchWrites = 0;
    window.__settingsReadsAfterSubmit = 0;
    window.fetch = async (url, init) => {
      if (String(url).endsWith('/api/research') && init?.method === 'PUT') window.__researchWrites += 1;
      if (String(url).endsWith('/api/settings') && (!init?.method || init.method === 'GET') && window.__researchWrites > 0) window.__settingsReadsAfterSubmit += 1;
      return original(url, init);
    };
    [...document.querySelectorAll('.research-settings button')].find(b=>b.textContent==='Check and save the key').click();
  } true`)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.research-settings [role=alert]')?.textContent.includes('changed in a different place')`,
      ),
    'Browser did not show the PREFERENCES_STALE message',
  )
  await delay(300)
  assert.equal(
    await evaluate('window.__settingsReadsAfterSubmit'),
    1,
    'Browser must read settings after the stale submission',
  )
  assert.equal(await evaluate('window.__researchWrites'), 1, 'Browser must not send the stale research write again')
  assert.equal(tavilyCalls, 0, 'A stale research save must not call Tavily')
})

test('Browser updates Brief and Outline views from brief and outline notices on /api/sessions/:sessionId/changes', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-brief-outline-changes-'))
  const state = {}
  t.after(async () => {
    try {
      await closeBrowser(state.session)
      if (state.app) await state.app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  state.session = await openBrowser(dir)
  state.app = await startLocalWeb({ dataDir: join(dir, 'data'), home: join(dir, 'home') })
  const { protocol, evaluate } = state.session
  const headers = { authorization: `Bearer ${state.app.token}`, 'content-type': 'application/json' }
  const created = await fetch(`${state.app.origin}/api/sessions`, {
    method: 'POST',
    headers,
    body: '{}',
  })
  const sessionId = (await created.json()).sessionId
  await protocol.call('Page.enable')
  await protocol.call('Page.navigate', { url: `${state.app.origin}/chats/${sessionId}#token=${state.app.token}` })
  await eventually(
    () =>
      evaluate(
        `sessionStorage.getItem('deckagent-session') === '${sessionId}' && !!document.querySelector('.deck-workflow')`,
      ),
    'Chat for Brief and Outline notices missing',
  )
  await delay(300)
  const first = await fetch(`${state.app.origin}/api/sessions/${sessionId}/brief`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ expectedVersion: 0, draft: brief() }),
  })
  assert.equal(first.status, 200)
  await eventually(
    () => evaluate(`document.querySelector('.deck-workflow details summary')?.textContent?.includes('v1') === true`),
    'Browser did not refresh Brief from brief notice',
  )
  const updated = brief()
  updated.topic = 'Updated Brief Topic'
  const second = await fetch(`${state.app.origin}/api/sessions/${sessionId}/brief`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ expectedVersion: 1, draft: updated }),
  })
  assert.equal(second.status, 200)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.deck-workflow details summary')?.textContent?.includes('v2') === true && document.querySelector('.deck-workflow details').textContent.includes('Updated Brief Topic')`,
      ),
    'Browser did not show second Brief version from brief notice',
  )
})

test('the navigation resizes by drag and keys, remembers its width, and gives it back when collapsed or narrow', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-navigation-width-'))
  let app, session
  t.after(async () => {
    try {
      await closeBrowser(session)
      if (app) await app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  app = await startLocalWeb({ dataDir: join(dir, 'data'), home: join(dir, 'home') })
  await protocol.call('Page.enable')
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () => evaluate(`!!document.querySelector('.workspace-controls [data-part=pick]')`),
    'Workspace list not shown',
  )
  const divider = `document.querySelector('[role=separator][aria-label="Resize the navigation"]')`
  const width = () => evaluate(`Math.round(document.querySelector('.chat-navigation').getBoundingClientRect().width)`)
  const widthIs = async (expected, message) =>
    eventually(async () => (await width()) === expected, `${message}: ${await width()} pixels, not ${expected}`)
  const mouse = (type, x, y, buttons) =>
    protocol.call('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: buttons || type === 'mouseReleased' ? 'left' : 'none',
      buttons,
      clickCount: 1,
    })
  const dragTo = async to => {
    const from = await evaluate(`${divider}.getBoundingClientRect().left`)
    await mouse('mouseMoved', from, 300, 0)
    await mouse('mousePressed', from, 300, 1)
    for (const step of [0.25, 0.5, 0.75, 1]) await mouse('mouseMoved', from + (to - from) * step, 300, 1)
    await mouse('mouseReleased', to, 300, 0)
  }
  const press = async key => {
    const code = { ArrowRight: 39, End: 35 }[key]
    await protocol.call('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code })
    await protocol.call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code })
  }

  assert.equal(await width(), 236, 'The navigation starts at the width of the stylesheet')
  assert.equal(await evaluate(`${divider}.getAttribute('aria-valuemin')`), '200')
  assert.equal(await evaluate(`${divider}.getAttribute('aria-valuemax')`), '480')
  await dragTo(236 + 120)
  await widthIs(356, 'A drag to the right makes the navigation wider')
  await dragTo(1500)
  await widthIs(480, 'The navigation stops at its widest')
  await dragTo(20)
  await widthIs(200, 'The navigation stops at its narrowest')
  await dragTo(300)
  await widthIs(300, 'The last drag sets the width')
  await eventually(
    () => evaluate(`localStorage.getItem('deckagent-nav-width') === '300'`),
    'The release of the drag keeps the width',
  )
  await protocol.call('Page.reload')
  await eventually(() => evaluate(`!!document.querySelector('.workspace-controls [data-part=pick]')`), 'Reload failed')
  await widthIs(300, 'A reload keeps the width')
  await evaluate(`${divider}.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); true`)
  await widthIs(236, 'A double press gives back the width of the stylesheet')
  await eventually(
    () => evaluate(`localStorage.getItem('deckagent-nav-width') === null`),
    'The reset forgets the width',
  )
  await evaluate(`${divider}.focus(); true`)
  await press('ArrowRight')
  await widthIs(252, 'The right arrow makes the navigation 16 pixels wider')
  await press('End')
  await widthIs(480, 'End goes to the widest')
  await evaluate(`document.querySelector('.nav-toggle').click(); true`)
  await widthIs(64, 'A collapsed navigation has its own width')
  assert.equal(await evaluate(`getComputedStyle(${divider}).display`), 'none', 'The divider is hidden when collapsed')
  await evaluate(`document.querySelector('.nav-toggle').click(); true`)
  await widthIs(480, 'An open navigation takes the width of the user again')
  await protocol.call('Emulation.setDeviceMetricsOverride', {
    width: 600,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await widthIs(600, 'The narrow layout gives the navigation the whole width')
  assert.equal(
    await evaluate(`getComputedStyle(${divider}).display`),
    'none',
    'The divider is hidden on a narrow screen',
  )
})

test('selected interview answers go to DeckAgent as a selection, not as text in the composer', {
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-answers-'))
  let app, session
  const endpoint = await modelsEndpoint()
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await endpoint.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    ...fixtureProvider('interactive'),
    openCode: fakeOpenCode(dir),
  })
  const created = await (
    await fetch(`${app.origin}/api/sessions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ selection: { provider: 'fixture', model: 'interactive' } }),
    })
  ).json()
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () =>
      evaluate(`!!document.querySelector('.chat-navigation [data-session-id="${created.sessionId}"]:not(:disabled)')`),
    'Answer chat missing',
  )
  await chooseChat(evaluate, created.sessionId)
  await eventually(
    () => evaluate(`document.querySelector('[aria-label="Select model"]')?.disabled === false`),
    'Chat not ready for model selection',
  )
  await evaluate(`document.querySelector('[aria-label="Select model"]').click(); true`)
  await eventually(
    () => evaluate(`!!document.querySelector('[data-provider-group="fixture"] button[title="interactive"]')`),
    'Model popover empty',
  )
  await evaluate(`document.querySelector('[data-provider-group="fixture"] button[title="interactive"]').click(); true`)
  await chooseOption(evaluate, 'mode', 'deck')
  await eventually(
    () => evaluate(`!!document.querySelector('[data-question="audience"] [data-value="Beginners"]')`),
    'Interview card missing',
  )
  // Watch the request body that the Browser sends.
  await evaluate(`{
    window.__requests = [];
    const send = window.fetch.bind(window);
    window.fetch = (url, init) => {
      if (String(url).endsWith('/api/requests') && init?.method === 'POST') window.__requests.push(JSON.parse(init.body));
      return send(url, init);
    };
  } true`)
  await evaluate(`document.querySelector('[data-question="audience"] [data-value="Beginners"]').click(); true`)
  assert.equal(await evaluate(`document.querySelector('.composer textarea').value`), '', 'A selection writes no text')
  // A skip sends no answer, so it waits until the selection is sent.
  await evaluate(
    `[...document.querySelectorAll('.deck-workflow button')].find(b => b.textContent === 'Skip the remaining questions').click(); true`,
  )
  await eventually(
    () => evaluate(`document.querySelector('.request-status')?.textContent.includes('before you skip')`),
    'Skip did not ask to send the selection first',
  )
  assert.equal(await evaluate(`window.__requests.length`), 0)
  await eventually(
    () => evaluate(`document.querySelector('.send-action').getAttribute('aria-disabled') === 'false'`),
    'Send is not offered for a selection without text',
  )
  await evaluate(`document.querySelector('.send-action').click(); true`)
  await eventually(() => evaluate(`window.__requests.length === 1`), 'The selection was not sent')
  const body = await evaluate(`window.__requests[0]`)
  assert.equal(body.input, '')
  assert.deepEqual(body.deck.answers, [{ topic: 'audience', value: 'Beginners' }])
  await eventually(
    () =>
      evaluate(
        `[...document.querySelectorAll('.conversation [data-role="user"], .conversation .message-user, .conversation article')].some(n => n.textContent.includes('Selected answers:') && n.textContent.includes('Audience: Beginners'))`,
      ),
    'The history does not show the selected answers',
    { describe: () => evaluate(`document.querySelector('.conversation')?.innerText.slice(0, 400)`) },
  )
  assert.equal(await evaluate(`document.querySelector('.composer textarea').value`), '')
  assert.equal(await evaluate(`document.querySelectorAll('[data-answered]').length`), 0, 'A sent selection is cleared')
})

test('Wave 2 browser shell: onboarding dismissal, inline chat CRUD via ConfirmDialog, Ctrl+K palette search and unified Settings sections', {
  timeout: 90000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-wave2-shell-'))
  let app, session
  t.after(async () => {
    try {
      await closeBrowser(session)
      if (app) await app.close()
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })
  const database = join(dir, 'data', 'db')
  const chats = openSessionStore(join(database, 'sessions.sqlite'))
  for (const [id, text] of [
    ['wave2-chat', 'Wave two chat for the sidebar'],
    ['palette-chat', 'Unique palette needle term in history'],
  ]) {
    await chats.open(id)
    await chats.append(id, [
      { role: 'user', content: text },
      { role: 'assistant', content: `Saved ${id}` },
    ])
  }
  chats.close()
  session = await openBrowser(dir)
  const { protocol, evaluate } = session
  app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    home: join(dir, 'home'),
    openCode: fakeOpenCode(dir),
    claudeCode: { env: {} },
    codex: { env: {} },
  })
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${app.origin}/api/${path}`, {
      method,
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    assert.equal(response.ok, true, `${method} ${path} failed`)
    return response.json()
  }
  await protocol.call('Page.navigate', { url: `${app.origin}/#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `!!document.querySelector('.workspace-page-title') && !!document.querySelector('.chat-navigation [data-session-id="wave2-chat"]')`,
      ),
    'Browser boot failed',
  )

  // First-run onboarding checklist is dismissed and the Host keeps that choice after reload.
  await eventually(
    () => evaluate(`!!document.querySelector('[data-slot="onboarding-card"]')`),
    'Onboarding card missing',
  )
  assert.equal(
    await evaluate(`document.querySelector('[data-slot="onboarding-card"]').textContent.includes('Set up DeckAgent')`),
    true,
  )
  await evaluate(
    `[...document.querySelectorAll('[data-slot="onboarding-card"] button')].find(b=>b.textContent==='Dismiss').click(); true`,
  )
  await eventually(
    () => evaluate(`!document.querySelector('[data-slot="onboarding-card"]')`),
    'Onboarding card did not close',
  )
  await eventually(
    async () => (await api('preferences')).onboardingDismissed === true,
    'Onboarding dismissal not saved',
  )
  await protocol.call('Page.reload')
  await eventually(() => evaluate(`!!document.querySelector('.workspace-page-title')`), 'Reload failed')
  assert.equal(
    await evaluate(`!!document.querySelector('[data-slot="onboarding-card"]')`),
    false,
    'Dismissed onboarding must stay hidden after reload',
  )

  // Inline chat rename from the sidebar `...` menu.
  await eventually(
    () => evaluate(`!!document.querySelector('[data-chat-actions="wave2-chat"]')`),
    'Chat actions button missing',
  )
  await evaluate(`document.querySelector('[data-chat-actions="wave2-chat"]').click(); true`)
  await eventually(
    () => evaluate(`!!document.querySelector('[role=menu]:not([hidden]) [data-action="rename-chat"]')`),
    'Chat actions menu missing',
  )
  await evaluate(`document.querySelector('[role=menu]:not([hidden]) [data-action="rename-chat"]').click(); true`)
  await eventually(() => evaluate(`!!document.querySelector('[aria-label="Chat name"]')`), 'Rename field missing')
  await evaluate(`{
    const input = document.querySelector('[aria-label="Chat name"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Renamed wave2 chat');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  } true`)
  await eventually(
    () =>
      evaluate(`document.querySelector('[data-session-id="wave2-chat"] strong')?.textContent === 'Renamed wave2 chat'`),
    'Inline rename did not show',
  )
  await eventually(
    async () => (await api('sessions')).find(chat => chat.sessionId === 'wave2-chat')?.title === 'Renamed wave2 chat',
    'Inline rename was not saved',
  )

  // Chat deletion goes through `<ConfirmDialog>`; Cancel leaves the chat, confirm deletes it.
  await evaluate(`document.querySelector('[data-chat-actions="wave2-chat"]').click(); true`)
  await eventually(
    () => evaluate(`!!document.querySelector('[role=menu]:not([hidden]) [data-action="delete-chat"]')`),
    'Delete chat action missing',
  )
  await evaluate(`document.querySelector('[role=menu]:not([hidden]) [data-action="delete-chat"]').click(); true`)
  await eventually(
    () =>
      evaluate(`document.querySelector('#confirm-dialog-title')?.textContent === 'Delete chat “Renamed wave2 chat”?'`),
    'Delete confirmation missing',
  )
  await confirmDialog(evaluate, 'Cancel')
  assert.equal(
    await evaluate(`!!document.querySelector('[data-session-id="wave2-chat"]')`),
    true,
    'Cancel must keep the chat',
  )
  await evaluate(`document.querySelector('[data-chat-actions="wave2-chat"]').click(); true`)
  await eventually(
    () => evaluate(`!!document.querySelector('[role=menu]:not([hidden]) [data-action="delete-chat"]')`),
    'Delete chat action missing again',
  )
  await evaluate(`document.querySelector('[role=menu]:not([hidden]) [data-action="delete-chat"]').click(); true`)
  await confirmDialog(evaluate, 'Delete chat')
  await eventually(
    () => evaluate(`!document.querySelector('[data-session-id="wave2-chat"]')`),
    'Deleted chat stayed in the sidebar',
  )
  await eventually(
    async () => !(await api('sessions')).some(chat => chat.sessionId === 'wave2-chat'),
    'Chat deletion was not saved',
  )

  // Ctrl+K palette searches titles and history, then opens the selected chat.
  await api('sessions/palette-chat', 'PATCH', { title: 'Palette needle chat' })
  await eventually(
    () =>
      evaluate(
        `document.querySelector('[data-session-id="palette-chat"] strong')?.textContent === 'Palette needle chat'`,
      ),
    'Palette chat title did not update',
  )
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); true`)
  const paletteInput = `document.querySelector('dialog[open] [role=combobox][aria-label="Command palette"]')`
  await eventually(() => evaluate(`!!${paletteInput}`), 'Command palette did not open')
  await evaluate(`{
    const input = ${paletteInput};
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'needle');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  } true`)
  await eventually(
    () =>
      evaluate(
        `document.querySelector('[role=group][aria-label="Chat matches"]')?.textContent.includes('Palette needle chat')`,
      ),
    'Palette FTS match missing',
  )
  await evaluate(
    `[...document.querySelectorAll('[role=option]')].find(option => option.textContent.includes('Palette needle chat')).click(); true`,
  )
  await eventually(
    () => evaluate(`sessionStorage.getItem('deckagent-session') === 'palette-chat'`),
    'Palette did not open the matched chat',
  )

  // Unified Settings sections live on /settings/:section.
  await protocol.call('Page.navigate', { url: `${app.origin}/settings/general#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `location.pathname === '/settings/general' && !!document.querySelector('.settings-dialog[open]') && document.querySelector('[data-settings-section="general"]')?.getAttribute('aria-pressed') === 'true'`,
      ),
    'General settings route missing',
  )
  assert.equal(await evaluate(`document.querySelector('.settings-title h3')?.textContent === 'General'`), true)
  assert.equal(await evaluate(`!!document.querySelector('#general-default-model')`), true)
  await evaluate(`document.querySelector('[data-settings-section="diagnostics"]').click(); true`)
  await eventually(
    () =>
      evaluate(
        `location.pathname === '/settings/diagnostics' && document.querySelector('[data-settings-section="diagnostics"]')?.getAttribute('aria-pressed') === 'true'`,
      ),
    'Diagnostics settings route missing',
  )
  await eventually(
    () =>
      evaluate(
        `[...document.querySelectorAll('.settings-dialog button')].some(button => button.textContent.includes('Export diagnostics'))`,
      ),
    'Diagnostics export control missing',
  )
})

test('Wave 3 Settings renders three runtimes and expanded presets, and saves a configured MCP server', {
  timeout: 90000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-wave3-settings-ui-'))
  let app, session
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  app = await startLocalWeb({ dataDir: join(dir, 'data'), home: join(dir, 'home') })
  session = await openBrowser(dir)
  const { protocol, evaluate, pageErrors, cspViolations } = session
  await protocol.call('Runtime.enable')
  await protocol.call('Log.enable')
  await protocol.call('Page.enable')

  await protocol.call('Page.navigate', { url: `${app.origin}/settings/models#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `location.pathname === '/settings/models' && !!document.querySelector('.settings-dialog[open]') && document.querySelectorAll('[data-runtime-card]').length === 3`,
      ),
    'Wave 3 Models settings or runtime cards missing',
    {
      describe: () => evaluate(`({path:location.pathname,text:document.body.innerText.slice(0,600)})`),
    },
  )
  const cards = await evaluate(`(() => {
    const result = {};
    for (const card of document.querySelectorAll('[data-runtime-card]')) result[card.dataset.runtimeCard] = card.textContent;
    return result;
  })()`)
  assert.match(cards.opencode, /OpenCode \(API Keys\)/)
  assert.match(cards['claude-code'], /Claude Code \(Subscription\)/)
  assert.match(cards.codex, /Codex CLI \(Subscription\)/)
  await eventually(
    () => evaluate(`document.querySelectorAll('.settings-start .settings-choice').length >= 13`),
    'Expanded provider presets missing',
  )
  const presets = await evaluate(
    `[...document.querySelectorAll('.settings-start .settings-choice')].map(button => button.querySelector('span')?.textContent)`,
  )
  for (const name of [
    'OpenAI',
    'Anthropic',
    'Google Gemini',
    'DeepSeek',
    'OpenRouter',
    'Azure OpenAI',
    'Ollama',
    'LM Studio',
    'vLLM',
    'xAI',
    'Mistral',
    'Groq',
    'Custom model API',
  ])
    assert.ok(presets.includes(name), `Provider preset ${name} is missing`)
  await evaluate(
    `[...document.querySelectorAll('.settings-start .settings-choice')].find(button => button.textContent.startsWith('Azure OpenAI')).click(); true`,
  )
  await eventually(
    () => evaluate(`!!document.querySelector('[aria-label="API version"]')`),
    'Azure preset form missing',
  )
  assert.equal(await evaluate(`document.querySelector('[aria-label="API version"]').value`), '2024-10-21')

  await protocol.call('Page.navigate', { url: `${app.origin}/settings/mcp#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `location.pathname === '/settings/mcp' && !!document.querySelector('.settings-dialog[open]') && !!document.querySelector('[aria-label="Custom remote server"]')`,
      ),
    'MCP settings or templates missing',
    {
      describe: () => evaluate(`({path:location.pathname,text:document.body.innerText.slice(0,600)})`),
    },
  )
  const templates = await evaluate(
    `[...document.querySelectorAll('.settings-dialog nav[aria-label="MCP servers"] button[aria-pressed]')].map(button => button.getAttribute('aria-label'))`,
  )
  for (const name of ['Notion', 'Figma', 'Linear', 'GitHub', 'Custom remote server', 'Custom local server'])
    assert.ok(templates.includes(name), `MCP template ${name} is missing`)
  await evaluate(`document.querySelector('[aria-label="Custom remote server"]').click(); true`)
  await eventually(() => evaluate(`!!document.querySelector('[aria-label="Server ID"]')`), 'MCP server form missing')
  // Set fields by their exact aria-label attributes.
  const fillField = (label, value) =>
    evaluate(`{
      const input = document.querySelector('[aria-label="${label}"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
    } true`)
  await fillField('Server ID', 'browser-mcp')
  await fillField('Display name', 'Browser MCP')
  await fillField('Server URL', 'https://example.com/mcp')
  await evaluate(`{
    const select = document.querySelector('[aria-label="Authentication"]');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'none');
    select.dispatchEvent(new Event('change', { bubbles: true }));
  } true`)
  await evaluate(`document.querySelector('.settings-dialog form.settings-form').requestSubmit(); true`)
  await eventually(async () => {
    const response = await fetch(`${app.origin}/api/mcp/servers`, {
      headers: { authorization: `Bearer ${app.token}` },
    })
    const body = await response.json()
    return body.servers.some(server => server.id === 'browser-mcp')
  }, 'MCP server was not saved through Settings')
  const servers = await (
    await fetch(`${app.origin}/api/mcp/servers`, { headers: { authorization: `Bearer ${app.token}` } })
  ).json()
  const saved = servers.servers.find(server => server.id === 'browser-mcp')
  assert.equal(saved.label, 'Browser MCP')
  assert.equal(saved.url, 'https://example.com/mcp')
  assert.equal(saved.authMode, 'none')
  assert.equal(saved.transport, 'http')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('.settings-dialog nav[aria-label="MCP servers"]')?.textContent.includes('Browser MCP') && !!document.querySelector('[aria-label="Enabled: Browser MCP"]')`,
      ),
    'Saved MCP server missing from the list',
  )
  assert.equal(await evaluate(`!!document.querySelector('.settings-dialog [role=alert]')`), false)
  assert.deepEqual(pageErrors, [])
  assert.deepEqual(cspViolations, [])
})

test('Wave 3 Browser uses Plan and Research modes, permission mode, multi-scope approval and linked folders', {
  timeout: 90000,
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-wave3-chat-ui-'))
  const outside = join(dir, 'outside-ui.txt')
  const linkedFolder = join(dir, 'linked-ui')
  await writeFile(outside, 'outside ui marker')
  await mkdir(linkedFolder, { recursive: true })
  let app, session
  t.after(async () => {
    await closeBrowser(session)
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  session = await openBrowser(dir)
  const { protocol, evaluate, pageErrors, cspViolations } = session
  await protocol.call('Runtime.enable')
  await protocol.call('Log.enable')
  await protocol.call('Page.enable')
  app = await startLocalWeb({
    dataDir: join(dir, 'data'),
    home: join(dir, 'home'),
    ...fixtureProvider('wave3'),
    openCode: fakeOpenCode(dir),
  })
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${app.origin}/api/${path}`, {
      method,
      headers: { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    assert.equal(response.ok, true, `${method} ${path} failed with ${response.status}`)
    return response.json()
  }
  const chat = await api('sessions', 'POST', { selection: { provider: 'fixture', model: 'wave3' } })
  const request = await api('requests', 'POST', { sessionId: chat.sessionId, input: `[mcp-external] ${outside}` })
  await eventually(async () => (await api(`requests/${request.requestId}`)).pendingApproval, 'Approval was not saved')

  await protocol.call('Page.navigate', { url: `${app.origin}/chats/${chat.sessionId}#token=${app.token}` })
  await eventually(
    () =>
      evaluate(
        `sessionStorage.getItem('deckagent-session') === ${JSON.stringify(chat.sessionId)} && !!document.querySelector('.step-approval:not([hidden])')`,
      ),
    'Wave 3 chat approval missing',
    {
      describe: () => evaluate(`document.body.innerText.slice(-900)`),
    },
  )

  const visibleApproval = `document.querySelector('.step-approval:not([hidden])')`
  assert.equal(await evaluate(`${visibleApproval}.getAttribute('data-approval-operation')`), 'read-file')
  assert.equal(
    await evaluate(`!!${visibleApproval}.querySelector('textarea[aria-label="Message for the agent (optional)"]')`),
    true,
  )
  const labels = await evaluate(
    `[...${visibleApproval}.querySelectorAll('button')].map(button => button.textContent.trim())`,
  )
  for (const label of ['Allow once', 'Allow in chat', 'Allow in workspace', 'Link folder', 'Refuse'])
    assert.ok(labels.includes(label), `Approval button ${label} is missing`)
  await evaluate(`{
    const input = ${visibleApproval}.querySelector('textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'Use local files');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    [...${visibleApproval}.querySelectorAll('button')].find(button => button.textContent.trim() === 'Refuse').click();
  } true`)
  await eventually(
    async () => (await api(`requests/${request.requestId}`)).status === 'completed',
    'Refused request did not continue',
  )
  const db = new DatabaseSync(join(app.dataDir, 'db', 'sessions.sqlite'))
  try {
    const approval = db
      .prepare('SELECT state, decision_scope, guidance FROM request_approvals WHERE request_id = ?')
      .get(request.requestId)
    assert.deepEqual({ ...approval }, { state: 'refused', decision_scope: null, guidance: 'Use local files' })
  } finally {
    db.close()
  }

  await eventually(
    () => evaluate(`!!document.querySelector('[data-choice="mode"]:not(:disabled)')`),
    'Conversation mode is not ready after the request completes',
  )
  await chooseOption(evaluate, 'mode', 'plan')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('[data-choice="mode"]')?.getAttribute('aria-label') === 'Conversation mode: Plan' && !!document.querySelector('[data-plan-read-only]')`,
      ),
    'Plan mode chip or read-only badge missing',
  )
  await chooseOption(evaluate, 'mode', 'research')
  await eventually(
    () =>
      evaluate(
        `document.querySelector('[data-choice="mode"]')?.getAttribute('aria-label') === 'Conversation mode: Research' && !document.querySelector('[data-plan-read-only]')`,
      ),
    'Research mode chip missing',
  )

  await evaluate(`{
    const select = document.querySelector('select[aria-label="Permission mode"]');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'auto-read');
    select.dispatchEvent(new Event('change', { bubbles: true }));
  } true`)
  await eventually(
    async () => (await api('sessions')).find(item => item.sessionId === chat.sessionId)?.permissionMode === 'auto-read',
    'Permission mode did not save',
  )
  await eventually(
    () => evaluate(`document.querySelector('select[aria-label="Permission mode"]').value === 'auto-read'`),
    'Permission mode control did not show auto-read',
  )

  await workspaceAction(evaluate, 'linked-folders')
  await eventually(
    () => evaluate(`!!document.querySelector('#linked-folders-title')`),
    'Linked folders dialog did not open',
    {
      describe: () => evaluate(`document.body.innerText.slice(-600)`),
    },
  )
  assert.equal(await evaluate(`document.querySelector('#linked-folders-title').textContent`), 'Linked folders')
  assert.equal(await evaluate(`document.body.innerText.includes('This workspace has no linked folders.')`), true)
  await evaluate(`{
    const dialog = document.querySelector('#linked-folders-title').closest('dialog');
    const input = dialog.querySelector('input[aria-label="Folder path"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(linkedFolder)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  } true`)
  await eventually(
    () =>
      evaluate(
        `!document.querySelector('#linked-folders-title').closest('dialog').querySelector('button[type="submit"]').disabled`,
      ),
    'Linked folder add button stayed disabled',
  )
  await evaluate(
    `document.querySelector('#linked-folders-title').closest('dialog').querySelector('form').requestSubmit(); true`,
  )
  await eventually(
    () =>
      evaluate(`document.querySelector('#linked-folders-title').closest('dialog').textContent.includes('linked-ui')`),
    'Linked folder was not added in the dialog',
  )
  await eventually(async () => {
    const list = await api('workspaces')
    const workspace = list.workspaces.find(item => item.id === list.selectedId)
    return workspace?.linkedFolders?.some(folder => folder.name === 'linked-ui')
  }, 'Linked folder not saved by the Host')
  await evaluate(`{
    const dialog = document.querySelector('#linked-folders-title').closest('dialog');
    [...dialog.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === 'Close').click();
  } true`)
  await eventually(
    () => evaluate(`!document.querySelector('#linked-folders-title')`),
    'Linked folders dialog did not close',
  )
  assert.deepEqual(pageErrors, [])
  assert.deepEqual(cspViolations, [])
})
