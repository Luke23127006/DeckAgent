import type { Template } from './contracts.ts'
import { DesignError } from './contracts.ts'
import { immutable, isRecord, only } from './json-values.ts'
import { layoutDefinitions, layoutIds } from './layouts.ts'

const templateV4: Template = immutable({
  id: 'html-basic',
  version: 4,
  name: 'HTML Basic',
  format: 'html',
  layouts: layoutIds.map(id => ({
    id,
    contentKinds: layoutDefinitions[id].contentKinds,
    capacity: layoutDefinitions[id].capacity,
  })),
})

export function selectedTemplate(value: unknown): Template {
  if (value === undefined) return templateV4
  if (isRecord(value) && only(value, ['id', 'version']) && value.id === templateV4.id && value.version === 4)
    return templateV4
  throw new DesignError('DESIGN_TEMPLATE_NOT_FOUND')
}

export function listTemplates(format: string): readonly Template[] {
  if (format !== 'html') throw new DesignError('DESIGN_FORMAT_UNAVAILABLE')
  return [templateV4]
}
