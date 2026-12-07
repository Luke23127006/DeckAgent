/**
 * Checks that an explicit browser path never falls back to the installed browser.
 * Uses the real browser-session helper with a missing executable path.
 * Run: node --test tests/browser-session.test.mjs.
 * The visual test requires the selected executable to keep its recorded browser version.
 * With the original helper, the explicit missing path launched the installed browser and this assertion failed.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { browserSession } from '../scripts/lib/browser-session.mjs'

test('an explicit missing browser does not use an installed fallback', async () => {
  await assert.rejects(
    async () => {
      const unexpected = await browserSession({ executable: join(tmpdir(), `missing-browser-${randomUUID()}.exe`) })
      await unexpected.close()
    },
    {
      message: 'The selected browser is missing. Run node scripts/setup-visual-browser.mjs.',
    },
  )
})
