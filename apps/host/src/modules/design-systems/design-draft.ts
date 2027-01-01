import {
  createDesignCatalog,
  decodeDesignSnapshot,
  designForLayout,
  resolveDesign,
  type DesignSnapshot,
  type DesignSystem,
} from '@deckagent/design'
import type {
  DesignDraftPreview,
  DesignSlidePreview,
  DesignSystemProposal,
  LogoPlacement,
} from '@deckagent/host-contracts'
import { LOGO_REASON } from './reading-forms.ts'

/** The fields of a draft that become the saved design system. */
export type DraftFields = Pick<
  DesignSystemProposal,
  'theme' | 'rules' | 'brandAssets' | 'frame' | 'slideLayout' | 'profile'
>

const DRAFT = { id: 'draft', version: 1, name: 'Draft' }

/** The definition that a save writes: the theme, the rules and the assets, with a frame, a layout and a profile. */
export function draftDefinition(draft: DraftFields): Omit<DesignSystem, 'id' | 'version' | 'name'> {
  return {
    theme: draft.theme,
    rules: draft.rules,
    brandAssets: draft.brandAssets,
    ...(draft.frame.length > 0 ? { frame: draft.frame } : {}),
    ...(draft.slideLayout ? { slideLayout: draft.slideLayout } : {}),
    ...(draft.profile ? { profile: draft.profile } : {}),
  }
}

/**
 * The render snapshot of a draft, from a catalog with the draft as its only entry. The catalog checks the profile
 * with its rules, and the snapshot does not keep the profile. An invalid draft throws `DesignError`.
 */
export function draftSnapshot(draft: DraftFields): DesignSnapshot {
  const catalog = createDesignCatalog([{ ...draftDefinition(draft), ...DRAFT }])
  return decodeDesignSnapshot(resolveDesign({ designSystem: { id: DRAFT.id, version: DRAFT.version } }, catalog))
}

/**
 * The cover and the content slide of one snapshot of the draft (FR-096). Each slide has the effective values of its
 * layout: the theme, the assets, the frame and the slide layout with its title alignment. An invalid draft throws
 * `DesignError`.
 */
export function draftPreview(draft: DraftFields): DesignDraftPreview {
  const snapshot = draftSnapshot(draft)
  const slide = (layoutId: string): DesignSlidePreview => {
    const design = designForLayout(snapshot, layoutId)
    return {
      theme: design.theme,
      brandAssets: design.brandAssets,
      frame: design.frame ?? [],
      slideLayout: design.slideLayout ?? null,
    }
  }
  return { cover: slide('cover'), content: slide('title-body') }
}

/** True when both places are the same corner and the same size. */
export const isSamePlace = (a: LogoPlacement | undefined, b: LogoPlacement | undefined) =>
  a?.corner === b?.corner && a?.size === b?.size

type LogoFields = Pick<DesignSystemProposal, 'brandAssets' | 'logoPlacementFrom' | 'logoPlacementFile' | 'notUsed'>

/**
 * The logo fields with the placement that the user chose in the review. A new placement comes from the user, so its
 * source is `words`. The same placement keeps its citation, and no placement keeps the logo as it is, without a
 * default corner. The choice closes each open position of the unused items.
 */
export function placeLogo(fields: LogoFields, placement: LogoPlacement | null): LogoFields {
  const { brandAssets, logoPlacementFrom, logoPlacementFile } = fields
  const logo = brandAssets.find(asset => asset.kind === 'logo')
  if (!placement || !logo) return { brandAssets, logoPlacementFrom, logoPlacementFile, notUsed: fields.notUsed }
  const notUsed = fields.notUsed.filter(item => item.kind !== 'other' || item.reason !== LOGO_REASON)
  if (isSamePlace(logo.placement, placement)) return { brandAssets, logoPlacementFrom, logoPlacementFile, notUsed }
  return {
    notUsed,
    brandAssets: brandAssets.map(asset =>
      asset.kind === 'logo' ? { ...asset, placement: { corner: placement.corner, size: placement.size } } : asset,
    ),
    logoPlacementFrom: 'words',
    logoPlacementFile: null,
  }
}
