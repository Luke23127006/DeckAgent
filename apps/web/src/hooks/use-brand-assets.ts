import type { BrandAssetView } from '@deckagent/host-contracts'
import { useQueries } from '@tanstack/react-query'
import { useEffect } from 'react'
import { readBrandAsset } from '../api/design-systems.ts'

/** The font family of a font asset: `da-` and the first 16 hex characters of its hash, as in the Host. */
export function brandFontFamily(asset: BrandAssetView): string {
  return `da-${asset.id.slice(3, 19)}`
}

/**
 * The `blob:` URL of each logo. The bytes of an asset ID never change, so the page makes one URL for each logo and
 * keeps it until the page closes.
 */
const logoUrls = new Map<string, string>()

function logoObjectUrl(asset: BrandAssetView, bytes: ArrayBuffer): string {
  const found = logoUrls.get(asset.id)
  if (found) return found
  const url = URL.createObjectURL(new Blob([bytes], { type: asset.mediaType }))
  logoUrls.set(asset.id, url)
  return url
}

/** The font IDs that this page added to `document.fonts`, so each font loads one time. */
const addedFonts = new Set<string>()

function useAssetBytes(assets: readonly BrandAssetView[]) {
  return useQueries({
    queries: assets.map(asset => ({
      queryKey: ['brand-asset', asset.id] as const,
      queryFn: () => readBrandAsset(asset.id),
      staleTime: Number.POSITIVE_INFINITY,
    })),
  })
}

function base64(bytes: ArrayBuffer): string {
  let binary = ''
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** The `@font-face` rules of the font assets whose bytes the Browser has, for the `srcdoc` of a slide frame (FR-099.f). */
export function useBrandFontCss(assets: readonly BrandAssetView[]): string {
  const fonts = assets.filter(asset => asset.kind === 'font')
  const results = useAssetBytes(fonts)
  return fonts
    .map((asset, index) => {
      const bytes = results[index]?.data
      return bytes === undefined
        ? ''
        : `@font-face{font-family:"${brandFontFamily(asset)}";src:url(data:${asset.mediaType};base64,${base64(bytes)});font-display:block}`
    })
    .join('')
}

/** Loads the fonts of a design system into the page and gives a URL of its logo, for a sample slide. */
export function useBrandAssets(assets: readonly BrandAssetView[]): { readonly logoUrl: string | null } {
  const results = useAssetBytes(assets)
  const loaded = assets.flatMap((asset, index) => {
    const bytes = results[index]?.data
    return asset.kind === 'font' && bytes !== undefined ? [{ asset, bytes }] : []
  })
  useEffect(() => {
    for (const { asset, bytes } of loaded) {
      if (addedFonts.has(asset.id)) continue
      addedFonts.add(asset.id)
      document.fonts.add(new FontFace(brandFontFamily(asset), bytes))
    }
  }, [loaded])

  const logoIndex = assets.findIndex(asset => asset.kind === 'logo')
  const logo = assets[logoIndex]
  const logoBytes = results[logoIndex]?.data
  const logoUrl = logo && logoBytes !== undefined ? logoObjectUrl(logo, logoBytes) : null
  return { logoUrl }
}
