import type { MarkedSlideRegion } from '@deckagent/host-contracts'
import type { ConversationMessage, RunContribution } from '../../runs/ports.ts'
import type { ChatHistoryMessage } from './chats.service.ts'

export interface SlideNodeTextQuery {
  readonly sessionId: string
  readonly slideId: string
  readonly nodeId: string
  readonly subPath?: string
}

export type SlideNodeTextResolver = (query: SlideNodeTextQuery) => string | undefined

const excerptLimit = 500
const missingNodeText = 'node not found in latest revision'

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function resolveExcerpt(
  sessionId: string,
  region: MarkedSlideRegion,
  resolve: SlideNodeTextResolver | undefined,
): string {
  if (!resolve) return missingNodeText
  try {
    const text = resolve({
      sessionId,
      slideId: region.slideId,
      nodeId: region.nodeId,
      ...(region.subPath === undefined ? {} : { subPath: region.subPath }),
    })
    if (text === undefined) return missingNodeText
    return [...text].slice(0, excerptLimit).join('')
  } catch {
    return missingNodeText
  }
}

function buildMarkedRegionsInstruction(
  sessionId: string,
  regions: readonly MarkedSlideRegion[],
  resolve: SlideNodeTextResolver | undefined,
): string {
  const lines = ['<marked-slide-regions>']
  for (const region of regions) {
    const attributes = [
      `slideId="${escapeXml(region.slideId)}"`,
      `nodeId="${escapeXml(region.nodeId)}"`,
      ...(region.subPath === undefined ? [] : [`subPath="${escapeXml(region.subPath)}"`]),
      `label="${escapeXml(region.label)}"`,
    ]
    const text = resolveExcerpt(sessionId, region, resolve)
    lines.push(`  <region ${attributes.join(' ')}>`)
    lines.push(`    <current-text>${escapeXml(text)}</current-text>`)
    lines.push('  </region>')
  }
  lines.push('</marked-slide-regions>')
  return `The user marked these slide regions for this request:\n${lines.join('\n')}`
}

export function createConversationContribution(
  readMessages: (id: string) => Promise<readonly ChatHistoryMessage[]>,
): RunContribution {
  return {
    name: 'conversation',
    async contribute(context) {
      if (context.owner.kind !== 'chat') return {}
      const messages: ConversationMessage[] = []
      for (const message of await readMessages(context.owner.id)) {
        if (message.role !== 'user' && message.role !== 'assistant') continue
        messages.push({
          role: message.role,
          content: message.content,
          ...(message.role === 'assistant' && message.interrupted ? { unfinished: true } : {}),
          ...(message.role === 'user' && message.attachments?.length
            ? { attachments: message.attachments.map(item => ({ attachmentId: item.attachmentId, name: item.name })) }
            : {}),
        })
      }
      return { resources: [{ kind: 'conversation', messages }] }
    },
  }
}

export function createMarkedRegionsContribution(
  regions: readonly MarkedSlideRegion[],
  resolveSlideNodeText?: SlideNodeTextResolver,
): RunContribution {
  return {
    name: 'marked-regions',
    async contribute(context) {
      if (context.owner.kind !== 'chat') return {}
      return { instructions: [buildMarkedRegionsInstruction(context.owner.id, regions, resolveSlideNodeText)] }
    },
  }
}
