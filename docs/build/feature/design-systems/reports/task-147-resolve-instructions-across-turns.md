# Task 147 Report · Resolve instructions across turns

Read this file to check the results of [Task 147](../plan/task-147-resolve-instructions-across-turns.md).

## Result

A record of a new turn replaces each active earlier record with its subject and scope. Only the active records change the proposal: the color checks, the layout filters, the required layouts and the replacement of a file color. The held draft keeps the full history. A replaced rule leaves the rules, also when the model repeats it, and stays once in `notUsed` with the reason `Replaced by your rules.`. A conflict stays open until a later clear `set`, `require` or `forbid` answers its subject and scope. A conflict can have a scope. A direct theme edit gives a `set` record at a new turn, so it answers a conflict and replaces an earlier request for its role. Claude executed this task in the foreground.

## Files

- Change `apps/host/src/modules/design-systems/design-instructions.ts`: add `mergeInstructions`, `activeInstructions`, `mergeConflicts`, `decidedInstructions` and `supersededRule`. `readInstructions` did not change.
- Change `apps/host/src/modules/design-systems/design-review.ts`: `preserveRules` takes the history and removes replaced rules with their sources; `preferWords` removes only a conflict for the whole design; `reviewProposal` checks only the decided records, and a request for any color is free of its check only after a later theme edit; `retainEvidence` keeps each replaced rule once in `notUsed`, with the source of the rule in the prior reading.
- Change `apps/host/src/modules/design-systems/design-systems.proposals.ts`: `start` merges the history and the conflicts, keeps the base value of a disputed role (`keepDisputed`) and maps the kind of a model rule from its own row; `view` checks the active records; `review` gives records for a rule and for theme edits at one turn, removes replaced rules with their sources and kinds, and merges the conflicts.
- Change `packages/presentation/design/src/contracts.ts`, `packages/contracts/src/design-systems.ts`, `packages/contracts/src/design-system-validation.ts` and `packages/presentation/design/src/brand-reading.ts`: an optional conflict `scope` of 1 to 100 characters.
- Change `apps/host/src/modules/design-systems/design-systems.prompts.ts`: the conflict sentence of the plan.
- Change `apps/host/tests/design-system-review-rules.test.mjs`: remove `{ todo }` from the three revision tests and add `a scoped revision keeps a global question until a global answer`.

## Checks

Git Bash, Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: `corepack pnpm@11.28.5 build` and the four named tests | 1 | `# pass 0`, `# fail 4`. Each test gives `code: 'ERR_ASSERTION'` |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 5: `node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs e2e/design-system-save.test.mjs` | 0 | `# pass 34`, `# fail 0`, `# todo 5` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` | 0 | 176 pass, 0 fail, 11 todo |
| The same checks after the round 1 fixes | 0 | Step 5 `# pass 34`, `# fail 0`, `# todo 5`; suite 176 pass, 0 fail, 11 todo |
| The five round 1 scenarios, a manual run on the built Host | 0 | Each scenario gives the expected output |
| The same checks after the round 2 fixes | 0 | Step 5 `# pass 34`, `# fail 0`, `# todo 5`; suite 176 pass, 0 fail, 11 todo |
| The seven scenarios of rounds 1 and 2 and a plain theme edit, a manual run on the built Host | 0 | Each scenario gives the expected output |
| The same checks after the round 3 fix | 1 | Step 5 `# pass 34`, `# fail 0`, `# todo 5`; suite 175 pass, 1 fail, 11 todo. The fail is `EBUSY` in `brand-font-renderer.test.mjs`, a baseline file. It passed in its one retry alone. The 118 sentences of the Task 146 report give the same records |
| The round 3 scenarios and a repeated rule, with all earlier scenarios, a manual run on the built Host | 0 | Each scenario gives the expected output |
| The same checks after the confirmation fix | 1 | Step 5 `# pass 34`, `# fail 0`, `# todo 5`; suite 175 pass, 1 fail, 11 todo. The fail is `EBUSY` in `brand-logo-renderer.test.mjs`, a baseline file. It passed in its one retry alone; the 118 sentences of the Task 146 report give the same records; each scenario gives the expected output |
| `readInstructions` on the 118 sentences of the Task 146 report | 0 | The output is the same as before this task |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## Decisions in the code

- A record never replaces a record of its own turn. So two values of one turn, as in `Accent #E4572E. Accent #2563EB.`, stay a conflict.
- The key of a record or a conflict is the subject and the scope in lower case. An absent scope is `all`. A hex value compares without case.
- A conflict from the records of a turn has the literal values. When the values do not differ, as for `set` and `forbid` of one value, it has the clause texts. A conflict for the whole design has no `scope`.
- A request of a rule is replaced when no record with the clause text of the rule is active, an active record has its subject and scope, and no active record agrees with it. A record with a value agrees when it has the same value and the same direction. `set` and `require` are one direction, because a theme edit gives a `set` record. `prefer`, `forbid` and `limit` are each their own direction. A record without a value, as for a layout, agrees only with the same operator. A user who repeats a rule keeps it. A rule with requests for two subjects stays until both are replaced.
- For an open conflict of a theme role for the whole design, the reading keeps the base value with the source `kept`. A revision then takes the value source of the prior reading.
- The text of a theme edit record is the role and the value, as in `color.accent #2563EB`. The text is not a user message.

The plan asks for three exports. `decidedInstructions` and `supersededRule` are two more exports, because `design-review.ts` and `design-systems.proposals.ts` use them.

## Review

Codex has no credits, so Gemini (agy, `gemini-4-hydrogen-xhigh`) reviews this task. The contract is fixed from round 1: the Step 3 table, the Step 4 bullets, the Interfaces block and the Forbidden line. A finding needs a concrete scenario on the changed code. The rounds stop at three.

Round 1 found five defects. Claude ran each scenario on the built Host and fixed it:

1. A conflict between `require` and `forbid` for a layout in one turn still removed or required the layout. Now only the decided records, which are the active records without the records of an open conflict, go to `preferWords`, `scopedRules`, `filterLayouts`, `withLayoutLists` and `reviewProposal`.
2. A `forbid` record of an open color conflict still blocked the save. The same change fixes it.
3. A rule from a review has its own kind, so its record had another operator than the parsed rule, and a later turn did not replace the rule. Now a rule also matches a record with its subject, its scope and its clause text. Also, a required value and a theme edit of one review with two values are a conflict.
4. The list of edited roles stayed across turns, so a later request for the edited role was never checked. Now an edit gives a `set` record that replaces the earlier records of the role, and `reviewProposal` does not use the list of edited roles. A request for any color is free of its check only when a later theme edit changed that color away.
5. Two values of one layout scope were a conflict, but `scopedRules` still made rules of both. The change of item 1 fixes it.

Round 2 found two more defects. Claude ran each scenario on the built Host and fixed it:

1. A theme edit changed a role when the same review opened a conflict for the role, as in an edit to `#E4572E` and the required rule `Accent #111111.`. Now `review` first collects the edits, then merges the conflicts, and then applies only the edits of roles without an open conflict for the whole design.
2. `supersededRule` matched a review rule by its text to the old record and by its operator to the new record, so `Use cards.` with the kind `required` stayed after `Prefer cards.`. Now the records with the clause text of a rule are the records of the rule, and their operator is the operator of the rule. The rule is replaced when all of these records are replaced and no active record repeats the operator and the value.

Round 3 confirmed the fixes of rounds 1 and 2 and found two more defects in `supersededRule`:

1. A rule from a file, as `Always use cards.` from `brand.md`, stayed after the user words `Do not use cards.`, because no user record had the subject before. Step 4 asks to preserve the source of a displaced file rule, so such a rule must be displaced.
2. A theme edit to `#E4572E` after the required rule `Accent #E4572E.` removed the rule, because `set` and `require` were different operators.

Claude replaced the match by operator with one rule of agreement, which the Decisions in the code section gives. The file rule now goes to `notUsed`, and `retainEvidence` gives it the source of the rule in the prior reading. The theme edit now keeps the required rule.

In a confirmation round for the round 3 fix, Gemini confirmed both round 3 scenarios and the earlier scenarios. It found one break of the Step 4 sentence "Match by key and operator": a required color `Accent #E4572E.` stayed after the preference `Prefer accent #E4572E.`, because `prefer` and `require` were one direction. Claude made `prefer` its own direction. Only `set` and `require` are one direction, so a theme edit still keeps a required color. In a second confirmation round, Gemini confirmed this change and gave `T147: SIGN-OFF`.

## STOP and retries

none

## Not proven

- No test covers a conflict between `require` and `forbid` in one turn, or a theme edit that answers a conflict.
- No test covers a replaced rule from a file. The code keeps its source in `notUsed`.
- A rule that the model writes in other words than the user, as `Use #E4572E on cover.` for `Accent #E4572E on cover.`, stays as a second rule. The model reading decides it.
