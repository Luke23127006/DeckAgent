# Task 146 Report · Read instructions by clause

Read this file to check the results of [Task 146](../plan/task-146-read-instructions-by-clause.md).

## Result

`readInstructions` divides the words of one turn into clauses at punctuation, line breaks and the conjunctions `and`, `but`, `va` and `nhung`. It gives one record for each target, with a subject, a scope and an operator. The Host uses only these records to replace a cited color, to block a missing or excluded color, to remove a forbidden layout and to block a missing required layout. The model lists `requiredLayouts` and `excludedLayouts` are not used. A count limit and a preference never remove a layout. The reader abstains when it is not sure: a missing record leaves the words to the model reading, but a wrong record blocks the save or removes a layout. A clause never takes an operator, a role or a scope from another clause. Claude executed this task in the foreground.

## Files

- Create `apps/host/src/modules/design-systems/design-instructions.ts`: `DesignInstruction`, `readInstructions` and `layoutOf`.
- `design-review.ts` also has `scopedRules`: a scoped instruction that the rules do not have becomes a rule with its kind.
- Change `apps/host/src/modules/design-systems/design-review.ts`: remove `explicitLayouts`, `requestedRole`, the color patterns and `negative`; add `requiredLayouts`; `preferWords`, `filterLayouts` and `reviewProposal` use the records.
- Change `apps/host/src/modules/design-systems/design-systems.proposals.ts`: `turn` and `instructions` in `HeldProposal`; `start`, `view` and `review` use the records; `patch.rule` gives records at its own turn; `RULE_OPERATORS` and `withLayoutLists`.
- Change `apps/host/tests/design-system-review-rules.test.mjs`: remove `{ todo }` from the three clause tests.

## Checks

Git Bash, Node.js 22.19.0.

| Command | Exit | Result |
| --- | --- | --- |
| Step 2: the three tests on the code before this task (Task 144 log, the tests as `todo`) | 0 | `not ok` for each of the three tests, `code: 'ERR_ASSERTION'` |
| `corepack pnpm@11.28.5 build` | 0 | Pass |
| Step 5: `node --test --test-reporter=tap apps/host/tests/design-system-review-rules.test.mjs apps/host/tests/design-system-creation.test.mjs` | 0 | `# pass 23`, `# fail 0`, `# todo 8` |
| `typecheck`, `lint`, `check:boundaries`, `format:check` | 0 | Pass |
| `corepack pnpm@11.28.5 test:design-systems` (round 1) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after the review fixes) | 1 | 170 pass, 14 todo, 2 fail. Each failure is `EBUSY` in a `Temp` cleanup in `apps/host/tests/brand-font-renderer.test.mjs` and `apps/host/tests/brand-logo-renderer.test.mjs` |
| The two files alone | 0 | Each file passed in its first run alone |
| `corepack pnpm@11.28.5 test:design-systems` (after round 2 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 3 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 4 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 5 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 lint` (after round 6 fixes, first run) | 1 | One `unicorn(no-useless-spread)` finding. Claude collects the new indices in a separate array |
| `corepack pnpm@11.28.5 test:design-systems` (after round 6 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 7 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 8 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 9 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 10 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 11 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 12 fixes) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 13 change) | 0 | 172 pass, 0 fail, 14 todo |
| `corepack pnpm@11.28.5 test:design-systems` (after round 14 fix) | 1 | 171 pass, 1 fail, 14 todo. The fail is `EBUSY` in `brand-logo-renderer.test.mjs`, a baseline file. It passed in its one retry alone. |
| `corepack pnpm@11.28.5 check:docs` | 0 | 0 errors |

## Review

Codex reviewed the change read-only. Round 1 gave NO SIGN-OFF with seven errors. Claude fixed all seven:

1. `cards.Use` was one token. Now only a theme key such as `color.accent` keeps a dot inside a token.
2. A positive verb did not start a new clause. Now `Avoid cards prefer timelines` forbids only `cards`.
3. A ban crossed a clause without targets. Now a ban goes only to the next clause, after a conjunction or a comma, when that clause is a bare list. `Avoid cards. Prefer charts and tables.` prefers `table`.
4. A hex value after a count limit gave a `set` record. A number after a role was lost. Now `At most 2 #FF0000 cards` gives only the limit, and `type.lineHeight 1.5` gives `set` with 1.5.
5. `preferWords` ran before `retainEvidence`, which can restore a file value. Now it also runs after `retainEvidence`.
6. A scoped instruction that the model skipped was not in the rules. `scopedRules` adds it with its kind and a null source.
7. `review` stored the new turn before a rejected patch. Now it stores `turn` and `instructions` only after the checks.

Round 2 accepted the seven fixes and gave NO SIGN-OFF with five more errors. Claude fixed all five:

1. `color.Avoid` was one token. Now a token keeps a dot only for a whole theme key.
2. A number after a role did not complete a target. Now a new operator after a number starts a new clause.
3. The number branch came before the layout aliases, so `2 cot` was lost. Now `Không dùng 2 cột` forbids `two-column`.
4. A ban went only to layouts. Now `Avoid #FF0000 and #00FF00` forbids both values.
5. The empty clause between a comma and `and` ended the ban. Now an empty clause keeps it.

Round 3 gave NO SIGN-OFF with two more errors. Claude fixed both:

1. The word `màu` alone counted as an extra word, so `Không dùng màu #FF0000 và màu #00FF00` asked for the second color. Now `mau`, `color` and `colour` are fillers, and the reader forbids both colors.
2. A list after a scope phrase gave global bans. Now `Avoid #FF0000 in cards, tables, and timelines` gives the ban with the scopes `cards`, `table` and `timeline`, and each record cites the whole list.

Codex accepted the Step 2 evidence from the Task 144 log. Then Codex stopped with `Your workspace is out of credits`, so Gemini (`gemini-4-hydrogen-xhigh`, read-only) did round 4. Round 4 gave NO SIGN-OFF. Claude fixed these errors:

1. The reader folded the tones of operators and conjunctions, but the task folds only aliases. `cam` (orange) was a ban, `nó` was `no`, `tranh` (a picture) was a ban, and `những` was a conjunction. Now operators, conjunctions, scope words and fillers compare lower-case tokens with their tones. The code writes them with `\u` escapes. A word without tones stays only when it has no other common meaning.
2. Some plain negations gave positive records. Now `không phải`, `không nên`, `không được`, `đừng`, `not`, `must not`, `should not` and `cannot` are negative. `Dùng cards, không phải table` forbids `table`, and `Chữ không nên dùng #FF0000` forbids that text color.
3. A scope before a comma was lost. Now `On cover, do not use cards` gives the scope `cover`, and `In cards and tables, avoid gradients` gives two scoped records. Each record cites the scope phrase.

Gemini also rejected the suite baseline "passes in one of three runs alone", because the retry rule allows one retry. The plan README now says "passes in its one retry alone".

Round 5 (Gemini) gave NO SIGN-OFF with three scope errors. Claude fixed all three:

1. A bare list after a scoped instruction lost the scope. Now a bare list after a conjunction or a comma keeps the scopes of the clause before it. `On cover, do not use cards and timelines` bans both only on `cover`.
2. `dung` without tones was a verb, so `nội dung` started a new clause. Claude removed it from the verbs.
3. `or` was a filler, so `On cover or closing` was not a scope phrase. Now `or` and `hoặc` join scopes, and a clause has a list of scopes.

All records of one instruction and the bare lists after it cite the whole chain, so `scopedRules` adds one rule for `On cover, do not use cards and timelines`. A comparison of 50 sample sentences before and after this change found the same subjects, scopes, operators and values.

Round 6 (Gemini) gave NO SIGN-OFF with three groups of errors: `or` was not a filler in a bare list, a scope at the end of a chain did not cover the chain, and a ban after a role word did not carry. Claude fixed them. `or` and `hoặc` are fillers again, and the scope join reads them first.

Each round found new phrases, so the loop did not converge. In each error, the reader guessed and the guess became a blocker, a removed layout or a rule. When the reader gives no record, the model reading decides the clause. Step 3 allows this ("No row matches"). So Claude added an abstain rule to `emit` and added no new phrases:

- A `set` or a `prefer` record needs a role word, a positive verb or a must word in the clause.
- A `forbid` record needs a negative word in the clause, or a ban that a bare list carries.
- A carried ban keeps the subject of the ban before it, so `Chữ không nên dùng #FF0000 và #00FF00` forbids both values for `color.text`.

Claude compared the 57 sample sentences before and after the abstain rule. Four records went away, all `prefer`, and one carried ban changed from `color.any` to `color.text`. No other record changed.

Round 7 (Gemini) used the narrow scope: a missing record is correct, and only a wrong record is an error. Gemini found no error in the 57 rows and in Step 4. It found five wrong records. Claude applied the abstain rule and added no phrase that gives a record:

1. `but` and `nhưng` carried a ban. Now a contrast opens no bare list.
2. A role word in a bare list after a ban gave a `set` or a wrong carry. Now that clause gives no record and ends the ban.
3. After a clause with a layout target and a scope at its end, a list of layouts can be targets or scopes. Now it gives no record.
4. A color value with a color role after it had an unsure role. Now that value gives no record.
5. Four more phrases gave wrong records. Now a clause gives no record in these cases:
   - it has an exception word, such as `except` or `trừ`;
   - a must word comes after a negation, as in `Không bắt buộc`;
   - it has a ban with a count;
   - a target comes after a scope word that starts no scope phrase.

   A scope phrase accepts the articles `a`, `an`, `each` and `every`.

Claude compared the 57 rows before and after the round 7 fixes. One record went away, and no record changed. The table in Not proven has 68 rows now.

Round 8 (Gemini) found that Step 4 agrees with the code, and found more wrong records. Claude applied the abstain rule again:

- A positive request with `or` or `hoặc` gives no record, because the user gave alternatives.
- A scope word that starts no known scope phrase, as in `in charts`, makes the clause unsure.
- The list after a scope phrase at the end of a clause gives no record. The reader no longer adds scopes from it.
- A leading scope does not cross a sentence end.
- A bare list that is not a ban, after a scoped clause, gives no record.
- A must word after any negation in the clause makes the clause unsure. `phải` is not a must word, because it also means right.
- The text aliases `chữ` and `màu chữ` keep their tones, so `Màu chủ đề` is not the text color.
- A count limit gives a record only for a layout.

Claude compared the 68 rows before and after the round 8 fixes. Six records went away, and no record changed. The table in Not proven has 81 rows now.

Round 9 (Gemini) found more wrong records. In each case, the clause had a word that the reader did not know, such as `borders`, `over`, `instead`, `thể` or `shouldn't`. Claude replaced the patch approach with one rule: a clause gives records only when the reader knows each word in it. A known word is a target, an operator, a scope phrase or a filler. The fillers now include the function words `is`, `are`, `be`, `should`, `please`, `nên`, `hãy` and `là`. Two more cases now make a clause unsure:

- a second scope phrase in one clause;
- a list of layouts after a leading scope. In this case the rest of the sentence also gives no record.

Claude compared the 81 rows before and after the round 9 fixes. Fourteen records went away, and no record changed. The table in Not proven has 91 rows now.

Round 10 (Gemini) found no wrong record in the 91 rows and in Step 4. It found three wrong records outside the table. Claude fixed them:

1. The function words (`should`, `be`, `nên`, `là` and others) were list fillers, so `and should be #111111` took a carried ban. Now a function word is known, but a clause with one is not a bare list.
2. A split before an operator can be wrong, as in `No cards required` and `Cards should not be #FF0000`. Now a split is sure only when both parts have an operator and the new part has a target. Else both parts give no record.
3. A leading scope covered only the first clause. Now it covers each clause of its sentence, as in `On cover, use #111111 and avoid #FF0000`.

Claude compared the 91 rows before and after the round 10 fixes. One scoped record was added: `On cover, accent #F26B1D and background #FFFFFF` now also gives `set color.background cover #FFFFFF`, because the leading scope covers the sentence. No other record changed. The table in Not proven has 96 rows now.

Round 11 (Gemini) found four wrong records. In each one, a word changed a clause in another part of the same sentence. Claude now reads these words for the whole sentence:

- An exception word, as in `Do not use cards, except on cover`, makes the whole sentence give no record.
- `or` or `hoặc`, as in `Always use cards, tables or timelines`, removes the positive requests of the whole sentence.
- A colon and a line break after a comma do not end the sentence, so `On cover: do not use cards` keeps the scope.
- A contrast does not end a leading scope, so `On cover, do not use #FF0000, but use #111111` gives two records for `cover`.

Claude compared the 96 rows before and after the round 11 fixes. One record went away, and no record changed. The table in Not proven has 104 rows now. In the table, `\n` is a line break.

Round 12 (Gemini) found no wrong record in the 104 rows and in Step 4. It found three wrong records outside the table. Claude fixed them:

1. A sentence end before a conjunction, as in `. And`, did not close the leading scope and the open ban. Now a sentence end closes them, also when its clause is empty.
2. A bare list after a clause with its own scope took the leading scope. Now the first clause after a leading scope takes it, and a later bare list takes the scopes of the clause before it.
3. `or` between a request and a ban, as in `Always use cards, or avoid tables`, kept the ban. Now such a sentence gives no record.

Claude compared the 104 rows before and after the round 12 fixes. No record changed. The table in Not proven has 107 rows now.

Round 13 (Gemini) found no wrong record in the 107 rows and in Step 4. It found three more wrong records outside the table. Rounds 9 to 13 each found three or four such records, and almost all of them came from the state that one clause gave to the next: the carried ban, the leading scope, the scope of the clause before, and the scope at the end of a chain. So Claude did not add more patches. Claude made one change to the structure:

1. Claude removed each carry from one clause to another. With no carry, the 31 tests of Step 1 and the suite still pass, so the plan does not need a carry.
2. A sentence with `or`, `hoặc` or an exception word gives no record, for each operator.
3. When a clause cannot give records, the rest of its sentence gives no record. A clause without an operator after a clause with one is such a clause, as in `Do not use background #FFFFFF and text #111111`.
4. A check after the records does not use the state of the reader: when a sentence has a scope word and a record of the sentence has the scope `all`, the sentence gives no record.

Claude compared the 107 rows before and after the change. Records went away in 26 rows, and no record was added or changed. Most removed records were correct, for example the scoped records after `On cover,` and the second target in `Do not use cards and timelines`. The model reading now decides these words. The table in Not proven has 112 rows now.

Round 14 (Gemini) had a fixed contract: check the table, Step 4 and the three guards, and count a finding outside the table only if it is a `set`, `require` or `forbid` record with scope `all` and it names the guard that it gets past. Gemini confirmed that the 112 rows have no wrong record, that Step 4 agrees with the code, and that the guard for unsure clauses is correct. It found one defect in the other two guards: each break other than a comma or a colon ended the sentence, so `Do not use cards (except on cover).` and `Do not use cards (on cover).` gave `forbid layout.cards all`.

Claude fixed it: only a full stop, a question mark or an exclamation mark ends a sentence. A longer sentence can only remove records, because each guard removes the records of its sentence and a clause gives records without the other clauses. The 112 rows did not change. The table in Not proven has 118 rows now. The owner approved one more round to confirm only this fix. In that round, Gemini confirmed that only these three marks end a sentence, that the three round 14 sentences give no record, that the fix cannot add a record, and that `. And` and `.\n` still start a new sentence. Gemini gave `T146: SIGN-OFF`.

After the fixes, all checks gave the results in the table.

## Deviations from the plan

- Step 3 lets a conjunction carry a leading ban across a bare list of targets. The reader carries no ban, because each carry that Claude tried gave wrong records in review, and no test needs it.
- Step 3 lists `phai` as a must word. The reader does not use `phải` or `phai`, because the word also means right, as in `Góc phải`.

## STOP and retries

Step 2 ran out of order. Claude wrote the code before Claude enabled the tests. The record of the failure comes from the TAP log of Task 144 on the same tests. The first write of `design-instructions.ts` had non-ASCII string literals and the `source-language` rule stopped it. Claude uses ASCII aliases, with a separate fold for the letter d with stroke.

## Not proven

No test covers the sample sentences, because Step 1 adds no test. A later task can use this table as its regression input. Claude made the table with a manual run of `readInstructions` on the code of this report.

| Input | Records (operator, subject, scope, value) |
| --- | --- |
| Dùng cards và tránh gradient. | `prefer layout.cards all`; `forbid visual.gradient all` |
| No more than 3 cards per slide. | `limit layout.cards all 3` |
| Chữ nên dùng #111111. | `set color.text all #111111` |
| Màu nền #FFFFFF, màu chủ đạo #2563EB. | `set color.background all #FFFFFF`; `set color.accent all #2563EB` |
| Do not use cards and timelines. | `forbid layout.cards all` |
| Accent #F26B1D. Do not use cards. Always use two columns. | `set color.accent all #F26B1D`; `forbid layout.cards all`; `require layout.two-column all` |
| Use #F26B1D, a 24 px gap and a 2 px border on cards. | none |
| Use cards avoid gradients | `prefer layout.cards all`; `forbid visual.gradient all` |
| Never use red #FF0000 in tables. | none |
| Prefer cards and timelines. No gradients. Sample: private sample content. | `prefer layout.cards all`; `forbid visual.gradient all` |
| Tối đa 2 cột trên mỗi slide | none |
| color.accent #123456 and color.text #000000 | `set color.accent all #123456`; `set color.text all #000000` |
| Avoid cards.Use tables. | `forbid layout.cards all`; `prefer layout.table all` |
| Avoid cards prefer timelines | `forbid layout.cards all`; `prefer layout.timeline all` |
| Avoid cards. Prefer charts and tables. | `forbid layout.cards all` |
| At most 2 #FF0000 cards | `limit layout.cards all 2` |
| type.lineHeight 1.5 | `set type.lineHeight all 1.5` |
| Do not use cards, tables and timelines. | `forbid layout.cards all` |
| Avoid gradients, cards are fine | `forbid visual.gradient all` |
| Avoid gradients in tables | `forbid visual.gradient table` |
| Pick a color.Avoid cards. | `forbid layout.cards all` |
| Avoid type.lineHeight 1.5 prefer cards | `forbid type.lineHeight all 1.5`; `prefer layout.cards all` |
| Không dùng 2 cột | `forbid layout.two-column all` |
| Avoid #FF0000 and #00FF00 | `forbid color.any all #FF0000` |
| Avoid cards, tables, and timelines | `forbid layout.cards all` |
| Use 2 cards avoid gradients | `prefer layout.cards all`; `forbid visual.gradient all` |
| Không dùng màu #FF0000 và màu #00FF00 | `forbid color.any all #FF0000` |
| Avoid #FF0000 in cards, tables, and timelines. | `forbid color.any cards #FF0000` |
| Avoid gradients in cards and tables. Use timelines. | `forbid visual.gradient cards`; `prefer layout.timeline all` |
| Use cards in tables, avoid gradients | none |
| Dùng màu cam #F26B1D. | none |
| Nền của nó là #FFFFFF. | none |
| Dùng tranh minh họa cho cards. | none |
| Không dùng những màu #FF0000. | none |
| Tránh những layout như cards. | none |
| Dùng cards, không phải table. | `prefer layout.cards all`; `forbid layout.table all` |
| Accent is not #FF0000. | `forbid color.accent all #FF0000` |
| Chữ không nên dùng #FF0000. | `forbid color.text all #FF0000` |
| On cover, do not use cards. | none |
| In tables, avoid #FF0000. | none |
| In cards and tables, avoid gradients. | none |
| khong dung cards va tranh gradient | `forbid layout.cards all` |
| On cover, do not use cards and timelines. | none |
| On cover, avoid #FF0000 and #00FF00. | none |
| On cover, accent #F26B1D and background #FFFFFF. | none |
| Không dùng #FF0000 cho nội dung trong bảng so sánh. | none |
| Màu chữ #111111 cho nội dung trên cover. | none |
| On cover or closing, do not use timelines. | none |
| Trên cards hoặc tables, tránh #FF0000. | none |
| Avoid cards or tables. | none |
| Avoid #FF0000, #00FF00 or #0000FF. | none |
| Không dùng #FF0000, #00FF00 hoặc #0000FF. | none |
| On cover, accent #F26B1D, background #FFFFFF or text #111111. | none |
| On cover, closing or section, do not use timelines. | none |
| On the cover or the closing, do not use timelines. | none |
| Do not use cards and timelines on cover. | none |
| Chữ không nên dùng #FF0000 và #00FF00. | `forbid color.text all #FF0000` |
| Do not use cards, but tables | `forbid layout.cards all` |
| Do not use background #FFFFFF and text #111111 | `forbid color.background all #FFFFFF` |
| Avoid #FF0000, accent #2563EB and #00FF00 | `forbid color.any all #FF0000` |
| Do not use cards on cover, and timelines | `forbid layout.cards cover` |
| Use dark text on #FFFFFF background | none |
| Do not use more than 3 cards | none |
| Do not use cards except on cover | none |
| Avoid #FF0000 in a table | `forbid color.any table #FF0000` |
| Không bắt buộc dùng cards | none |
| Text #111111 background #FFFFFF | `set color.background all #FFFFFF` |
| Do not use cards in this deck | none |
| Accent #F26B1D or #2563EB | none |
| Always use cards or tables | none |
| Avoid #FF0000 in charts | none |
| Do not use cards in appendix | none |
| Use cards on cover, and background #FFFFFF | `prefer layout.cards cover` |
| On cover, cards. Avoid #FF0000. | `forbid color.any all #FF0000` |
| Do not use gradients on cover, and cards | `forbid visual.gradient cover` |
| Don't always use cards | none |
| No more than 2 accent colors | none |
| Không cần phải dùng cards | none |
| Góc phải dùng cards | none |
| Màu chủ đề #2563EB | none |
| Màu chữ #111111 | `set color.text all #111111` |
| Không thể dùng #FF0000 | none |
| You shouldn't use #FF0000 | none |
| Cards aren't required | none |
| Use #111111 text over #FFFFFF | none |
| On cover, cards, not timelines | none |
| Do not use #111111 on cover or #222222 on closing | none |
| Do not use borders for cards | none |
| Use accent #2563EB instead of #FF0000 | none |
| Please use accent #2563EB. | `set color.accent all #2563EB` |
| Background should be #F4F1EA. | `set color.background all #F4F1EA` |
| Accent is not #FF0000 and should be #111111 | `forbid color.accent all #FF0000` |
| Chữ không phải #FF0000 và nên là #111111 | `forbid color.text all #FF0000` |
| No cards required | none |
| Cards should not be #FF0000 | none |
| On cover, use #111111 and avoid #FF0000 | none |
| Always use cards, tables or timelines. | none |
| Accent #F26B1D, #2563EB or #111111. | none |
| Do not use cards, except on cover. | none |
| Không dùng cards, trừ trên cover. | none |
| On cover: do not use cards. | none |
| On cover,\ndo not use cards. | none |
| On cover, do not use #FF0000, but use #111111. | none |
| Avoid cards.\nUse tables. | `forbid layout.cards all`; `prefer layout.table all` |
| On cover, do not use cards. And always use tables. | `require layout.table all` |
| On cover, use #111111 and in tables avoid #FF0000 and #00FF00 | none |
| Always use cards, or avoid tables. | none |
| Accent #FF0000, or avoid #00FF00 | none |
| Do not use #FF0000 text and #00FF00 | none |
| Do not use 2 cards and tables | none |
| On cover use #111111 and avoid #FF0000 | none |
| Do not use cards, on cover. | none |
| Do not use cards (except on cover). | none |
| Always use cards (or tables). | none |
| Do not use cards (on cover). | none |
| Do not use cards\non cover | none |
| Avoid cards; use tables. | `forbid layout.cards all`; `prefer layout.table all` |
| Accent #F26B1D\nDo not use cards | `set color.accent all #F26B1D`; `forbid layout.cards all` |

A role word without a literal gives a `prefer` record only with a positive verb, and that record changes nothing.
