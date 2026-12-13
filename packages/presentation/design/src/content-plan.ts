import type { CatalogRef, ContentBlock, LayoutIssue, SlideContentPlan, Template } from './contracts.ts'
import { DesignError } from './contracts.ts'
import { immutable, isRecord, only, text, texts } from './json-values.ts'
import { selectedTemplate } from './templates.ts'

export function validateContentPlan(value: unknown): SlideContentPlan {
  const invalid = (): never => {
    throw new DesignError('DESIGN_CONTENT_INVALID')
  }
  if (!isRecord(value) || !only(value, ['title', 'blocks']) || !text(value.title) || !Array.isArray(value.blocks))
    return invalid()
  try {
    if (Buffer.byteLength(JSON.stringify(value)) > 256 * 1024) return invalid()
  } catch {
    return invalid()
  }
  const blocks = value.blocks.map((block: unknown): ContentBlock => {
    if (!isRecord(block)) return invalid()

    if (block.kind === 'subtitle' || block.kind === 'lead' || block.kind === 'text' || block.kind === 'source-note') {
      if (!only(block, ['kind', 'text']) || !text(block.text)) return invalid()
      return { kind: block.kind, text: block.text }
    }

    if (block.kind === 'bullets') {
      if (!only(block, ['kind', 'items']) || !texts(block.items)) return invalid()
      return { kind: block.kind, items: [...block.items] }
    }

    if (block.kind === 'columns') {
      if (!only(block, ['kind', 'columns']) || !Array.isArray(block.columns) || !block.columns.length) return invalid()
      return {
        kind: block.kind,
        columns: block.columns.map((column: unknown) => {
          if (!isRecord(column) || !only(column, ['bullets']) || !texts(column.bullets)) return invalid()
          return { bullets: [...column.bullets] }
        }),
      }
    }

    if (block.kind === 'metrics') {
      if (!only(block, ['kind', 'items']) || !Array.isArray(block.items) || !block.items.length) return invalid()
      return {
        kind: block.kind,
        items: block.items.map((item: unknown) => {
          if (!isRecord(item) || !only(item, ['value', 'label']) || !text(item.value) || !text(item.label))
            return invalid()
          return { value: item.value, label: item.label }
        }),
      }
    }

    if (block.kind === 'web-image') {
      if (
        !only(block, ['kind', 'query', 'caption', 'required', 'intent', 'provider', 'replace']) ||
        !text(block.query) ||
        block.query.length > 500 ||
        (block.caption !== undefined && !text(block.caption)) ||
        (block.required !== undefined && typeof block.required !== 'boolean') ||
        (block.replace !== undefined && typeof block.replace !== 'boolean') ||
        (block.provider !== undefined && !['tavily', 'commons'].includes(String(block.provider))) ||
        (block.intent !== undefined &&
          (!isRecord(block.intent) ||
            !only(block.intent, ['subject', 'role', 'mustInclude', 'mustAvoid', 'aspect']) ||
            !text(block.intent.subject) ||
            block.intent.subject.length > 500 ||
            !text(block.intent.role) ||
            block.intent.role.length > 500 ||
            !Array.isArray(block.intent.mustInclude) ||
            block.intent.mustInclude.length > 10 ||
            !block.intent.mustInclude.every((v: unknown) => text(v) && v.length <= 300) ||
            !Array.isArray(block.intent.mustAvoid) ||
            block.intent.mustAvoid.length > 10 ||
            !block.intent.mustAvoid.every((v: unknown) => text(v) && v.length <= 300) ||
            !['landscape', 'portrait', 'square', 'any'].includes(String(block.intent.aspect))))
      )
        return invalid()
      return {
        kind: 'web-image' as const,
        query: block.query,
        ...(typeof block.caption === 'string' ? { caption: block.caption } : {}),
        ...(typeof block.required === 'boolean' ? { required: block.required } : {}),
        ...(typeof block.replace === 'boolean' ? { replace: block.replace } : {}),
        ...(block.provider === 'tavily' || block.provider === 'commons' ? { provider: block.provider } : {}),
        ...(block.intent ? { intent: block.intent as unknown as import('./contracts.ts').WebImageIntent } : {}),
      }
    }

    if (block.kind === 'image') {
      if (
        !only(block, ['kind', 'attachmentId', 'caption']) ||
        typeof block.attachmentId !== 'string' ||
        !/^att-[a-f0-9-]{36}$/.test(block.attachmentId) ||
        (block.caption !== undefined && !text(block.caption))
      )
        return invalid()
      return {
        kind: block.kind,
        attachmentId: block.attachmentId,
        ...(typeof block.caption === 'string' ? { caption: block.caption } : {}),
      }
    }

    return invalid()
  })
  return immutable({ title: value.title, blocks })
}

export function findCompatibleLayouts(
  input: unknown,
  templateRef?: CatalogRef,
): { readonly candidates: readonly Template['layouts'][number][] } {
  const template = selectedTemplate(templateRef)
  const plan = validateContentPlan(input)
  const length = (value: string) => [...value].length
  const candidates = template.layouts.filter(layout => {
    const c = layout.capacity
    if (
      length(plan.title) > c.title! ||
      plan.blocks.some(block => !layout.contentKinds.includes(block.kind === 'web-image' ? 'image' : block.kind))
    )
      return false

    const count = (kind: ContentBlock['kind']) =>
      plan.blocks.filter(b => (b.kind === 'web-image' ? 'image' : b.kind) === kind).length
    const bulletsFit = (items: readonly string[]) =>
      items.length >= c.minBullets! && items.length <= c.maxBullets! && items.every(item => length(item) <= c.bullet!)
    const columnsFit = (columns: readonly { readonly bullets: readonly string[] }[]) =>
      columns.length >= (c.minColumns ?? 0) &&
      columns.length <= (c.maxColumns ?? 0) &&
      columns.every(col => bulletsFit(col.bullets))
    const metricsFit = (items: readonly { readonly value: string; readonly label: string }[]) =>
      items.length >= (c.minMetrics ?? 0) &&
      items.length <= (c.maxMetrics ?? 0) &&
      items.every(item => length(item.value) <= (c.value ?? 0) && length(item.label) <= (c.label ?? 0))
    if (layout.id === 'agenda')
      return plan.blocks.length === 1 && plan.blocks.every(b => b.kind === 'bullets' && bulletsFit(b.items))
    if (layout.id === 'cards')
      return plan.blocks.length === 1 && plan.blocks.every(b => b.kind === 'columns' && columnsFit(b.columns))
    if (layout.id === 'table')
      return (
        plan.blocks.length === 1 &&
        plan.blocks.every(
          b =>
            b.kind === 'columns' &&
            columnsFit(b.columns) &&
            b.columns.every(col => col.bullets.length === b.columns[0]?.bullets.length),
        )
      )
    if (layout.id === 'big-number' || layout.id === 'timeline')
      return (
        count('metrics') === 1 &&
        count('source-note') <= 1 &&
        plan.blocks.every(b =>
          b.kind === 'metrics' ? metricsFit(b.items) : 'text' in b && length(b.text) <= (c.note ?? 0),
        )
      )
    if (layout.id === 'quote')
      return (
        count('lead') === 1 &&
        count('source-note') <= 1 &&
        plan.blocks.every(b => 'text' in b && length(b.text) <= (b.kind === 'lead' ? (c.lead ?? 0) : (c.note ?? 0)))
      )
    if (layout.id === 'cover' || layout.id === 'closing')
      return count('subtitle') <= 1 && plan.blocks.every(b => 'text' in b && length(b.text) <= c.subtitle!)

    if (layout.id === 'section')
      return (
        count('lead') <= 1 &&
        count('text') <= 1 &&
        plan.blocks.length >= 1 &&
        plan.blocks.every(b => 'text' in b && length(b.text) <= (b.kind === 'lead' ? c.lead! : c.text!))
      )
    if (layout.id === 'title-body')
      return plan.blocks.length === 1 && plan.blocks.every(b => b.kind === 'bullets' && bulletsFit(b.items))
    if (layout.id === 'two-column')
      return (
        plan.blocks.length === 1 &&
        plan.blocks.every(
          b =>
            b.kind === 'columns' && b.columns.length === c.columns && b.columns.every(col => bulletsFit(col.bullets)),
        )
      )
    if (layout.id === 'key-figures')
      return (
        count('metrics') === 1 &&
        count('source-note') <= 1 &&
        plan.blocks.every(b =>
          b.kind === 'metrics'
            ? b.items.length >= c.minMetrics! &&
              b.items.length <= c.maxMetrics! &&
              b.items.every(item => length(item.value) <= c.value! && length(item.label) <= c.label!)
            : 'text' in b && length(b.text) <= c.note!,
        )
      )

    return (
      count('image') === c.images &&
      (layout.id === 'image-pair' ? count('bullets') <= 1 : count('bullets') === 1) &&
      plan.blocks.every(b =>
        b.kind === 'image' || b.kind === 'web-image'
          ? !b.caption || length(b.caption) <= c.caption!
          : b.kind === 'bullets' && bulletsFit(b.items),
      )
    )
  })
  return immutable({ candidates })
}

export function resolveLayout(plan: unknown, id: string, templateRef?: CatalogRef) {
  const result = findCompatibleLayouts(plan, templateRef)
  const layout = result.candidates.find(layout => layout.id === id)
  if (!layout) throw new DesignError('DESIGN_LAYOUT_INCOMPATIBLE')
  return immutable({ kind: 'built-in' as const, layout })
}

/** One catalog assessment serves model staging, confirmation and browser review. No rejected text is returned. */
export function reviewLayouts(slides: readonly SlideContentPlan[], templateRef?: CatalogRef): readonly LayoutIssue[] {
  selectedTemplate(templateRef)
  const issues: LayoutIssue[] = []
  for (const [slideIndex, input] of slides.entries()) {
    const plan = validateContentPlan({ title: input.title, blocks: input.blocks })
    const result = findCompatibleLayouts(plan, templateRef)
    if (result.candidates.length) continue
    // Project only content shape to find the layout whose field capacities explain the rejection.
    const shape: SlideContentPlan = {
      title: 'X',
      blocks: plan.blocks.map(block => {
        if (block.kind === 'bullets') return { ...block, items: block.items.map(() => 'X') }
        if (block.kind === 'columns')
          return { ...block, columns: block.columns.map(c => ({ bullets: c.bullets.map(() => 'X') })) }
        if (block.kind === 'metrics') return { ...block, items: block.items.map(() => ({ value: 'X', label: 'X' })) }
        if (block.kind === 'image' || block.kind === 'web-image')
          return { ...block, ...(block.caption ? { caption: 'X' } : {}) }
        return { ...block, text: 'X' }
      }),
    }
    const matches = findCompatibleLayouts(shape, templateRef)
      .candidates.map(layout => {
        const found: LayoutIssue[] = [],
          capacity = layout.capacity
        const check = (text: string, limit: number | undefined, path: string) => {
          const actual = [...text].length
          if (limit !== undefined && actual > limit)
            found.push({
              code: 'DESIGN_LAYOUT_INCOMPATIBLE',
              slideIndex,
              layoutId: layout.id,
              path: `slides[${slideIndex}].${path}`,
              actual,
              limit,
              message: 'The content exceeds the selected layout field capacity.',
              expected: `At most ${limit} Unicode characters. Rephrase while preserving required meaning; do not truncate or change image/source choices.`,
            })
        }
        check(plan.title, capacity.title, 'title')
        for (const [i, block] of plan.blocks.entries()) {
          const path = `blocks[${i}]`
          if (block.kind === 'bullets') {
            for (const [j, text] of block.items.entries()) check(text, capacity.bullet, `${path}.items[${j}]`)
          } else if (block.kind === 'columns') {
            for (const [j, col] of block.columns.entries())
              for (const [k, text] of col.bullets.entries())
                check(text, capacity.bullet, `${path}.columns[${j}].bullets[${k}]`)
          } else if (block.kind === 'metrics')
            block.items.forEach((item, j) => {
              check(item.value, capacity.value, `${path}.items[${j}].value`)
              check(item.label, capacity.label, `${path}.items[${j}].label`)
            })
          else if (block.kind === 'image' || block.kind === 'web-image') {
            if (block.caption) check(block.caption, capacity.caption, `${path}.caption`)
          } else check(block.text, capacity[block.kind === 'source-note' ? 'note' : block.kind], `${path}.text`)
        }
        return found
      })
      .toSorted((a, b) => a.length - b.length)
    issues.push(
      ...(matches[0]?.length
        ? matches[0]
        : [
            {
              code: 'DESIGN_LAYOUT_INCOMPATIBLE' as const,
              slideIndex,
              path: `slides[${slideIndex}].blocks`,
              message: 'No controlled layout fits these content kinds or counts.',
              expected:
                'Use the supplied catalog content kinds and counts. Preserve required content, images and slide count.',
            },
          ]),
    )
    if (issues.length >= 32) break
  }
  return immutable(issues.slice(0, 32))
}
