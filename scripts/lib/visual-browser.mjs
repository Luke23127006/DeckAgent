import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

/** The browser installation that matches the approved visual test environment. */
export function visualBrowser() {
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    throw new Error('The pinned visual browser requires Windows x64 and an approved screenshot environment.')
  }
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const environment = JSON.parse(readFileSync(join(root, 'e2e/fixtures/ui-visual/win32/environment.json'), 'utf8'))
  const version = /^Chrome\/(\d+\.\d+\.\d+\.\d+)$/.exec(environment.browser)?.[1]
  if (!version) throw new Error('The screenshot environment must specify a Chrome version.')
  const directory = join(root, '.local', 'visual-browser', `win64-${version}`)
  return {
    environment,
    directory,
    executable: join(directory, 'chrome-win64', 'chrome.exe'),
    url: `https://storage.googleapis.com/chrome-for-testing-public/${version}/win64/chrome-win64.zip`,
  }
}
