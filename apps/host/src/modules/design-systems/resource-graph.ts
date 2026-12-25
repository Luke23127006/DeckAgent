import { createHash } from 'node:crypto'
import type { ResourceRef } from './resource-index-validation.ts'

export interface Pin {
  ref: ResourceRef
  digest: string
}

export interface Package {
  bytes: Uint8Array
  children: Pin[]
}

interface Limits {
  depth: number
  nodes: number
  bytes: number
}

export async function resolvePackages(
  root: Pin,
  read: (ref: ResourceRef) => Promise<Package | null>,
  limits: Limits,
): Promise<Pin[]> {
  if (![limits.depth, limits.nodes, limits.bytes].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error('LIMIT')
  const active = new Set<string>()
  const done = new Map<string, { digest: string; height: number }>()
  const ordered: Pin[] = []
  let remaining = limits.bytes
  async function visit(pin: Pin, depth: number): Promise<number> {
    const { origin, id, version } = pin.ref
    const key = JSON.stringify([origin, id, version])
    if (active.has(key)) throw new Error('CYCLE')
    const prior = done.get(key)
    if (prior) {
      if (prior.digest !== pin.digest) throw new Error('DIGEST')
      if (depth + prior.height - 1 > limits.depth) throw new Error('LIMIT')
      return prior.height
    }
    if (depth > limits.depth || done.size + active.size >= limits.nodes) throw new Error('LIMIT')
    active.add(key)
    const resource = await read(pin.ref)
    if (!resource) throw new Error('MISSING')
    remaining -= resource.bytes.byteLength
    if (remaining < 0) throw new Error('LIMIT')
    const digest = createHash('sha256').update(resource.bytes).digest('hex')
    if (digest !== pin.digest) throw new Error('DIGEST')
    let height = 1
    for (const child of resource.children) {
      if (origin === 'server' && child.ref.origin === 'local') throw new Error('SCOPE')
      height = Math.max(height, 1 + (await visit(child, depth + 1)))
    }
    active.delete(key)
    done.set(key, { digest, height })
    ordered.push(pin)
    return height
  }
  await visit(root, 1)
  return ordered
}
