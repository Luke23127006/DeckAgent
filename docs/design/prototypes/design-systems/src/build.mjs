// Builds one static HTML mockup per node of the design-system flow. Output: ../html/<node>-<screen>.html
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as screenA from './screens/a-open-design-systems.mjs'
import * as screenB from './screens/b-library.mjs'
import * as screenC from './screens/c-start-from.mjs'
import * as screenD from './screens/d-brand-rules.mjs'
import * as screenE from './screens/e-reading.mjs'
import * as screenF from './screens/f-review.mjs'
import * as screenG from './screens/g-name-and-save.mjs'
import * as screenH from './screens/h-interview.mjs'
import * as screenI from './screens/i-choose-design-system.mjs'
import * as screenJ from './screens/j-outline-brief-slides.mjs'
import * as screenK from './screens/k-next-request.mjs'

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'html')
mkdirSync(out, { recursive: true })
const screens = [screenA, screenB, screenC, screenD, screenE, screenF, screenG, screenH, screenI, screenJ, screenK]

for (const screen of screens) writeFileSync(join(out, screen.name + '.html'), screen.html)
console.log(screens.map(screen => screen.name).join('\n'))
