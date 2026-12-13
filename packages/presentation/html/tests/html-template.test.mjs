import assert from 'node:assert/strict'
import test from 'node:test'
import { HtmlFormatAdapter } from '../lib/index.js'
import { resolveDesign } from '@deckagent/design'

test('the shipped policy refuses unsafe CSS', async () => {
  const html = new HtmlFormatAdapter()
  const context = { design: resolveDesign(), layoutId: 'title-body', assets: [] }
  await assert.rejects(
    async () => html.build('<h1 style="border:1px solid red">Bad</h1>', context),
    error => error.code === 'ARTIFACT_UNSAFE_CSS' && error.issues.some(i => i.path.includes('border')),
  )
})

test('a second executable template consumes the same document contract without changing the workflow', async () => {
  const document = {
    schemaVersion: 1,
    slideId: 'second-template',
    title: 'Environment',
    layoutIntent: 'title-body',
    nodes: [{ id: 'body', kind: 'bullets', items: ['Forest', 'Ocean'] }],
    provenance: [],
  }
  const template = {
    id: 'html-compact-proof',
    version: 1,
    style: '.da-slide{display:flex;flex-direction:column;gap:12px}.da-body{display:block}',
  }
  const html = new HtmlFormatAdapter(template)
  const context = {
    design: { ...resolveDesign(), template: { id: template.id, version: template.version } },
    layoutId: 'title-body',
    document,
    assets: [],
  }
  assert.match(html.build(html.context(context).starter, context).preview, /gap:12px/)
  assert.throws(() => html.build(html.context(context).starter, { ...context, design: resolveDesign() }), {
    code: 'FORMAT_TEMPLATE_UNAVAILABLE',
  })
  assert.throws(
    () => html.build(html.context(context).starter.replace('Forest', 'Changed'), context),
    error => error.code === 'ARTIFACT_REQUIRED_CONTENT_MISSING' && error.issues[0].path === 'document.body',
  )
  assert.throws(() => html.build(html.context(context).starter + '<p>Unrecorded assertion</p>', context), {
    code: 'ARTIFACT_UNRECORDED_CONTENT',
  })
})
