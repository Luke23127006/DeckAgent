interface LayoutOutput {
  format: 'html' | 'pptx' | 'pdf' | 'svg' | 'png' | 'google-slides'
  renderer: string
  profile: string
  editable: string[]
  fallback: boolean
}

interface LayoutShape {
  intent: string
  slot: string
  ratio: string
}

export interface LayoutNeed extends LayoutShape {
  count: number
  outputs: LayoutOutput[]
}

export interface LayoutRow extends LayoutShape, LayoutOutput {
  ref: { origin: 'local' | 'server'; id: string; version: number }
  digest: string
  variant: string
  min: number
  max: number
  state: 'passed' | 'pending' | 'unsupported' | 'failed' | 'stale'
}

export interface LayoutMatch {
  ref: LayoutRow['ref']
  digest: string
  variant: string
  supports: LayoutRow[]
}

function sameTarget(a: LayoutOutput, b: LayoutOutput): boolean {
  return a.format === b.format && a.renderer === b.renderer && a.profile === b.profile
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

interface RankedMatch {
  match: LayoutMatch
  cost: number
  unused: number
}

function compare(a: RankedMatch, b: RankedMatch): number {
  return (
    a.cost - b.cost ||
    a.unused - b.unused ||
    compareText(a.match.ref.id, b.match.ref.id) ||
    compareText(a.match.ref.origin, b.match.ref.origin) ||
    compareText(a.match.variant, b.match.variant)
  )
}

function rankVariant(need: LayoutNeed, rows: LayoutRow[]): RankedMatch | undefined {
  const first = rows[0]
  if (!first || need.count < first.min || need.count > first.max) return
  if (rows.some(row => row.min !== first.min || row.max !== first.max)) return
  const supports: LayoutRow[] = []
  for (const output of need.outputs) {
    const targets = rows.filter(row => sameTarget(output, row))
    const support = targets[0]
    if (!support || support.state !== 'passed' || (support.fallback && !output.fallback)) return
    if (!output.editable.every(type => support.editable.includes(type))) return
    if (
      targets.some(
        row =>
          row.state !== support.state ||
          row.fallback !== support.fallback ||
          row.editable.length !== support.editable.length ||
          !row.editable.every(type => support.editable.includes(type)),
      )
    )
      return
    supports.push(support)
  }
  const { ref, digest, variant } = first
  return {
    match: { ref, digest, variant, supports },
    cost: supports.filter(s => s.fallback).length,
    unused: first.max - need.count,
  }
}

export function selectVariants(need: LayoutNeed, rows: readonly LayoutRow[]): LayoutMatch[] {
  const groups = new Map<string, LayoutRow[]>()
  for (const row of rows) {
    if (row.intent !== need.intent || row.slot !== need.slot || row.ratio !== need.ratio) continue
    if (!need.outputs.some(out => sameTarget(out, row))) continue
    const { origin, id, version } = row.ref
    const key = JSON.stringify([origin, id, version, row.digest, row.variant])
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  const best = new Map<string, RankedMatch>()
  for (const group of groups.values()) {
    const candidate = rankVariant(need, group)
    if (!candidate) continue
    const { origin, id, version } = candidate.match.ref
    const key = JSON.stringify([origin, id])
    const prior = best.get(key)
    if (
      !prior ||
      version > prior.match.ref.version ||
      (version === prior.match.ref.version && compare(candidate, prior) < 0)
    )
      best.set(key, candidate)
  }
  return [...best.values()]
    .toSorted(compare)
    .slice(0, 5)
    .map(candidate => candidate.match)
}
