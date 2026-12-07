/**
 * Tests: the look of apps/web stays the same as the approved screenshots, in the light and the dark theme and at the
 * widths of apps/web/DESIGN.md (390px and 900px) plus a desktop width of 1280px. Screens: the home page of the default
 * workspace with no chat, and the model settings dialog over it.
 * Environment: a real Local Host (startLocalWeb) with a new data folder and no provider, and pinned headless Chrome
 * through scripts/lib/browser-session.mjs. The test command caches the version from environment.json in
 * .local/visual-browser/. It does not use the browser that the user installed. Reduced motion is on. The test pins
 * reduced transparency to no-preference, so Windows accessibility settings do not change the approved scene.
 * The approved Windows images use Cascadia Mono. Each page checks the application's declared monospace stack,
 * then pins its rendered font to Cascadia Mono. Additional fonts installed on the machine cannot change the image.
 * The backdrop is the static `none` gradient, the times
 * of the chat list are replaced by one fixed text, and focus is removed, so that a screenshot does not change between
 * runs. Each screenshot is taken again until two screenshots in a row are the same.
 * Run: corepack pnpm@11.28.5 build, then corepack pnpm@11.28.5 test:ui-visual. The first run downloads the pinned
 * browser. Later runs use the cache. The Host serves apps/web/dist, so a
 * stale build gives stale screenshots.
 * Expected values source: the PNG files in e2e/fixtures/ui-visual/<platform>/. A person approved each file by looking at
 * it. environment.json in the same folder records the browser and the OS that made them. Fonts and the blur render
 * differently in other browsers and OS versions, so the test stops with a clear message when the browser or the OS is
 * not the recorded one.
 * Change the look on purpose: run with UPDATE_UI_BASELINE=1, look at each new PNG, and commit the PNG files with the
 * change. On a failure the test writes the actual screenshot and a diff image (different pixels in red) to a temporary
 * folder and prints the folder. When a screen does not become ready or does not stop changing, the test keeps the
 * screenshot of that moment as <name>.error.png in the same folder.
 * Break-once (at commit 297e9c5): with --ink of the light theme in apps/web/src/styles/legacy.css changed from #1d1d1f
 * to #2d2d2f and the Browser built again, the five light screenshots failed with 2163 to 4216 different pixels. With
 * --primary of apps/web/src/styles/app.css changed from #0066cc to #0075cc, no screenshot failed, because these two
 * screens do not use --primary. With a ready selector that matches nothing, each screen of it failed and left an
 * .error.png file. With each change removed and the Browser built again, all passed.
 * Changing --mono to Arial before font normalization fails the declared-stack assertion.
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { release, tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { startLocalWeb } from '@deckagent/host'
import { browserSession } from '../scripts/lib/browser-session.mjs'
import { visualBrowser } from '../scripts/lib/visual-browser.mjs'
import { comparePixels, decodePng, encodePng } from '../scripts/lib/png.mjs'

const UPDATE = process.env.UPDATE_UI_BASELINE === '1'
const BASELINE_DIR = fileURLToPath(new URL(`./fixtures/ui-visual/${process.platform}/`, import.meta.url))

// Agent proposal, waiting for approval: anti-aliasing can move a channel by a few steps, so a pixel counts as
// different only when a channel moves by more than 8 of 255. No different pixel is permitted.
const TOLERANCE = 8
const MAX_DIFFERENT_PIXELS = 0

const THEMES = ['light', 'dark']

// 390px and 900px are the widths that apps/web/DESIGN.md checked. 1280px is an agent proposal for a desktop window.
const SCREENS = [
  { name: 'home', path: '/', widths: [1280, 900, 390], ready: '[aria-label="Conversation mode"]:not(:disabled)' },
  { name: 'settings', path: '/settings', widths: [1280, 390], ready: 'dialog.settings-dialog[open] .settings-choice' },
]

const HEIGHTS = { 1280: 800, 900: 800, 390: 844 }

async function eventually(operation, message) {
  for (let i = 0; i < 200; i++) {
    const value = await operation()
    if (value) return value
    await delay(50)
  }
  throw new Error(message)
}

const environmentOf = async browser => ({
  browser: (await browser.call('Browser.getVersion')).product,
  os: `${process.platform} ${release()}`,
})

async function setTheme(app, theme) {
  const headers = { authorization: `Bearer ${app.token}`, 'content-type': 'application/json' }
  const current = await (await fetch(`${app.origin}/api/preferences`, { headers })).json()
  assert.equal(current.background, 'none', 'The screenshots need the static backdrop')
  const response = await fetch(`${app.origin}/api/preferences`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ theme, expectedVersion: current.version }),
  })
  assert.equal(response.status, 200, `The Host did not save the ${theme} theme`)
}

/** Removes what changes between runs, waits for the page to be still, then takes screenshots until two are the same. */
async function stableScreenshot(browser) {
  let previous
  for (let i = 0; i < 20; i++) {
    await browser.evaluate(`(async () => {
      for (const time of document.querySelectorAll('time')) time.textContent = '01/01/2026, 00:00:00'
      document.activeElement?.blur()
      await document.fonts.ready
      await Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {})))
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return true
    })()`)
    const shot = Buffer.from((await browser.call('Page.captureScreenshot', { format: 'png' })).data, 'base64')
    if (previous?.equals(shot)) return shot
    previous = shot
  }
  throw new Error('The page did not stop changing')
}

test('the web UI looks the same as the approved screenshots', { timeout: 120000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-ui-visual-'))
  let app, browser
  t.after(async () => {
    await browser?.close()
    await app?.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 25, retryDelay: 100 })
  })
  app = await startLocalWeb({ dataDir: join(dir, 'data') })
  browser = await browserSession({ executable: visualBrowser().executable })
  await browser.call('Network.setBlockedURLs', { urls: [] })
  await browser.call('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-reduced-motion', value: 'reduce' },
      { name: 'prefers-reduced-transparency', value: 'no-preference' },
    ],
  })
  assert.equal(await browser.evaluate(`matchMedia('(prefers-reduced-transparency: reduce)').matches`), false)

  const environment = await environmentOf(browser)
  const environmentFile = join(BASELINE_DIR, 'environment.json')
  if (UPDATE) {
    await mkdir(BASELINE_DIR, { recursive: true })
    await writeFile(environmentFile, `${JSON.stringify(environment, null, 2)}\n`)
  } else {
    assert.ok(
      existsSync(environmentFile),
      `No approved screenshots for ${process.platform}. Run with UPDATE_UI_BASELINE=1 and look at each PNG in ${BASELINE_DIR}.`,
    )
    const recorded = JSON.parse(await readFile(environmentFile, 'utf8'))
    assert.deepEqual(
      environment,
      recorded,
      'The browser or the OS is not the one that made the approved screenshots. Make them again with UPDATE_UI_BASELINE=1 on this machine, look at each PNG, and commit them.',
    )
  }

  const output = join(tmpdir(), `deckagent-ui-visual-output-${Date.now()}`)
  for (const theme of THEMES) {
    await setTheme(app, theme)
    for (const screen of SCREENS) {
      for (const width of screen.widths) {
        const name = `${screen.name}-${theme}-${width}`
        await t.test(name, async () => {
          let shot
          try {
            await browser.resize(width, HEIGHTS[width])
            await browser.call('Page.navigate', { url: `${app.origin}${screen.path}#token=${app.token}` })
            await eventually(
              () =>
                browser.evaluate(
                  `document.documentElement.classList.contains('dark') === ${theme === 'dark'} && !!document.querySelector(${JSON.stringify(screen.ready)})`,
                ),
              `${name} did not become ready`,
            )
            const monoStack = await browser.evaluate(`(() => {
              const declared = getComputedStyle(document.documentElement).getPropertyValue('--mono');
              const style = document.createElement('span').style;
              style.fontFamily = declared;
              return style.fontFamily;
            })()`)
            assert.equal(monoStack, 'ui-monospace, "SF Mono", "Cascadia Mono", Consolas, monospace')
            const inlineFont = await browser.evaluate(`(() => {
              const style = document.documentElement.style;
              const previous = { value: style.getPropertyValue('--mono'), priority: style.getPropertyPriority('--mono') };
              style.setProperty('--mono', '"Cascadia Mono"');
              return previous;
            })()`)
            try {
              shot = await stableScreenshot(browser)
            } finally {
              await browser.evaluate(`document.documentElement.style.setProperty('--mono', ${JSON.stringify(inlineFont.value)}, ${JSON.stringify(inlineFont.priority)}); true`)
            }
          } catch (error) {
            // Keep what the page showed, so that a failure that does not come again can still be examined.
            await mkdir(output, { recursive: true })
            const page = await browser.call('Page.captureScreenshot', { format: 'png' }).catch(() => undefined)
            if (page) await writeFile(join(output, `${name}.error.png`), Buffer.from(page.data, 'base64'))
            throw new Error(`${name}: ${error.message}. See ${output}.`, { cause: error })
          }
          const file = join(BASELINE_DIR, `${name}.png`)
          if (UPDATE) {
            await writeFile(file, shot)
            return
          }
          assert.ok(existsSync(file), `No approved screenshot ${file}. Run with UPDATE_UI_BASELINE=1 and look at it.`)
          const result = comparePixels(decodePng(await readFile(file)), decodePng(shot), { tolerance: TOLERANCE })
          if (result.sameSize && result.different <= MAX_DIFFERENT_PIXELS) return
          await mkdir(output, { recursive: true })
          await writeFile(join(output, `${name}.actual.png`), shot)
          if (result.image) await writeFile(join(output, `${name}.diff.png`), encodePng(result.image))
          assert.fail(
            result.sameSize
              ? `${name}: ${result.different} pixel(s) are different. See ${output}.`
              : `${name}: the screenshot size changed. See ${output}.`,
          )
        })
      }
    }
  }
})
