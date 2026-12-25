# Task 148 Report · Attribute theme values in the Host

Read this file to check the results of [Task 148](../plan/task-148-attribute-theme-values-in-the-host.md).

## Result

The Host gives the source of each theme value from evidence that it can check. A user instruction for the role and the value, or a complete literal in the user fields of this turn, gives `words`. A file citation gives `file`. Another changed value is `inferred`, and the proposal keeps it. An omitted role, or the base value without evidence, keeps the base value. The review gives `inferred` and `methods` from the final sources, so a label of the model is not used. The prompt no longer asks the model for inferred labels. Claude executed this task in the foreground.

## Files

- Create `apps/host/src/modules/design-systems/design-evidence.ts`: `containsLiteral`, `attributeTheme`, `keepFileEvidence` and `themeMethods`.
- Change `apps/host/src/modules/design-systems/design-instructions.ts`: add `namedRoles`, the theme roles that words name with or without a value. `readInstructions` did not change.
- Change `packages/presentation/design/src/contracts.ts` and `packages/contracts/src/design-systems.ts`: the source union has `inferred`.
- Change `packages/contracts/src/design-system-validation.ts`: `proposalFields.sources` accepts `inferred`; `reviewSchema` has `methods`.
- Change `apps/host/src/modules/design-systems/design-review.ts`: `reviewProposal` gives `inferred` in theme order and `methods` after the fields of the insights.
- Change `apps/host/src/modules/design-systems/design-systems.proposals.ts`: `start` calls `attributeTheme` after `preferWords` and before `withBrandAssets`, keeps prior file evidence over an unsupported model value, and removes the edit marker of a role whose value changes again; `review` no longer copies the inferred labels of the model.
- Change `apps/host/src/modules/design-systems/design-systems.prompts.ts`: remove the request for inferred labels.
- Change `apps/host/tests/design-system-review-rules.test.mjs`: remove `{ todo }` from `a value from the model is marked as inferred` and add `the Host checks numeric tokens and ignores incorrect model labels`.

## Checks

Git Bash, Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `corepack pnpm@11.28.5 build` and the two named tests | 1 | `# pass 0`, `# fail 2`. Each test gives `code: 'ERR_ASSERTION'` |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 5: the five test files | 0 | `# pass 53`, `# fail 0`, `# todo 4` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 178 pass, 0 fail, 10 todo |
| The same checks after the round 1 fix | 0 | Step 5 `# pass 53`, `# fail 0`, `# todo 4`; suite 178 pass, 0 fail, 10 todo; the 118 sentences of the Task 146 report give the same records |
| The two round 1 scenarios and a turn without a role, a manual run on the built Host with an uploaded `brand.md` | 0 | Each scenario gives the expected output |
| The same checks after the round 2 fixes | 0 | Step 5 `# pass 53`, `# fail 0`, `# todo 4`; suite 178 pass, 0 fail, 10 todo; the 118 sentences of the Task 146 report give the same records |
| `containsLiteral` on 11 sample texts and `namedRoles` on 7 sample texts, a manual run | 0 | `gpt-4`, `h1`, `50%` and `#12a456` give no number; `Chữ nên dùng #111111.` names only `color.text`; `Theo mẫu này` names no role |
| The same checks after the round 3 fixes | 0 | Step 5 `# pass 53`, `# fail 0`, `# todo 4`; suite 178 pass, 0 fail, 10 todo; the 118 sentences of the Task 146 report give the same records |
| The round 3 scenarios with the earlier file scenarios, a manual run on the built Host | 0 | Each scenario gives the expected output |
| The same checks after the confirmation fix | 0 | Step 5 `# pass 53`, `# fail 0`, `# todo 4`; suite 178 pass, 0 fail, 10 todo; the 118 sentences give the same records; each file scenario gives the expected output |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## Decisions in the code

- A hex literal is a complete `#RRGGBB` token. A number is a complete signed integer or decimal, with `.` or `,` as the decimal separator and an optional `px` unit, also after a space. A number after a letter, a digit, `#`, `.` or `,`, or before `%`, is not a literal. A font is a complete name.
- A literal is not evidence for a role when an active record forbids the value, or binds the value to another theme role. A request for any color and a layout limit bind no role.
- When an active user instruction sets the role to the value and the role also has a file citation, the citation goes to `notUsed` with the reason `Replaced by your rules.`.
- `keepFileEvidence` runs before `retainEvidence` on a revision. A role that the model changed without evidence, with a file source in the prior reading, keeps the prior value when the user fields of this turn do not name the role and no active record forbids the prior value. `namedRoles` finds more roles than the user can mean, as `color` names three roles, because a found role only lets the model value stay as `inferred`.
- The methods are `user.edit`, `user.selection`, `file.assignment`, `user.words`, `pptx.summary` (the location `style summary`), `image.pixel` (the location `reference image`), `file.text`, `model.inference` and `base`.
- `review.inferred` is always present, also as an empty list.

The plan asks for three exports. `keepFileEvidence` is one more export, because `design-systems.proposals.ts` uses it.

## Review

Codex has no credits, so Gemini (agy, `gemini-4-hydrogen-xhigh`) reviews this task. The contract is fixed from round 1, and the rounds stop at three.

Round 1 found that `keepFileEvidence` broke the Step 3 sentence "Keep earlier file evidence over an unsupported replacement unless the user requests a change to this role" in two scenarios. The check used only a record with the role as its subject, so `Make the accent warmer.` restored the file value, and `Do not use #E4572E.` restored the forbidden file value. Now the check uses `namedRoles` on the user fields of this turn, and a forbidden prior value is never restored. Claude ran both scenarios and an unrelated turn on the built Host. The first two keep the new value as `inferred`, and the unrelated turn keeps the file value.

Round 2 found two more defects. Claude fixed both:

1. `namedRoles` compared folded words, so `nên` (should) named the background and `mẫu` (sample) named a color. Now `nền` names the background only with its grave tone, `màu` names a color only with its tone, and the generic color words do not count inside a color alias such as `text color`.
2. A number after a hyphen inside an identifier, as `4` in `gpt-4`, was a literal. Now a sign or a number directly after a letter or a digit and a hyphen is not a literal.

Round 3 confirmed the fixes of rounds 1 and 2 and found two more defects. Claude fixed both:

1. A layout limit, as `No more than 18 cards per slide.`, bound the value 18, so `Body text is 18 px.` gave `inferred` for `type.body`. Now only a record for another theme role binds a value.
2. In `Make the background color darker.`, the word `color` also named the accent and the text, so the file value of the accent was lost. Now a generic color word after a word that names a role belongs to that role.

In a confirmation round, Gemini confirmed both round 3 fixes and found two edge cases of `namedRoles`: `Make the body color darker.` did not name the text color, and a repeated role word, as in `Keep the surface. Make the surface color darker.`, let `color` name the other colors. Now `namedRoles` keeps the roles of the token before. A generic color word after a color role belongs to that role, and after another role, as `body` or `heading`, it names the text color. In a second confirmation round, Gemini confirmed this change and gave `T148: SIGN-OFF`.

## STOP and retries

none

## Not proven

- No test covers a font file, a reference image or a style summary method.
- A font name inside a longer name, as `Inter` in `Inter Tight`, is a match. The theme takes a font only from a font file or the base, so this case does not occur in a reading.
