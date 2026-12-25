import { Uint8ArrayReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js'

const ENTRY_LIMIT = 2000

/** The parts of an Office package that the filter accepts. A package with too many entries gives no part. */
export async function ooxmlParts(
  bytes: Uint8Array,
  accepts: (name: string) => boolean = () => true,
): Promise<Map<string, Uint8Array>> {
  const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false })
  try {
    const parts = new Map<string, Uint8Array>()
    const entries = await reader.getEntries()
    if (entries.length > ENTRY_LIMIT) return parts
    for (const entry of entries) {
      if (entry.directory || !accepts(entry.filename)) continue
      parts.set(entry.filename, await entry.getData(new Uint8ArrayWriter()))
    }
    return parts
  } finally {
    await reader.close()
  }
}
