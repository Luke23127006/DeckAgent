# Task 83: Show the frame on library cards

Read this file to learn the steps of Task 83, which draws the frame on the library cards.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/design-systems/design-systems.service.ts` (the method `list`)
- `packages/contracts/src/design-systems.ts` (the type `DesignSystemView`) and `packages/contracts/src/design-system-validation.ts` (the schemas `designSystemViewSchema`, `frameListSchema`)
- `apps/web/src/components/design-sample.tsx` (the prop `frame` of `DesignSample`)
- `apps/web/src/pages/design-systems/design-systems-page.tsx`, `apps/web/src/components/deck-design-picker.tsx`, `apps/web/src/pages/design-systems/design-system-setup.tsx` (each `DesignSample` with `assets={item.brandAssets}`)
- `apps/web/tests/design-systems-library.test.tsx` and `e2e/design-system-frame.test.mjs` (the test `A saved frame is kept by the next proposal`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/src/modules/design-systems/design-systems.service.ts`
- Change: `packages/contracts/src/design-systems.ts`, `packages/contracts/src/design-system-validation.ts`
- Change: `apps/web/src/pages/design-systems/design-systems-page.tsx`, `apps/web/src/components/deck-design-picker.tsx`, `apps/web/src/pages/design-systems/design-system-setup.tsx`
- Change: each test file in `apps/web/tests/`, `packages/contracts/tests/`, `apps/host/tests/` and `e2e/` with a design system view object (an object with the key `savedAt`)
- Test: `apps/web/tests/design-systems-library.test.tsx`, `e2e/design-system-frame.test.mjs`

**Interfaces:**
- Produces: `DesignSystemView.frame: readonly DesignSystemFrameShape[]`.

**STOP when:** Task protocol only

**Forbidden:** Put `slideLayout` in the view.

## Rules

| Item | Rule |
| --- | --- |
| View | `list` adds `frame: item.frame ?? []` after `brandAssets` |
| Schema | `designSystemViewSchema` has `frame: frameListSchema` |
| Cards | Each `DesignSample` with `assets={item.brandAssets}` of a `DesignSystemView` also gets `frame={item.frame}` |
| Fixtures | Each design system view object of a test gets `frame: []` after `brandAssets`, when it has no `frame` |

- [x] **Step 1: Write the failing tests**

Add this test to the end of `apps/web/tests/design-systems-library.test.tsx`, and `FR-144.d` to the Expected values source line:

```tsx
it('draws the frame of a design system on its card', async () => {
  const frame = [{ kind: 'ellipse', x: 0.75, y: -0.25, width: 0.5, height: 0.5, fill: '#E8F6F8' }] as const
  server.use(
    http.get(`${origin}/api/design-systems`, () =>
      HttpResponse.json({ version: 3, designSystems: [{ ...neutral, frame: [] }, { ...garden, frame }] }),
    ),
  )
  mount()
  const card = await screen.findByRole('article', { name: 'Garden Editorial' })
  const ellipse = card.querySelector('[data-part="design-sample"] svg[data-part="slide-frame"] ellipse')
  expect(ellipse).toHaveAttribute('fill', '#E8F6F8')
  const plain = screen.getByRole('article', { name: 'DeckAgent Neutral' })
  expect(plain.querySelector('svg[data-part="slide-frame"]')).toBeNull()
})
```

In `e2e/design-system-frame.test.mjs`, in the test `A saved frame is kept by the next proposal`, replace the line with `decodeDesignSystemList(` and `.designSystems.length, 2` by:

```js
  const list = decodeDesignSystemList((await f.call('design-systems')).data)
  assert.deepEqual(list.designSystems.find(item => item.name === 'Framed').frame, frame)
  assert.deepEqual(list.designSystems.find(item => item.name === 'DeckAgent Neutral').frame, [])
```

- [x] **Step 2: Run the tests and make sure that they fail**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-frame.test.mjs`
Expected: FAIL.

- [x] **Step 3: Implement the rules table of this task**

- [x] **Step 4: Run the tests and the checks**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-frame.test.mjs && node --test "packages/contracts/tests/*.test.mjs" && corepack pnpm@11.28.5 test:design-systems && corepack pnpm@11.28.5 test:web --maxWorkers=2 --testTimeout=15000 && corepack pnpm@11.28.5 check:ui-style && corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check`
Expected: PASS. Each command exits with code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
