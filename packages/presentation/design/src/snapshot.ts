import { createHash } from 'node:crypto'
import type { CatalogRef, DesignCatalog, DesignSnapshot, SlideKindStyle, ThemeValues } from './contracts.ts'
import { DesignError } from './contracts.ts'
import { builtInDesignCatalog, selectedDesignSystem } from './catalog.ts'
import { copyShape, copySlideLayout, validBrandAssets, validFrame, validSlideLayout } from './design-system-parts.ts'
import { immutable, isRecord, only, text } from './json-values.ts'
import { validRuleKinds } from './profile.ts'
import { selectedTemplate } from './templates.ts'
import { system, validateTheme } from './theme.ts'

export function resolveDesign(value: unknown = {}, catalog: DesignCatalog = builtInDesignCatalog): DesignSnapshot {
  if (
    !isRecord(value) ||
    Object.keys(value).some(k => !['format', 'designSystem', 'template', 'overrides'].includes(k))
  )
    throw new DesignError('DESIGN_SELECTION_INVALID')
  if (value.format !== undefined && value.format !== 'html') throw new DesignError('DESIGN_FORMAT_UNAVAILABLE')

  const chosenSystem = selectedDesignSystem(value.designSystem, catalog)
  const chosenTemplate = selectedTemplate(value.template)
  if (
    value.overrides !== undefined &&
    (!isRecord(value.overrides) || Object.keys(value.overrides).some(k => !Object.hasOwn(system.theme, k)))
  )
    throw new DesignError('DESIGN_THEME_INVALID')

  const theme = validateTheme(
    { ...chosenSystem.theme, ...(isRecord(value.overrides) ? value.overrides : {}) },
    chosenSystem.brandAssets,
  )
  const snapshot = {
    format: 'html' as const,
    designSystem: { id: chosenSystem.id, version: chosenSystem.version },
    template: { id: chosenTemplate.id, version: chosenTemplate.version },
    theme,
    rules: [...chosenSystem.rules],
    ...(chosenSystem.profile ? { ruleKinds: [...chosenSystem.profile.ruleKinds] } : {}),
    brandAssets: chosenSystem.brandAssets.map(asset => ({ ...asset })),
    ...(chosenSystem.frame ? { frame: chosenSystem.frame.map(shape => copyShape(shape)) } : {}),
    ...(chosenSystem.slideLayout ? { slideLayout: copySlideLayout(chosenSystem.slideLayout) } : {}),
    viewport: { width: 1280 as const, height: 720 as const },
  }
  return immutable({ ...snapshot, fingerprint: createHash('sha256').update(JSON.stringify(snapshot)).digest('hex') })
}

/** Decode an existing snapshot without resolving it against today's mutable selection. */
export function decodeDesignSnapshot(value: unknown): DesignSnapshot {
  const invalid = (): never => {
    throw new DesignError('DESIGN_SNAPSHOT_INVALID')
  }
  if (
    !isRecord(value) ||
    !only(value, [
      'format',
      'designSystem',
      'template',
      'theme',
      'rules',
      'ruleKinds',
      'brandAssets',
      'frame',
      'slideLayout',
      'viewport',
      'fingerprint',
    ]) ||
    value.format !== 'html' ||
    !isRecord(value.designSystem) ||
    !isRecord(value.template) ||
    !isRecord(value.viewport) ||
    value.viewport.width !== 1280 ||
    value.viewport.height !== 720 ||
    !only(value.viewport, ['width', 'height']) ||
    !Array.isArray(value.rules) ||
    !value.rules.every(text) ||
    !Array.isArray(value.brandAssets)
  )
    return invalid()

  const ruleKinds = Object.hasOwn(value, 'ruleKinds')
    ? (validRuleKinds(value.ruleKinds, value.rules.length) ?? invalid())
    : undefined
  const brandAssets = validBrandAssets(value.brandAssets) ?? invalid()
  const frame = Object.hasOwn(value, 'frame') ? (validFrame(value.frame) ?? invalid()) : undefined
  const slideLayout = Object.hasOwn(value, 'slideLayout')
    ? (validSlideLayout(value.slideLayout) ?? invalid())
    : undefined
  let theme: ThemeValues
  try {
    theme = validateTheme(value.theme, brandAssets)
  } catch (error) {
    if (error instanceof DesignError && error.code === 'DESIGN_FONT_UNAVAILABLE' && brandAssets.length > 0)
      return invalid()
    throw error
  }

  const ref = (v: Record<string, unknown>): CatalogRef => {
    if (
      !only(v, ['id', 'version']) ||
      typeof v.id !== 'string' ||
      !/^[a-z0-9-]{1,100}$/.test(v.id) ||
      !Number.isSafeInteger(v.version) ||
      Number(v.version) < 1
    )
      return invalid()
    return { id: v.id, version: Number(v.version) }
  }
  const snapshot = {
    format: 'html' as const,
    designSystem: ref(value.designSystem),
    template: ref(value.template),
    theme,
    rules: value.rules.map(String),
    ...(ruleKinds ? { ruleKinds } : {}),
    brandAssets,
    ...(frame ? { frame } : {}),
    ...(slideLayout ? { slideLayout } : {}),
    viewport: { width: 1280 as const, height: 720 as const },
  }
  const fingerprint = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
  if (value.fingerprint !== fingerprint) return invalid()

  return immutable({ ...snapshot, fingerprint })
}

/** The design that a slide of this layout shows: the style of cover and section slides (BR-017.V10). */
/** The style of the slides of this layout: `cover` and `closing` take the cover style (BR-017.V10). */
export function slideKindStyle(design: DesignSnapshot, layoutId: string): SlideKindStyle | undefined {
  if (layoutId === 'cover' || layoutId === 'closing') return design.slideLayout?.cover
  return layoutId === 'section' ? design.slideLayout?.section : undefined
}

export function designForLayout(design: DesignSnapshot, layoutId: string): DesignSnapshot {
  const style = slideKindStyle(design, layoutId)
  if (!style || !design.slideLayout) return design
  const { frame, ...rest } = design
  return immutable({
    ...rest,
    theme: {
      ...design.theme,
      'color.background': style.background,
      'color.text': style.text,
      'color.muted': style.text,
    },
    ...(typeof style.frame !== 'boolean' ? { frame: style.frame } : frame && style.frame ? { frame } : {}),
    slideLayout: { ...design.slideLayout, titleAlign: style.align },
  })
}
