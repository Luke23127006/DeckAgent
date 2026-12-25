import {
  decodeDesignReviewPatch,
  decodePricingDraftRequest,
  decodePricingSave,
  decodeQuickStart,
  decodeBrandFileUseBody,
  decodeDesignSystemDeleteBody,
  decodeDesignSystemProposalStart,
  decodeDesignSystemSaveBody,
  RequestValidationError,
  type BrandFileList,
  type BrandFileUse,
  type BrandFileView,
} from '@deckagent/host-contracts'
import { Router } from 'express'
import {
  HttpError,
  json,
  param,
  params,
  readJson,
  receiveAttachment,
  route,
  WORD_ID,
} from '../../http/route-helpers.ts'
import type { AttachmentUploadTarget } from '../../http/route-helpers.ts'
import { DesignSystemError } from './design-systems.errors.ts'
import type { DesignSystemProposals } from './design-systems.proposals.ts'
import type { PricingDrafts } from './pricing-drafts.ts'
import type { PricingService } from './pricing.service.ts'
import type { DesignSystemService } from './design-systems.service.ts'

/** Reads a JSON body with a contract decoder. A refused body gives 400 with the code of the decoder. */
async function readBody<T>(req: Parameters<typeof readJson>[0], decode: (value: unknown) => T): Promise<T> {
  try {
    return decode(await readJson(req))
  } catch (error) {
    if (error instanceof RequestValidationError) throw new HttpError(400, error.code)
    throw error
  }
}

/** The operations of the brand files of a setup. `BrandFileStore` implements them. */
interface BrandFileOperations extends AttachmentUploadTarget {
  upload(input: Parameters<AttachmentUploadTarget['upload']>[0]): Promise<BrandFileView>
  list(setupId: string): BrandFileList
  remove(setupId: string, fileId: string): BrandFileList
  setUse(setupId: string, fileId: string, use: BrandFileUse | null): BrandFileList
  clear(setupId: string): BrandFileList
}

/** Reads the bytes of a logo or font of a design system. `SqliteBrandAssetStore` implements it. */
interface BrandAssetReader {
  read(id: string): { readonly mediaType: string; readonly bytes: Uint8Array } | undefined
}

export function createDesignSystemRoutes(
  designSystems: DesignSystemService,
  proposals: DesignSystemProposals,
  files: BrandFileOperations,
  assets: BrandAssetReader,
  pricing: PricingService,
  drafts: PricingDrafts,
): Router {
  const router = Router({ caseSensitive: true, strict: true })
  router.get(
    '/api/design-systems',
    route(async (_req, res) => {
      json(res, 200, designSystems.list())
    }),
  )
  router.post(
    '/api/design-systems',
    route(async (req, res) => {
      const body = await readBody(req, decodeDesignSystemSaveBody)
      const result = designSystems.save(
        proposals.proposed(body.requestId),
        body.name,
        body.expectedVersion,
        body.logoPlacement ?? null,
      )
      proposals.forget(body.requestId)
      json(res, 200, result)
    }),
  )
  router.delete(
    '/api/design-systems/:designSystemId',
    params({ designSystemId: WORD_ID }),
    route(async (req, res) => {
      const body = await readBody(req, decodeDesignSystemDeleteBody)
      json(res, 200, designSystems.deleteDesignSystem(param(req, 'designSystemId'), body.expectedVersion))
    }),
  )
  router.post(
    '/api/design-systems/proposals',
    route(async (req, res) => {
      json(res, 202, await proposals.start(await readBody(req, decodeDesignSystemProposalStart)))
    }),
  )
  router.get(
    '/api/design-systems/decks',
    route(async (_req, res) => {
      json(res, 200, await proposals.decks())
    }),
  )
  router.get(
    '/api/design-systems/proposals/:requestId',
    params({ requestId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, proposals.view(param(req, 'requestId')))
    }),
  )
  router.patch(
    '/api/design-systems/proposals/:requestId/review',
    params({ requestId: WORD_ID }),
    route(async (req, res) =>
      json(res, 200, proposals.review(param(req, 'requestId'), await readBody(req, decodeDesignReviewPatch))),
    ),
  )
  router.delete(
    '/api/design-systems/proposals/:requestId/assets/:assetId',
    params({ requestId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, proposals.removeAsset(param(req, 'requestId'), String(req.params.assetId)))
    }),
  )
  router.delete(
    '/api/design-systems/proposals/:requestId/frame',
    params({ requestId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, proposals.removeFrame(param(req, 'requestId')))
    }),
  )
  router.delete(
    '/api/design-systems/proposals/:requestId/layouts/:layoutId',
    params({ requestId: WORD_ID, layoutId: WORD_ID }),
    route(async (req, res) =>
      json(res, 200, proposals.removePreference(param(req, 'requestId'), param(req, 'layoutId'))),
    ),
  )
  router.delete(
    '/api/design-systems/proposals/:requestId/slide-layout',
    params({ requestId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, proposals.removeSlideLayout(param(req, 'requestId')))
    }),
  )
  router.post(
    '/api/design-systems/proposals/:requestId/stop',
    params({ requestId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, proposals.stop(param(req, 'requestId')))
    }),
  )
  router.post(
    '/api/design-systems/setups/:setupId/files',
    params({ setupId: WORD_ID }),
    route(async (req, res) => {
      json(res, 201, await receiveAttachment(req, param(req, 'setupId'), files))
    }),
  )
  router.get(
    '/api/design-systems/setups/:setupId/files',
    params({ setupId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, files.list(param(req, 'setupId')))
    }),
  )
  router.delete(
    '/api/design-systems/setups/:setupId/files/:fileId',
    params({ setupId: WORD_ID, fileId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, files.remove(param(req, 'setupId'), param(req, 'fileId')))
    }),
  )
  router.get(
    '/api/design-systems/assets/:assetId',
    route(async (req, res) => {
      const asset = assets.read(String(req.params.assetId))
      if (!asset) throw new DesignSystemError('BRAND_ASSET_NOT_FOUND')
      res.writeHead(200, {
        'content-type': asset.mediaType,
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, max-age=31536000, immutable',
        'content-security-policy': "sandbox; default-src 'none'",
      })
      res.end(asset.bytes)
    }),
  )
  router.put(
    '/api/design-systems/setups/:setupId/files/:fileId/use',
    params({ setupId: WORD_ID, fileId: WORD_ID }),
    route(async (req, res) => {
      const body = await readBody(req, decodeBrandFileUseBody)
      json(res, 200, files.setUse(param(req, 'setupId'), param(req, 'fileId'), body.use))
    }),
  )
  router.delete(
    '/api/design-systems/setups/:setupId',
    params({ setupId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, files.clear(param(req, 'setupId')))
    }),
  )
  router.post(
    '/api/design-systems/quick-start',
    route(async (req, res) => {
      const body = await readBody(req, decodeQuickStart)
      json(res, 200, designSystems.quickStart(body.name, body.expectedVersion))
    }),
  )
  router.get(
    '/api/design-systems/:designSystemId/report',
    params({ designSystemId: WORD_ID }),
    route(async (req, res) => json(res, 200, designSystems.report(param(req, 'designSystemId')))),
  )
  router.get(
    '/api/design-systems/:designSystemId/pricing',
    params({ designSystemId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, pricing.list(param(req, 'designSystemId')))
    }),
  )
  router.post(
    '/api/design-systems/:designSystemId/pricing',
    params({ designSystemId: WORD_ID }),
    route(async (req, res) => {
      json(res, 200, await pricing.save(param(req, 'designSystemId'), await readBody(req, decodePricingSave)))
    }),
  )
  router.post(
    '/api/design-systems/:designSystemId/pricing/draft',
    params({ designSystemId: WORD_ID }),
    route(async (req, res) => {
      const body = await readBody(req, decodePricingDraftRequest)
      const deck = pricing.list(param(req, 'designSystemId'))
      const controller = new AbortController()
      const stop = () => controller.abort()
      res.once('close', stop)
      try {
        const content = await drafts.create(body, deck.layout, controller.signal)
        json(res, 200, content)
      } finally {
        res.off('close', stop)
      }
    }),
  )
  return router
}
