# Task 167: Add the metric runner

Read this file to score benchmark runs.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/UCs/design-systems.md` (BR-017.V1, FR-164, FR-167 and FR-169)
- `docs/build/feature/design-systems/benchmark/README.md` (Corpus, Items, Label files and Thresholds)
- `packages/contracts/src/design-system-validation.ts` (`proposalFields`, `reviewSchema`)
- `docs/conventions/testware.md`, `docs/conventions/docs.md`
- `.agents/skills/tdd/SKILL.md` (Rules of the loop), `.agents/skills/asd-ste100/SKILL.md` (Core Rewrite Rules)
- `.agents/skills/codebase-design/SKILL.md` (DeckAgent compatibility and Principles)

**Files:**
- Create: `scripts/design-benchmark/metrics.mjs`, `scripts/design-benchmark/run-metrics.mjs`
- Create `scripts/design-benchmark/metrics.test.mjs`. Add it to `test:design-systems` in `package.json`.

**Interfaces:**
- In `metrics.mjs` export `nominal(pairs)`, `machine(labels, outputs)`, `decisions(labels, outputs)` and `byBrand(rows)`.
- In `run-metrics.mjs` export `async function runMetrics(path, read = readFile)`. Use `readFile` from `node:fs/promises`. Call `read(absolutePath,'utf8')` per file. Under `import.meta.main` use `process.argv[2]`. Print JSON or print the error to stderr and exit 1.

**STOP when:** Task protocol only.

**Forbidden:** Use real labels or brand files. Call a model. Set release thresholds.

- [ ] **Step 1: Write the failing tests**

```js
// Checks agreement and scores with synthetic JSON on Node 22.19.0.
// Run: corepack pnpm@11.28.5 build && node --test scripts/design-benchmark/metrics.test.mjs
// Sources: Sharma, Wu and Dalal pairs 1, 7, 11. Neuendorf Box 7.2. Guide example and Steps 3-4. ModernDive ch. 9.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { byBrand, machine, nominal } from './metrics.mjs'
import { runMetrics } from './run-metrics.mjs'

test('CIEDE2000, grey, hue wrap and hex', () => {
  const row = value => [{ id: 'ink', kind: 'color', value }]
  const distance = (a, b) => machine(row(a), row(b)).deltaE00.toFixed(4)
  assert.equal(distance([50, 2.6772, -79.7751], [50, 0, -82.7485]), '2.0425')
  assert.equal(distance('#0B6E4F', '#0B734F'), '2.1112')
  assert.equal(distance([50, 0, 0], [50, -1, 2]), '2.3669')
  assert.equal(distance([50, 2.49, -0.001], [50, -2.49, 0.0011]), '7.2195')
})
test('machine IDs, pt and IoU', () => {
  const rows = (classes, sizes, box) => [
    ...classes.map((value, i) => ({ id: 'f' + i, kind: 'exact', value })),
    ...sizes.map((value, i) => ({ id: 's' + i, kind: 'pt', value })),
    { id: 'p', kind: 'box', value: box },
  ]
  const a = rows([0, 1, 2, 2, 2], [12, 12, 12, 12, 12], [0, 0, 4, 4])
  const b = rows([0, 0, 2, 2, 1], [11, 10.99, 12, 13, 13.01], [2, 2, 6, 6])
  const { exact, within1pt, iou } = machine(a, b.reverse())
  assert.deepEqual([exact, within1pt, iou.toFixed(6)], [0.60, 0.60, '0.142857'])
})
test('each brand has one vote', () => {
  assert.deepEqual(byBrand([]), { mean: null, ci95: null })
  const rows = Array.from({ length: 50 }, (_, i) => ({ brand: String(i), score: i < 21 ? 1 : 0 }))
  assert.deepEqual(byBrand([...rows, rows[0], rows[0]]), { mean: 0.42, ci95: [0.28, 0.56] })
  assert.equal(nominal([...'1221312322'].map((a,i) => [a,'1233312312'[i]])).toFixed(2), '0.57')
})
test('blind sheets, four runs, CLI and invalid input', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'metrics-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const put = (path, data) => writeFile(join(dir, path), JSON.stringify(data))
  const sheet = {
    brand: 'Example Brand', labeller: 'A',
    roles: { 'color.accent': ['#123456'], 'font.heading': ['Example Sans'], 'type.body': [12],
      'space.unit': [8], 'type.lineHeight': [1.2], 'type.caption': 'unknown' },
    layouts: [{ slide: 1, layout: 'cover', kind: 'cover' }, { slide: 2, layout: 'unmapped', kind: null }],
    rules: [{ text: 'Do not stretch the logo.', kind: 'forbidden' }],
    decisions: [{ variant: 'deck', ask: false, block: false }, { variant: 'conflict', ask: true, block: true }],
  }
  const { brand } = sheet, path = join(dir, 'm.json')
  const label = (labeller, extra = {}) => put(join(brand, labeller + '.json'), { ...sheet, labeller, ...extra })
  await mkdir(join(dir, brand))
  const manifest = { set: 'dev', labels: '.', mode: 'agreement', brands: [{ brand }] }
  await put('m.json', manifest)
  await Promise.all([label('A'), label('B')])
  const { agreement } = await runMetrics(path)
  assert.deepEqual([agreement.decisions.alpha, agreement.rules.unreliable], [1,true])
  await label('A', { roles: { ...sheet.roles, 'type.body': ['12 pt'] } })
  await assert.rejects(runMetrics(path), { message: 'INVALID_BENCHMARK_INPUT' })
  for (const [id, bits] of [['A','110000'],['B','111000']]) {
    await label(id, {
      layouts: [...bits].map((b,i) => ({ slide: i+1, layout: b==='1'?'cards':'table', kind: null })),
      rules: [...bits].map((b,i) => ({ text: 'r'+i, kind: b==='1'?'required':'preferred' })),
    })
  }
  const a = (await runMetrics(path)).agreement
  assert.deepEqual([a.rules.alpha.toFixed(3), a.rules.unreliable, a.layouts.unreliable], ['0.686',true,false])
  const runs = ['deck','visuals','words','conflict'].map(variant => ({ variant, file: variant + '.json', sample: 1 }))
  const extra = 'background surface text muted accent2 accent3 onAccent border'.split(' ').map(k => 'color.' + k)
  extra.push('font.body','type.display','type.heading')
  const roles = { ...Object.fromEntries(extra.map(k => [k,'unknown'])), ...sheet.roles }
  const map = fn => Object.fromEntries(Object.keys(roles).map(k => [k, fn(k)]))
  const decisions = [...sheet.decisions, { ...sheet.decisions[1], variant: 'visuals' }, { ...sheet.decisions[0], variant: 'words' }]
  const sheets = () => Promise.all(['A','B','adjudicated'].map(id => label(id, { roles, decisions })))
  await sheets()
  const score = () => put('m.json', { ...manifest, mode: 'score', brands: [{ brand, runs }] })
  await score()
  let lastRun
  for (const { variant, file } of runs) {
    const deck = variant === 'deck', visuals = variant === 'visuals', conflict = variant === 'conflict'
    const files = [{ name: 'a.pptx', state: 'ready', rejectionCode: null }]
    if (conflict) files.push({ ...files[0], name: 'conflict.md' })
    const sources = map(k => roles[k] === 'unknown' && (deck || visuals) ? 'kept' : 'inferred')
    const theme = { ...map(k => k.startsWith('color.') ? '#112233' : k.startsWith('font.') ? 'Arial' : 16),
      'color.accent': '#123456', 'font.heading': 'Example Sans', 'type.body': deck ? 52/3 : 18,
      'space.unit': deck ? 9 : 9.1, 'type.lineHeight': deck ? 1.21 : 1.211 }
    const layoutCoverage = [1,2].map(index => ({ sample: 1, file: 'a.pptx', unit: 'slide', index, read: [index],
      status: 'approximated', target: index === 1 && (deck || visuals) ? 'cover' : 'cards' }))
    if (deck) Object.assign(layoutCoverage[1], { status: 'unmapped', target: null })
    const proposal = {
      theme, sources, fileSources: {}, from: { id: 'deckagent-neutral', version: 1, name: 'DeckAgent Neutral' },
      target: null, deck: null, frame: [], brandAssets: [], logoPlacementFrom: null, logoPlacementFile: null,
      frameFrom: null, frameFile: null, slideLayout: null, slideLayoutFrom: null, slideLayoutFile: null,
      rules: ['Do not stretch the logo.'], ruleSources: [null], notUsed: [],
      profile: { layouts: ['cover','cards'].map(id => ({ id, source: 'sample' })), tokens: {}, visual: {}, ruleKinds: [conflict ? 'forbidden' : 'preferred'] },
      conflicts: conflict ? [{ subject: 'color.accent', values: ['#123456','#7A1FA2'] }] : [],
      review: { layoutCoverage, warnings: [], inheritedRules: [], blocking: visuals ? ['Check contrast.'] : [],
        questions: variant === 'words' ? ['Which accent?'] : [] },
    }
    lastRun = { brand, variant, run: '2026-01-01T00:00:00Z', selection: { provider: 'p', model: 'm' }, visuals, files, proposal }
    await put(file, lastRun)
  }
  const result = await runMetrics(path), d = result.decisions
  assert.deepEqual([result.roles.mean, d.layouts.mean, d.rules.mean], [31/34, 0.75, 0.25])
  assert.deepEqual(d.ask, { precision: 0.5, recall: 0.5 })
  assert.deepEqual(d.block, { precision: 2/3, recall: 1 })
  const cli = await promisify(execFile)(process.execPath, ['scripts/design-benchmark/run-metrics.mjs', path])
  assert.deepEqual(JSON.parse(cli.stdout), result)
  const invalid = async variant => {
    await put('conflict.json', { ...lastRun, variant })
    await assert.rejects(runMetrics(path), { message: 'INVALID_BENCHMARK_INPUT' })
  }
  await invalid('words')
  await invalid()
  runs[3].variant = 'other'
  decisions[1].variant = 'other'
  await Promise.all([sheets(), score()])
  await invalid('other')
})
```

- [ ] **Step 2: Check the import failure**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap scripts/design-benchmark/metrics.test.mjs`
Expected: FAIL. Exit code 1 and `ERR_MODULE_NOT_FOUND` for `metrics.mjs` or `run-metrics.mjs`. No test in this file runs.

- [ ] **Step 3: Read and check UTF-8 JSON**

Use one manifest per `dev` or `holdout` repetition. Resolve paths relative to it. Optional `machine: {labels,outputs}` gives two paths. Allow empty `brands` only in `score` with `machine`.

Read `<labels>/<brand>/<labeller>.json` once. Check brand, labeller, matching item keys and Step 4 value types in both modes. Reject duplicate brands or keys, nonfinite numbers and inconsistent IDs. Reject blank brands, `.`, `..`, paths and colons. Throw `Error('INVALID_BENCHMARK_INPUT')` for bad data, unknown modes or missing files.

- `agreement` reads A and B only. Allow partial sheets. Return `{set,agreement}`.
- `score` computes agreement before reading `adjudicated`. Require 17 roles and one decision and run per variant. Return `{set,agreement,machine,roles,decisions}`.
- Allow only `deck`, `visuals`, `words`, `conflict`. Each `{brand,variant,run,selection,visuals,files,proposal}` file must match the manifest brand and variant. Require `visuals === (variant === 'visuals')`.

Pool A/B pairs per kind. Match roles by key. Sort distinct answers by JSON text. Keep `unknown` separate. Pair `[layout,kind]` by slide, rule kind by trimmed NFC text and `[ask,block]` by variant. Pass JSON strings to `nominal`. For m pairs, N=2m and pooled category counts n use Krippendorff alpha `1-(unequalPairs/m)/((N*N-sum(n*n))/(N*(N-1)))`. Return `{alpha,unreliable}` per kind. Flag null or below guide floors (roles/rules 0.80, layouts/decisions 0.667). Zero denominators give null.

- [ ] **Step 4: Score against adjudication**

1. Machine arrays of `{id,kind,value}` need identical unique string IDs and matching kinds. Return means `{exact,within1pt,deltaE00,iou}` or `machine:null` without files. Use `===` for `exact` strings, numbers or booleans. For `pt` allow 1 pt absolute error inclusive. For `color` compare D65 Lab triples or converted `#RRGGBB` by CIEDE2000. For `box` with positive dimensions `[left,top,right,bottom]` in pt divide intersection area by union area. Clamp overlaps at zero.
2. Score roles and layouts only for `deck` and `visuals`. Average hits per run per kind. Skip empty lists. Use `byBrand` for `roles`, `decisions.layouts` and `decisions.rules`. Missing values or sources miss.
   - Score all 17 roles. With `sources[role] === 'kept'` predict only `unknown`. Else match `proposal.theme[role]` to any value in a nonempty list. Use uppercase `#RRGGBB`, trimmed NFC font names and positive JSON numbers without units. Compare within `[label-t,label+t]`. Compare size labels in pt to `px*0.75` with t=1 pt. Use t=1 px for `space.unit` and t=0.01 for the `type.lineHeight` ratio. Codex keeps 1 pt and allows rounding for spacing and ratios.
   - Find `proposal.review.layoutCoverage` by positive manifest sample and slide in `read`. Compare `target ?? 'unmapped'` with `layout`.
3. Score rules and decisions on all four variants. Check `profile.ruleKinds` at the first trimmed NFC match in `proposal.rules`. Nonempty `review.questions` or `proposal.conflicts` predicts ask. Ask or nonempty `review.blocking` predicts block. Join `{variant,ask,block}` by `JSON.stringify([brand,variant])`. Return `decisions.{ask,block}` with pooled precision `TP/(TP+FP)` and recall `TP/(TP+FN)` separately.

`byBrand` averages `{brand,score}` within brands then equally across brands in UTF-16 order. For no rows return `{mean:null,ci95:null}`. Codex uses 10000 bootstrap means with seed `s=42` per call. Resample n brands with replacement. Before each index `floor(s*n/4294967296)` set `s=(Math.imul(1664525,s)+1013904223)>>>0`. Use numeric order and zero-based indices 249 and 9749 for `ci95`. Never round.

Use CIEDE2000 (unit weights, degrees, `^` for powers).
- Divide sRGB bytes by 255. For `v<=0.04045` use `v/12.92`, else `((v+0.055)/1.055)^2.4`. Multiply linear RGB by D65 rows `[.4124564,.3575761,.1804375]`, `[.2126729,.7151522,.072175]` and `[.0193339,.119192,.9503041]`. Divide XYZ by `[.95047,1,1.08883]`. For each ratio `t` use cube root above `(6/29)^3`, else `t*841/108+4/29`. From the results x,y,z form `[116y-16,500(x-y),200(y-z)]`.
- Set `F(c)=sqrt(c^7/(c^7+25^7))`. Let `m` be mean original `hypot(a,b)`. For both triples use `A=a*(1+(1-F(m))/2)`, `c=hypot(A,b)` and `h=atan2(b,A)` in `[0,360)`, zero for zero chroma.
- Let L and C be mean lightness and corrected chroma. Wrap `d=h2-h1` into `[-180,180]`. Use `H=(h1+d/2) mod 360` in `[0,360)`. For zero chroma product use `d=0,H=h1+h2`.
- `T=1-.17cos(H-30)+.24cos(2H)+.32cos(3H+6)-.20cos(4H-63)`. Set `q=(L-50)^2`, `x=(L2-L1)/(1+.015q/sqrt(20+q))`, `y=(c2-c1)/(1+.045C)`, `z=2sqrt(c1*c2)sin(d/2)/(1+.015CT)`. Return `sqrt(x*x+y*y+z*z-2F(C)sin(60exp(-((H-275)/25)^2))*y*z)`.

- [ ] **Step 5: Run the tests and checks**

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 build && node --test --test-reporter=tap scripts/design-benchmark/metrics.test.mjs`
Expected: PASS. Exit code 0 and `# fail 0`.

Run: `corepack pnpm@11.28.5 typecheck && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 check:boundaries && corepack pnpm@11.28.5 format:check`
Expected: exit code 0.

Run: `export TEMP='C:\Users\THIEN DUC\AppData\Local\Temp' TMP='C:\Users\THIEN DUC\AppData\Local\Temp' && corepack pnpm@11.28.5 test:design-systems`
Expected: exit code 0 or only suite baseline failures.

- [ ] **Step 6: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
