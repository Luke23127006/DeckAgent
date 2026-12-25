import type { DesignCatalog, DesignSystem, ThemeValues } from './contracts.ts'
import { DesignError } from './contracts.ts'
import { validBrandAssets, validFrame, validSlideLayout } from './design-system-parts.ts'
import { immutable, isRecord, only, text } from './json-values.ts'
import { readProfile } from './profile.ts'
import { system, validateTheme } from './theme.ts'

export const builtInDesignCatalog: DesignCatalog = immutable({ designSystems: [system] })

export function createDesignCatalog(custom: readonly unknown[]): DesignCatalog {
  const ids = new Set(builtInDesignCatalog.designSystems.map(item => item.id))
  const items = custom.map(item => {
    const valid = validDesignSystem(item)
    if (ids.has(valid.id)) throw new DesignError('DESIGN_CATALOG_INVALID')
    ids.add(valid.id)
    return valid
  })
  return immutable({ designSystems: [...builtInDesignCatalog.designSystems, ...items] })
}

function validDesignSystem(value: unknown): DesignSystem {
  const invalid = (): never => {
    throw new DesignError('DESIGN_CATALOG_INVALID')
  }
  if (
    !isRecord(value) ||
    !only(value, ['id', 'version', 'name', 'theme', 'rules', 'brandAssets', 'frame', 'slideLayout', 'profile']) ||
    typeof value.id !== 'string' ||
    !/^[a-z0-9-]{1,100}$/.test(value.id) ||
    !Number.isSafeInteger(value.version) ||
    Number(value.version) < 1 ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    !Array.isArray(value.rules) ||
    !value.rules.every(text) ||
    !Array.isArray(value.brandAssets)
  )
    return invalid()

  const profile = Object.hasOwn(value, 'profile') ? (readProfile(value.profile, value.rules) ?? invalid()) : undefined
  const brandAssets = validBrandAssets(value.brandAssets)
  if (!brandAssets) return invalid()
  const frame = Object.hasOwn(value, 'frame') ? (validFrame(value.frame) ?? invalid()) : undefined
  const slideLayout = Object.hasOwn(value, 'slideLayout')
    ? (validSlideLayout(value.slideLayout) ?? invalid())
    : undefined
  let theme: ThemeValues
  try {
    theme = validateTheme(value.theme, brandAssets)
  } catch (error) {
    if (error instanceof DesignError) return invalid()
    throw error
  }
  return {
    id: value.id,
    version: Number(value.version),
    name: value.name,
    theme,
    rules: value.rules.map(String),
    brandAssets,
    ...(frame ? { frame } : {}),
    ...(slideLayout ? { slideLayout } : {}),
    ...(profile ? { profile } : {}),
  }
}

export function listDesignSystems(catalog: DesignCatalog = builtInDesignCatalog): readonly DesignSystem[] {
  return catalog.designSystems
}

export function selectedDesignSystem(value: unknown, catalog: DesignCatalog): DesignSystem {
  if (value === undefined) return system
  const found =
    isRecord(value) && only(value, ['id', 'version'])
      ? catalog.designSystems.find(item => item.id === value.id && item.version === value.version)
      : undefined
  if (!found) throw new DesignError('DESIGN_SYSTEM_NOT_FOUND')
  return found
}
