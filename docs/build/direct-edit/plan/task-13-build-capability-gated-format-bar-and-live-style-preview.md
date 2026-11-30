# Task 13: Build capability-gated format bar and live style preview

Read this file to learn the steps of Task 13, which builds `SlideFormatBar` and adds live local style preview to `SlideOverlay`.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/web/src/components/slide-overlay.tsx`
- `apps/web/src/components/published-deck.tsx` (the function `PublishedDeckEditor`)
- `apps/web/src/text.ts` (the object `deckText.editor`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Create: `apps/web/src/components/slide-format-bar.tsx`
- Change: `apps/web/src/text.ts` (`deckText.editor`)
- Change: `apps/web/src/components/slide-overlay.tsx` (`SlideOverlayProps`, live style preview, `onSelectNode`)
- Change: `apps/web/src/components/published-deck.tsx` (`PublishedDeckEditor`)
- Test: `apps/web/tests/slide-format-bar.test.tsx`

**Interfaces:**
- Uses from `@deckagent/host-contracts`: `EditableRegionStyle`, `FormatEditCapabilities`, `NodeStyleOverrides`, `STYLE_FONT_FAMILIES`.
- Produces in `apps/web/src/components/slide-format-bar.tsx`:
  - `export interface SlideFormatBarProps { readonly enabled: boolean; readonly targetNodeId: string | undefined; readonly overrides: NodeStyleOverrides | undefined; readonly computedStyle: EditableRegionStyle | undefined; readonly onChangeStyle: (nodeId: string, next: NodeStyleOverrides | undefined) => void }`
  - `export function SlideFormatBar(props: SlideFormatBarProps): React.JSX.Element | null`

**STOP when:** Task protocol only.

**Forbidden:**
- Never put Vietnamese text inside `apps/web/src/`. All strings in `apps/web/src/text.ts` must be English (`check-source-language`).
- Never unmount `<iframe sandbox="">` in `SlideFrame`.

- [ ] **Step 1: Write failing component tests for capability gating and formatting actions**

Create `apps/web/tests/slide-format-bar.test.tsx`:

```tsx
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { SlideFormatBar } from '../src/components/slide-format-bar.tsx'

afterEach(cleanup)

describe('SlideFormatBar', () => {
  test('renders nothing when nodeStyleOverrides capability is false', () => {
    const { container } = render(
      <SlideFormatBar enabled={false} targetNodeId="__title" overrides={undefined} computedStyle={undefined} onChangeStyle={vi.fn()} />,
    )
    expect(container.firstChild).toBeNull()
  })

  test('emits updated NodeStyleOverrides for bold, alignment, font family, and reset', () => {
    const onChangeStyle = vi.fn()
    render(
      <SlideFormatBar
        enabled
        targetNodeId="n1"
        overrides={{ color: '#0f172a' }}
        computedStyle={{ fontSizePx: 20, fontWeight: '400', textAlign: 'left' }}
        onChangeStyle={onChangeStyle}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    expect(onChangeStyle).toHaveBeenLastCalledWith('n1', { color: '#0f172a', fontWeight: 'bold' })

    fireEvent.click(screen.getByRole('button', { name: 'Align center' }))
    expect(onChangeStyle).toHaveBeenLastCalledWith('n1', { color: '#0f172a', textAlign: 'center' })

    fireEvent.change(screen.getByLabelText('Font family'), { target: { value: 'Georgia, serif' } })
    expect(onChangeStyle).toHaveBeenLastCalledWith('n1', { color: '#0f172a', fontFamily: 'Georgia, serif' })

    fireEvent.click(screen.getByRole('button', { name: 'Reset formatting' }))
    expect(onChangeStyle).toHaveBeenLastCalledWith('n1', undefined)
  })
})
```

- [ ] **Step 2: Run the test and check that it fails**

Run: `corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/slide-format-bar.test.tsx`
Expected: FAIL. `slide-format-bar.tsx` does not exist.

- [ ] **Step 3: Implement `SlideFormatBar`, English labels, and live style preview**

1. In `apps/web/src/text.ts`, add English labels to `deckText.editor`: `formatBarLabel: 'Text formatting'`, `fontFamily: 'Font family'`, `themeFont: 'Theme font'`, `fontSizeDecrease: 'Decrease font size'`, `fontSizeIncrease: 'Increase font size'`, `bold: 'Bold'`, `italic: 'Italic'`, `alignLeft: 'Align left'`, `alignCenter: 'Align center'`, `alignRight: 'Align right'`, `textColor: 'Text color'`, `resetFormatting: 'Reset formatting'`.
2. Create `apps/web/src/components/slide-format-bar.tsx`:
   - Return `null` when `props.enabled === false`.
   - Disable all controls when `props.targetNodeId === undefined`.
   - Render compact toolbar controls using `lucide-react` icons (`AlignCenter`, `AlignLeft`, `AlignRight`, `Bold`, `Italic`, `Minus`, `Plus`, `RemoveFormatting`):
     - Font family `<select aria-label={editorText.fontFamily}>` with `Theme font` (value `''`) and each stack in `STYLE_FONT_FAMILIES`.
     - Font size `-` / current px / `+` buttons (step `2`, clamped `12..144`, fallback `Math.round(props.computedStyle?.fontSizePx ?? 24)`).
     - Bold toggle button (`aria-label={editorText.bold}`, toggles `fontWeight: 'bold'` vs `'normal'`).
     - Italic toggle button (`aria-label={editorText.italic}`, toggles `fontStyle: 'italic'` vs `'normal'`).
     - Alignment buttons (`Align left`, `Align center`, `Align right`).
     - Text color `<input type="color" aria-label={editorText.textColor}>`.
     - Reset formatting button (`aria-label={editorText.resetFormatting}`, calls `onChangeStyle(targetNodeId, undefined)`).
3. In `apps/web/src/components/slide-overlay.tsx`:
   - Add optional `readonly onSelectNode?: (nodeId: string | undefined) => void` to `SlideOverlayProps` and call it whenever selection changes.
   - Read active `NodeStyleOverrides` for each region (`draft.titleStyleOverrides` for `'__title'` or `node.styleOverrides` for a node) and compare against `savedDraft`.
   - When either text OR `styleOverrides` changed compared to `savedDraft`, render the live preview div with merged `region.style` and draft `NodeStyleOverrides`. Apply the same overrides to the active inline `<textarea>`.
4. In `apps/web/src/components/published-deck.tsx`:
   - Track `selectedNodeId` state in `PublishedDeckEditor` (reset to `undefined` when `props.selected.slideId` changes) and pass `onSelectNode={setSelectedNodeId}` to `SlideOverlay`.
   - Render `<SlideFormatBar>` as a compact second row inside `topToolbar` when `editor.state.capabilities.nodeStyleOverrides` is `true`. Wire `onChangeStyle` to `editor.apply({ kind: 'update-node-style', nodeId, ...(next ? { styleOverrides: next } : {}) })`.

- [ ] **Step 4: Run build, tests, and checks**

Run: `corepack pnpm@11.28.5 build && corepack pnpm@11.28.5 test:web`
Expected: PASS. All web test files pass with 0 failures.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: PASS. Exit code 0.

- [ ] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
