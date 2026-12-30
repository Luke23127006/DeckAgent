// Checks attachment metadata, preview gating, removal, and busy state in jsdom with Testing Library.
// The component receives callbacks. No HTTP operation occurs in this test.
// Run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/attachment-draft.test.tsx
// Expected values follow the Phase 2 execution guide: actual metadata and existing preview/removal behavior.
// Mutation evidence: removing the preview disabled condition makes the rejected-file assertion fail.
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AttachmentDraft } from '../../src/components/attachment-draft.tsx'

afterEach(cleanup)

it('shows file metadata and retains preview and removal gates', () => {
  const ready = { attachmentId: 'ready', name: 'brief.pdf', byteSize: 2048, state: 'ready' as const }
  const rejected = {
    attachmentId: 'bad',
    name: 'film.mp4',
    byteSize: 1048576,
    state: 'rejected' as const,
    rejectionCode: 'ATTACHMENT_TYPE_UNSUPPORTED',
  }
  const draft = { sessionId: 'chat', revision: 1, text: '', attachments: [ready, rejected] }
  const preview = vi.fn()
  const remove = vi.fn()
  const { rerender } = render(<AttachmentDraft draft={draft} busy={false} onPreview={preview} onRemove={remove} />)
  const readyRow = screen.getByText('brief.pdf').parentElement
  const badRow = screen.getByText('film.mp4').parentElement
  if (!readyRow || !badRow) throw new Error('The attachment rows are missing.')
  expect(within(readyRow).getByText('2.0 KiB')).toBeVisible()
  expect(within(badRow).getByText('1.0 MiB')).toBeVisible()
  expect(within(badRow).getByText('This file format is not supported.')).toBeVisible()
  expect(within(badRow).getByRole('button', { name: 'Preview' })).toBeDisabled()
  fireEvent.click(within(readyRow).getByRole('button', { name: 'Preview' }))
  expect(preview).toHaveBeenCalledExactlyOnceWith(ready)
  fireEvent.click(within(badRow).getByRole('button', { name: 'Remove file' }))
  expect(remove).toHaveBeenCalledExactlyOnceWith('bad')
  rerender(<AttachmentDraft draft={draft} busy onPreview={preview} onRemove={remove} />)
  for (const button of screen.getAllByRole('button', { name: 'Remove file' })) expect(button).toBeDisabled()
  expect(screen.getByText('Saving the file to the draft…')).toBeVisible()
})
