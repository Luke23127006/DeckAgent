export {
  applyBrandReading,
  readLogoPlacement,
  logoPlacementFromPictures,
  removeBrandAsset,
  brandFontFamily,
  brandFontValue,
  normalizeDesignSystemName,
  sameDesignSystemName,
  validPlacement,
  withBrandAssets,
} from './brand-reading.ts'

export type { LogoReading } from './brand-reading.ts'

export { characteristicGroups, readCharacteristics } from './characteristics.ts'

export type {
  Characteristic,
  DesignCharacteristics,
  EvidenceItem,
  EvidenceKind,
  Provenance,
} from './characteristics.ts'

export { isLayoutId, layoutDefinitions, layoutIds } from './layouts.ts'
export type { LayoutComposition, LayoutDefinition, LayoutId } from './layouts.ts'
export { frameSvg, slideFrameFromShapes } from './slide-frame.ts'
export { slideLayoutFromSlides } from './slide-layout.ts'
export { DesignError } from './contracts.ts'
export type { WebImageIntent } from './contracts.ts'

export type {
  BrandAsset,
  BrandReading,
  CatalogRef,
  ContentBlock,
  DeckFormat,
  DesignCatalog,
  DesignProfile,
  SurfaceStyle,
  DesignSnapshot,
  DesignSystem,
  FrameShape,
  Layout,
  LogoPlacement,
  PptxLogoPlacement,
  PptxPicture,
  PptxPictureFile,
  PptxShape,
  PptxShapeFile,
  SlideFrameReading,
  SlideContentPlan,
  SlideKindStyle,
  SlideLayoutReading,
  PptxSlideFacts,
  PptxSlideText,
  SlideLayout,
  ChromeItem,
  ChromeRole,
  Template,
  ThemeValues,
  LayoutIssue,
  BrandSource,
  NotUsedRule,
  RuleConflict,
  ThemeRole,
  ThemeValueSource,
} from './contracts.ts'

export { builtInDesignCatalog, createDesignCatalog, listDesignSystems } from './catalog.ts'
export { listTemplates } from './templates.ts'
export { validateTheme } from './theme.ts'
export { decodeDesignSnapshot, designForLayout, resolveDesign, slideKindStyle } from './snapshot.ts'
export { findCompatibleLayouts, resolveLayout, reviewLayouts, validateContentPlan } from './content-plan.ts'

export { selectVariants } from './resource-selection.ts'
export type { LayoutMatch, LayoutNeed, LayoutRow } from './resource-selection.ts'

export { contrast, MIN_CONTRAST } from './slide-frame.ts'
