# Task 60: Remove a logo or a font from a proposal

Read this file to learn how Task 60 adds the Host route that removes a logo or a font from a proposal (FR-096.f).

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `apps/host/src/modules/design-systems/design-systems.proposals.ts` (the interface `HeldProposal`, the methods `view` and `stop`)
- `apps/host/src/modules/design-systems/design-systems.routes.ts` (the routes `/api/design-systems/proposals/:requestId/stop` and `/api/design-systems/assets/:assetId`)
- `e2e/design-system-save.test.mjs` (the function `setup`, the test `A saved design system keeps its fonts and logo, and the bytes stay after a delete`, the function `uploadFile`)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `apps/host/src/modules/design-systems/design-systems.proposals.ts` (new method `removeAsset`)
- Change: `apps/host/src/modules/design-systems/design-systems.routes.ts` (new route)
- Change: `e2e/design-system-save.test.mjs` (a new test at the end)

**Interfaces:**
- Uses: `removeBrandAsset(from, reading, brandAssets, assetId)` from `@deckagent/design`. It gives `{ reading, brandAssets }` or `null`.
- Produces: `DesignSystemProposals.removeAsset(requestId: string, assetId: string): DesignSystemProposalView` and the route `DELETE /api/design-systems/proposals/:requestId/assets/:assetId`.

**STOP when:** Task protocol only

**Forbidden:** Change the contracts in `packages/contracts/`.

- [x] **Step 1: Write the failing test**

At the end of `e2e/design-system-save.test.mjs`, add:

```js
test('The review takes away a font, and the save keeps the other assets', async t => {
  const { read, save, version, f } = await setup(t)
  const font = await readFile(fontPath)
  await uploadFile(f, 'setup-r', 'Head.ttf', font)
  await uploadFile(f, 'setup-r', 'logo.png', logoPng)
  const proposed = await read('setup-r', empty)
  const [logoAsset, fontAsset] = proposed.proposal.brandAssets
  assert.deepEqual([logoAsset.kind, fontAsset.role], ['logo', 'font.heading'])
  const route = id => `design-systems/proposals/${proposed.requestId}/assets/${id}`

  const removed = await f.call(route(fontAsset.id), 'DELETE')
  assert.equal(removed.status, 200)
  assert.deepEqual(removed.data.proposal.brandAssets.map(item => item.id), [logoAsset.id])
  assert.equal(removed.data.proposal.theme['font.heading'], 'system-ui, sans-serif')
  assert.equal(removed.data.proposal.sources['font.heading'], 'kept')
  assert.equal(removed.data.proposal.fileSources['font.heading'], undefined)
  const again = await f.call(route(fontAsset.id), 'DELETE')
  assert.deepEqual([again.status, again.data.error.code], [404, 'BRAND_ASSET_NOT_FOUND'])
  const unknown = await f.call(`design-systems/proposals/req-unknown/assets/${fontAsset.id}`, 'DELETE')
  assert.deepEqual([unknown.status, unknown.data.error.code], [404, 'DESIGN_PROPOSAL_NOT_FOUND'])

  const saved = await save({
    requestId: proposed.requestId,
    name: 'Logo Brand',
    expectedVersion: await version(),
    logoPlacement: { corner: 'top-left', size: 'small' },
  })
  assert.equal(saved.status, 200)
  const listed = saved.data.list.designSystems.find(item => item.id === saved.data.saved.id)
  assert.deepEqual(listed.brandAssets.map(item => item.id), [logoAsset.id])
  assert.equal(listed.theme['font.heading'], 'system-ui, sans-serif')
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-save.test.mjs`
Expected: FAIL. The failing test is `The review takes away a font, and the save keeps the other assets`.

- [x] **Step 3: Implement `removeAsset` and the route**

- `removeAsset(requestId, assetId)`: an unknown request, or a view whose status is not `proposed`, gives `DESIGN_PROPOSAL_NOT_FOUND`. Call `removeBrandAsset(entry.from, entry.reading, entry.brandAssets ?? [], assetId)`. `null` gives `BRAND_ASSET_NOT_FOUND`. Else set `entry.reading` and `entry.brandAssets` to the result, and return `this.view(requestId)`.
- The route: `router.delete('/api/design-systems/proposals/:requestId/assets/:assetId', params({ requestId: WORD_ID }), route(...))`. It gives `200` and the result of `proposals.removeAsset(param(req, 'requestId'), String(req.params.assetId))`.

- [x] **Step 4: Run the checks**

Run: `corepack pnpm@11.28.5 build && node --test e2e/design-system-save.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 check:boundaries`
Expected: exit code 0.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
