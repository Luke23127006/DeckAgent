import { execFile } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { access, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { browserSession } from './lib/browser-session.mjs'
import { visualBrowser } from './lib/visual-browser.mjs'

const pinned = visualBrowser()
let installed = false

try {
  await access(pinned.executable)
  installed = true
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}

if (!installed) {
  const cacheRoot = resolve(dirname(pinned.directory))
  await mkdir(cacheRoot, { recursive: true })
  const temporary = await mkdtemp(join(cacheRoot, 'download-'))
  if (dirname(resolve(temporary)) !== cacheRoot) throw new Error('The download directory is outside the browser cache.')
  try {
    process.stdout.write(`Download the visual browser: ${pinned.environment.browser}\n`)
    const response = await fetch(pinned.url, { signal: AbortSignal.timeout(300000) })
    if (!response.ok || !response.body) throw new Error(`The browser download failed with HTTP ${response.status}.`)
    const archive = join(temporary, 'chrome.zip')
    const extracted = join(temporary, 'extracted')
    await pipeline(Readable.fromWeb(response.body), createWriteStream(archive))
    await promisify(execFile)(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Expand-Archive -LiteralPath $env:DECKAGENT_BROWSER_ARCHIVE -DestinationPath $env:DECKAGENT_BROWSER_EXTRACTED',
      ],
      {
        windowsHide: true,
        env: { ...process.env, DECKAGENT_BROWSER_ARCHIVE: archive, DECKAGENT_BROWSER_EXTRACTED: extracted },
      },
    )
    await access(join(extracted, 'chrome-win64', 'chrome.exe'))
    await rename(extracted, pinned.directory)
  } finally {
    await rm(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  }
}

const browser = await browserSession({ executable: pinned.executable })

try {
  const actual = (await browser.call('Browser.getVersion')).product
  if (actual !== pinned.environment.browser) {
    throw new Error(`The visual browser version is ${actual}. Expected ${pinned.environment.browser}.`)
  }
  process.stdout.write(`The visual browser is ready: ${actual}\n`)
} finally {
  await browser.close()
}
