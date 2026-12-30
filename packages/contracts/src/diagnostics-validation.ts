import { z } from 'zod'
import type { SystemInfoResponse } from './management.ts'
import { nonNegativeInt } from './validation-primitives.ts'

const runtimeDetailSchema = z.strictObject({
  executablePath: z.string().min(1).max(4096).optional(),
  version: z.string().min(1).max(200).optional(),
  searchedLocations: z.array(z.string().min(1).max(4096)).optional(),
  fixHint: z.string().min(1).max(1000).optional(),
})

const systemInfoSchema = z.object({
  appVersion: z.string().min(1).max(100),
  nodeVersion: z.string().min(1).max(100),
  platform: z.string().min(1).max(100),
  dataRoot: z.string().min(1).max(4096),
  runtime: z.object({
    available: z.boolean(),
    reason: z.string().optional(),
    detail: runtimeDetailSchema.optional(),
  }),
  storageBytes: z.object({
    databases: nonNegativeInt,
    attachments: nonNegativeInt,
    decks: nonNegativeInt,
    runtime: nonNegativeInt,
    total: nonNegativeInt,
  }),
})

/** Decodes `GET /api/system/info`. */
export function decodeSystemInfoResponse(value: unknown): SystemInfoResponse {
  const parsed = systemInfoSchema.safeParse(value)
  if (!parsed.success) throw new Error('INVALID_RESPONSE')
  const data = parsed.data
  return {
    appVersion: data.appVersion,
    nodeVersion: data.nodeVersion,
    platform: data.platform,
    dataRoot: data.dataRoot,
    runtime: {
      available: data.runtime.available,
      ...(data.runtime.reason === undefined ? {} : { reason: data.runtime.reason }),
      ...(data.runtime.detail === undefined
        ? {}
        : {
            detail: {
              ...(data.runtime.detail.executablePath === undefined
                ? {}
                : { executablePath: data.runtime.detail.executablePath }),
              ...(data.runtime.detail.version === undefined ? {} : { version: data.runtime.detail.version }),
              ...(data.runtime.detail.searchedLocations === undefined
                ? {}
                : { searchedLocations: data.runtime.detail.searchedLocations }),
              ...(data.runtime.detail.fixHint === undefined ? {} : { fixHint: data.runtime.detail.fixHint }),
            },
          }),
    },
    storageBytes: {
      databases: data.storageBytes.databases,
      attachments: data.storageBytes.attachments,
      decks: data.storageBytes.decks,
      runtime: data.storageBytes.runtime,
      total: data.storageBytes.total,
    },
  }
}
