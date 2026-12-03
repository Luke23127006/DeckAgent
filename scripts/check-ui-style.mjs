import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const RULES = {
  colorLiteral: 'ui-color-literal',
  backdropFilter: 'ui-backdrop-filter',
  cssFile: 'ui-css-file',
  ratchet: 'ui-ratchet',
}

const MESSAGES = {
  [RULES.colorLiteral]:
    'Do not write a color value in a component. Use a theme variable of src/styles/app.css through a Tailwind utility, for example bg-primary or text-muted-foreground. See docs/conventions/code.md.',
  [RULES.backdropFilter]:
    'Do not put a backdrop filter in a component. Only the primitives in src/components/ui/ can blur, because apps/web/DESIGN.md permits one blur layer for the window and one for each floating surface.',
  [RULES.cssFile]:
    'Do not add a CSS file. Components use Tailwind utilities, and theme variables go in src/styles/app.css. See docs/conventions/code.md.',
}

export const METRICS = {
  legacyCssRules: 'legacy-css-rules',
  rawButton: 'raw-button',
  paletteColor: 'palette-color',
}

const METRIC_ADVICE = {
  [METRICS.legacyCssRules]:
    'Do not add rules to src/styles/legacy.css. Use Tailwind utilities in the component or a primitive in src/components/ui/.',
  [METRICS.rawButton]: 'Use the Button primitive of src/components/ui/button.tsx instead of a new <button> element.',
  [METRICS.paletteColor]:
    'Use a theme variable such as bg-muted or text-destructive instead of a color of the Tailwind palette.',
}

const COMPONENT_PATTERN = /^apps\/web\/src\/.+\.tsx$/
const PRIMITIVE_PATTERN = /^apps\/web\/src\/components\/ui\//
const CSS_PATTERN = /^apps\/web\/src\/.+\.css$/
const PERMITTED_CSS = ['apps/web/src/styles/app.css', 'apps/web/src/styles/legacy.css']
export const LEGACY_CSS = 'apps/web/src/styles/legacy.css'
const BASELINE_FILE = fileURLToPath(new URL('./check-ui-style.baseline.json', import.meta.url))

const HEX_COLOR = /(?<![&\w])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/i
const COLOR_FUNCTION = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\(/i

const BACKDROP_FILTER =
  /(?<![\w-])backdrop-(?:blur|brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia|filter)(?!\w)|backdropFilter/

const PALETTE_COLOR =
  /(?<![\w-])(?:bg|text|border(?:-[trblxyse])?|ring|ring-offset|fill|stroke|outline|decoration|divide|from|via|to|shadow|accent|caret|placeholder)-(?:black|white|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?(?:\/\d+)?(?![\w-])/g

const RAW_BUTTON = /<button\b/g

const toPosix = value => value.replaceAll('\\', '/')

/** A component is each .tsx file under apps/web/src. */
export const isUiComponentTarget = relativePath => COMPONENT_PATTERN.test(toPosix(relativePath))

/** Each CSS file under apps/web/src, the permitted style sheets included. */
export const isUiCssTarget = relativePath => CSS_PATTERN.test(toPosix(relativePath))

/** Returns one finding for each line of a component that breaks a rule. A primitive can use a backdrop filter. */
export const checkComponent = (relativePath, sourceText) => {
  const primitive = PRIMITIVE_PATTERN.test(toPosix(relativePath))
  return sourceText.split(/\r?\n/).flatMap((text, index) => {
    const line = index + 1
    const findings = []
    if (HEX_COLOR.test(text) || COLOR_FUNCTION.test(text)) findings.push({ line, rule: RULES.colorLiteral })
    if (!primitive && BACKDROP_FILTER.test(text)) findings.push({ line, rule: RULES.backdropFilter })
    return findings
  })
}

/** Returns a finding when a CSS file under apps/web/src is not one of the two permitted style sheets. */
export const checkCssFile = relativePath =>
  PERMITTED_CSS.includes(toPosix(relativePath)) ? [] : [{ line: 1, rule: RULES.cssFile }]

const count = (text, pattern) => text.match(pattern)?.length ?? 0

/**
 * Counts the old style that the project removes step by step. `components` is a list of { path, text } for each .tsx
 * file. A rule block of the legacy style sheet is counted by its opening brace, so an @media block counts once and
 * each rule in it counts once more.
 */
export const measure = ({ components, legacyCss }) => {
  const outsidePrimitives = components.filter(component => !PRIMITIVE_PATTERN.test(toPosix(component.path)))
  return {
    [METRICS.legacyCssRules]: count(legacyCss, /\{/g),
    [METRICS.rawButton]: outsidePrimitives.reduce((sum, component) => sum + count(component.text, RAW_BUTTON), 0),
    [METRICS.paletteColor]: components.reduce((sum, component) => sum + count(component.text, PALETTE_COLOR), 0),
  }
}

/**
 * Counts the findings of the components by file and by rule. `results` is a list of { path, findings }. A file without
 * a finding is left out.
 */
export const countFindings = results =>
  Object.fromEntries(
    results
      .filter(result => result.findings.length > 0)
      .map(result => [
        toPosix(result.path),
        result.findings.reduce(
          (counts, finding) => ({ ...counts, [finding.rule]: (counts[finding.rule] ?? 0) + 1 }),
          {},
        ),
      ]),
  )

/**
 * Compares { counts, known } with the baseline of the same form. `counts` holds the metrics of the old style. `known`
 * holds, for each file, the findings that the code had when the rules started. Returns one result for each metric, and
 * for each rule of each file, that is larger than the baseline. A smaller value is permitted.
 */
export const compareWithBaseline = (current, baseline) => [
  ...Object.values(METRICS).flatMap(metric =>
    current.counts[metric] > baseline.counts[metric]
      ? [{ metric, current: current.counts[metric], baseline: baseline.counts[metric], rule: RULES.ratchet }]
      : [],
  ),
  ...Object.entries(current.known).flatMap(([path, rules]) =>
    Object.entries(rules).flatMap(([rule, found]) => {
      const known = baseline.known[path]?.[rule] ?? 0
      return found > known ? [{ path, rule, current: found, baseline: known }] : []
    }),
  ),
]

/** True when a metric, or the findings of a rule in a file, went down since the baseline. */
export const wentDown = (current, baseline) =>
  Object.values(METRICS).some(metric => current.counts[metric] < baseline.counts[metric]) ||
  Object.entries(baseline.known).some(([path, rules]) =>
    Object.entries(rules).some(([rule, known]) => (current.known[path]?.[rule] ?? 0) < known),
  )

/** The baseline after an update. Returns undefined when a value is larger than its baseline, so an update cannot raise it. */
export const nextBaseline = (current, baseline) =>
  compareWithBaseline(current, baseline).length === 0
    ? { counts: { ...current.counts }, known: structuredClone(current.known) }
    : undefined

export const formatFinding = (relativePath, finding) =>
  `${relativePath}:${finding.line} ${finding.rule} ${MESSAGES[finding.rule]}`

export const formatRatchetFinding = finding =>
  finding.metric
    ? `${finding.rule} ${finding.metric} is ${finding.current}, and the baseline is ${finding.baseline}. ${METRIC_ADVICE[finding.metric]}`
    : `${finding.path} ${finding.rule} has ${finding.current} finding(s), and the baseline permits ${finding.baseline}. Remove the new one.`

const main = () => {
  const update = process.argv.includes('--update-baseline')
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
  const read = file => {
    try {
      return readFileSync(file, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return undefined
      throw error
    }
  }
  const components = files
    .filter(isUiComponentTarget)
    .map(path => ({ path, text: read(path) }))
    .filter(component => component.text !== undefined)
  const results = components.map(component => ({
    path: toPosix(component.path),
    findings: checkComponent(component.path, component.text),
  }))
  const lines = files
    .filter(isUiCssTarget)
    .flatMap(path => checkCssFile(path).map(finding => formatFinding(path, finding)))
  const current = { counts: measure({ components, legacyCss: read(LEGACY_CSS) ?? '' }), known: countFindings(results) }
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8'))
  if (update) {
    const next = nextBaseline(current, baseline)
    if (!next) {
      process.stderr.write('check-ui-style: the baseline cannot go up. Remove the new old style first.\n')
      process.exit(1)
    }
    writeFileSync(BASELINE_FILE, `${JSON.stringify(next, null, 2)}\n`)
    process.stdout.write(`check-ui-style: baseline is now ${JSON.stringify(next)}\n`)
    return
  }
  for (const over of compareWithBaseline(current, baseline)) {
    // The check cannot tell which finding is new, so it shows each finding of that rule in that file.
    if (over.path)
      for (const finding of results.find(result => result.path === over.path).findings)
        if (finding.rule === over.rule) lines.push(formatFinding(over.path, finding))
    lines.push(formatRatchetFinding(over))
  }
  for (const line of lines) process.stderr.write(`${line}\n`)
  if (wentDown(current, baseline))
    process.stdout.write(
      'check-ui-style: the old style went down. Run "node scripts/check-ui-style.mjs --update-baseline" to keep the gain.\n',
    )
  process.stdout.write(`check-ui-style: ${components.length} component(s) checked, ${lines.length} finding(s)\n`)
  process.exit(lines.length === 0 ? 0 : 1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
