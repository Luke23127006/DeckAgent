---
name: write-implementation-plan
description: Use when a spec or a set of approved decisions must become a task-by-task implementation plan, before any code changes. Writes a big-picture plan README plus right-sized, contract-first task files so an executor model (for example DeepSeek V4.1 Flash) can implement and test each task cleanly without making design decisions of its own.
---

# Write Implementation Plan

## Overview

A good plan separates **looking ahead** from **execution**:

- **The planner** owns the whole architecture, module boundaries, contracts, invariants, dependency order, and every design decision. Put the big picture in `README.md` before writing any task.
- **The executor** (for example `DeepSeek-V4.1-Flash` at `effort: "high"`) reads `README.md` and one task file. It can read code, grep call sites, write idiomatic implementation and test code from clear contracts, and run verification commands. It should not have to guess design decisions, file ownership, error semantics, or edge-case behavior.

Do not paste facts the executor can find directly (line numbers, line counts, grep dumps, full call-site lists), and do not dump verbatim boilerplate code or full test files into the plan. That wastes tokens, bloats the plan, and goes stale as earlier tasks edit files.

This skill keeps the core principles of `writing-plans` (see `UPSTREAM.md`): DRY, YAGNI, TDD, cohesive tasks, exact files, exact interfaces, and exact verification commands — tuned for strong coding executors without artificial byte or line limits.

Write the plan in clear, unambiguous English. Follow the style principles of `asd-ste100` (`.agents/skills/asd-ste100/SKILL.md`): active voice, one term per concept, concrete criteria, no hedged words. Running `ste-lint.py` is optional, not a required gate.

## Where the plan goes

A plan is a folder, not a single file:

```text
docs/build/<workstream>/<topic>/plan/
```

`<workstream>` states the kind of change:

| Workstream | The plan changes | User-visible behavior |
| --- | --- | --- |
| `feature` | Product code to add or extend behavior specified in `docs/UCs/` | Changes |
| `fix` | Product code to restore specified behavior | Restores specified behavior |
| `refactor` | Code structure, documents, rules, or checks | Does not change |
| `ops` | Build, CI, packaging, release, or runtime environment | Does not change |

`<topic>` is a short kebab-case slug for the area being changed:
- For `feature`: match the use case file name in `docs/UCs/` without `.md` (for example `upload` for `docs/UCs/upload.md`).
- For `fix`: use `issue-<number>` when a GitHub Issue exists, or a short kebab-case bug slug.
- For `refactor` and `ops`: use a descriptive kebab-case slug (for example `boundaries`, `web-react`, `ci`, `runtime`).

Ask the user before creating files only when the request mixes unrelated workstreams or lacks an agreed spec/goal. When a plan for the same workstream and topic already exists, add new tasks to it as a new revision rather than creating a duplicate folder.

The plan folder contains:

| File | Content |
| --- | --- |
| `README.md` | Big-picture architecture, ownership map, decisions, cross-task invariants, global constraints, task protocol, and ordered task table. |
| `task-NN-<slug>.md` | One cohesive task (`NN` = two digits: `01`, `02`, ...; `<slug>` in kebab-case). |

After creating the plan folder, add a link to `<topic>/plan/README.md` in `docs/build/README.md` so `check:docs` passes.

Persisted report files (`../reports/task-NN-<slug>.md` and `../reports/README.md`) are **optional**. In normal delegated execution (for example via River/subagents), the executor returns changed files, command results, and open issues directly in its reply. Create `../reports/` only when the user or workstream explicitly asks for a committed audit trail.

## Before you write tasks

1. **Read the spec or decision record.** Capture every requirement and link its path in `README.md`.
2. **Resolve open choices up front.** Look for "if X, use Y", "choose", "TBD", or unspecified edge cases:
   - If the user should decide, ask before writing tasks.
   - If a measurement or codebase unknown must decide, create an `Investigation` task that states the measurement, pass criteria, and STOP — defer dependent tasks to the next revision.
3. **Design the whole change first ("look ahead").** Before splitting into tasks, sketch in `README.md`:
   - The data/control flow across modules.
   - The module/file ownership map (every file created or modified and its single responsibility).
   - Cross-task invariants (contracts, ordering guarantees, error semantics, boundaries that no task may break).
   - The dependency order so every task leaves the build and tests green.
4. **Pull only the needed repository rules.** Read `AGENTS.md`, relevant `docs/conventions/`, and `LESSONS.md`. Put rules shared by multiple tasks into `Global Constraints` in `README.md`; put single-task rules in that task file.

## Plan and task rules

1. **Big picture in `README.md`, execution focus in tasks.** `README.md` gives the executor enough architectural context to see where its task fits and what later tasks depend on. Each task file stays focused on its own deliverable.
2. **Cohesive task sizing (no arbitrary byte/line caps).** Size each task around **one cohesive, independently verifiable deliverable** (typically 1–5 files, reviewable in one clean diff). Split a task when it mixes unrelated concerns, spans multiple architectural layers without a seam, or introduces a risky jump — never split solely to hit a line or byte number. For a **single-task plan**, use the compact format: omit multi-task sections that add no value (`Cross-Task Invariants`, `Next Revision`, `Depends on`) so plan length stays proportional to the change.
3. **Self-contained tasks.** A task file plus `README.md` contains everything the executor needs. Never write "as in Task 2" or "see above"; restate the exact symbol name, file path, or contract in `Interfaces`.
4. **Read first.** List the exact files (and key symbols or headings for large files) the executor must read before editing, plus any needed skill from [Skill map](#skill-map). Do not hardcode fragile line ranges.
5. **Exact files and contracts.** Name every file to create or modify, the symbols/sections touched, and exact public signatures, types, exports, and error modes.
6. **No open choices.** Never leave words like "choose", "decide", "appropriate", "as needed", or "handle edge cases" unresolved. When a task requires classification or judgment, provide a `Signal | Action` decision table with a final fallback row: `No row matches | Report the item without changing it.`
7. **Behavior-first test specs (not verbatim code dumps).** Specify the target test file and a clear list/table of test cases (`Scenario / input -> Expected observable behavior`), covering happy paths, key invariants, and failure/edge cases. Describe **observable outcomes, not internal mechanisms**; if an outcome is hard to observe (such as listener or timer cleanup), state the allowed observation method or drop the mechanism constraint. Only include a code snippet when a subtle schema, wire payload, or fixture would otherwise be ambiguous. Do not paste boilerplate function bodies unless an algorithm is not determined by the contract and tests.
8. **Real repository commands, prerequisites, and objective criteria.** Use the repo's real scripts with the available package manager (`pnpm <script>`, or `corepack pnpm@11.28.5 <script>` when `corepack` is installed) in shell-neutral form — do not assume Git Bash or hardcode `corepack`. Include any **fresh-worktree build prerequisites** (for example running `pnpm build` once before tests that import built workspace packages). **Keep machine-specific settings out of the plan** (for example `--maxWorkers=2`, memory caps, or local paths); pass those in the executor prompt when dispatching, never in tracked plan files. State `Expected` as an objective criterion (exit code 0, `# fail 0`, specific test names passing, or zero matches), never pasted log output.
9. **Explicit STOP and Forbidden boundaries.** Put default STOP and Forbidden rules once in `README.md`'s Task protocol; add only task-specific rules in individual task files.

## Task types

| Type | The plan gives | The executor provides |
| --- | --- | --- |
| `Code` | Files, interfaces/contracts, invariants, edge cases, behavioral test cases, verification commands | Idiomatic implementation and tests following TDD and repo conventions |
| `Move or rename` | Old-to-new path/symbol mapping and zero-remaining-reference checks | Finding and updating all import/call sites |
| `Diagnosis` | Questions, search scope, report columns, and decision tables | Findings, counts, and classified tables |
| `Investigation` | Measurement procedure, pass criteria, and STOP | Measured result for the next plan revision |

## Skill map

Include a skill in `Read first` when the task matches:

| Condition | Skill or convention file |
| --- | --- |
| Writes or changes production code or tests | `.agents/skills/tdd/SKILL.md` |
| Changes a module boundary or public interface | `.agents/skills/codebase-design/SKILL.md` |
| Writes English text read by agents or tools (skills, lint/error messages) | `.agents/skills/asd-ste100/SKILL.md` |
| Writes Vietnamese text read by agents (`docs/conventions/`, `AGENTS.md`) | `.agents/skills/ste-vi/SKILL.md` |
| Writes or changes documentation in `docs/` | `docs/conventions/docs.md` |

## Plan README template

```markdown
# <Feature Name> Implementation Plan

Read this file to learn the architecture, decisions, constraints, and task order for <feature>.

> **For executors:** Read this file and your assigned task file before editing. Execute one task at a time in order, follow TDD, run the listed verification commands, and report changed files, command results, and any open issues or STOP triggers.

**Goal:** <one sentence>

**Spec:** <path to spec, UC, or decision record>

## Architecture & Flow

<Concise explanation or Mermaid diagram showing how components interact, data/control flow, and where boundaries sit.>

## Module & File Ownership

| Path | Responsibility | Tasks |
| --- | --- | --- |
| `<path>` | <single responsibility> | Task 1, Task 2 |

## Decisions

| Topic | Decision | Rationale |
| --- | --- | --- |
| <topic> | <chosen design/value> | <why; prevents executor second-guessing> |

## Cross-Task Invariants

- <Invariant that every task must preserve, e.g. schema compatibility, boundary rule, error contract.>

## Global Constraints

- <Only project rules needed by 2+ tasks: package manager (`pnpm` or `corepack pnpm@11.28.5` if installed), fresh-worktree build prerequisites (e.g., `pnpm build` before web tests), language, formatting, forbidden patterns. Do not put machine-specific flags like `--maxWorkers=2` here.>

### Task Protocol

**STOP when:**
- A verification command fails after two fix attempts or contradicts the spec.
- Existing code differs materially from the task's stated interfaces or assumptions.
- A design decision is missing and cannot be inferred from `Decisions` or `Cross-Task Invariants`.

**Forbidden:**
- Modifying files outside the task's `Files` scope (except justified imports/barrel updates noted in the task).
- Deleting, skipping, or weakening existing tests or checks.
- Adding lint-disable directives or `@ts-expect-error`.
- Committing or pushing changes.

**Task completion:**
- All listed verification commands pass with their expected criteria.
- Mark the task `Done` in the `Tasks` table (and check off steps in the task file if tracking progress in-repo).
- Return a concise summary: changed files, commands run with pass/fail results, and any open issues or unverified risks.

## Review Focus

<Top 3–5 failure modes or subtle invariants reviewers must check across the diff, each linked to the owning task.>

## Tasks

| Task | Depends on | Status | Deliverable | File |
| --- | --- | --- | --- | --- |
| 1 | — | Pending | <short outcome> | [<Title>](task-01-<slug>.md) |

## Next Revision

<Optional: tasks deferred pending an Investigation task. Omit if none.>
```

## Task file template

```markdown
# Task N: <Cohesive Deliverable Title>

Read this file to implement and verify <one verb phrase>.

**Type:** <Code | Move or rename | Diagnosis | Investigation>

**Context:** <1–2 sentences: where this task sits in the architecture and what later tasks rely on.>

**Read first:**
- `README.md` (Architecture, Decisions, Cross-Task Invariants, Global Constraints)
- `<repo/path>` (`<symbol or section>`)
- `.agents/skills/<skill>/SKILL.md`

**Files:**
- Create: `<exact/path>`
- Modify: `<exact/path>` (`<symbol or section>`)
- Test: `<exact/path>`

**Interfaces & Contract:**
- Uses: `<exact names/signatures from existing code or earlier tasks>`
- Produces: `<exact exported signatures, types, and error semantics>`
- Invariants / Edge cases:
  - <concrete rule or edge-case behavior>

**STOP when:** <task-specific triggers, or `Task protocol only`>

**Forbidden:** <task-specific prohibitions, or `Task protocol only`>

## Test Specification

Target: `<exact/test/path>`

| Case | Scenario / Input | Expected Observable Behavior |
| --- | --- | --- |
| 1 | <input or state> | <exact return value, state change, or error> |

<Optional: short snippet only when a fixture, schema, or wire payload would otherwise be ambiguous.>

## Implementation Steps

1. Write failing tests in `<exact/test/path>` covering the cases above and confirm they fail for the expected reason.
2. Implement `<symbols>` in `<exact/path>` to satisfy the contract and pass all tests.
3. Refactor for clarity while keeping module boundaries and invariants intact.

## Verification

- `<exact repo command, e.g. pnpm test:...>` — Expected: exit code 0, all new and existing tests pass.
- `<pnpm typecheck>` — Expected: exit code 0.
- `<pnpm lint>` — Expected: exit code 0.
```

For a `Diagnosis` task, replace `Test Specification` and `Implementation Steps` with the search commands, required output table columns, and any `Signal | Action` decision tables.

## Self-review

Before handing the plan to the user, verify:

1. **Spec coverage:** Every requirement in the spec maps to a task.
2. **Big picture & code accuracy:** `README.md` makes the end-to-end architecture, ownership, invariants, and task dependency order clear, and every factual claim about existing code (symbol names, loop/controller counts, file ownership) is verified against the real files.
3. **No open choices:** Search for `choose`, `decide`, `appropriate`, `as needed`, `TBD`, and `handle edge cases` — resolve each or turn it into a STOP/decision table.
4. **Cohesive sizing:** Each task is a meaningful, independently verifiable increment (neither a monolith nor artificially fragmented).
5. **Self-contained & consistent:** Every task stands alone with `README.md`; exported names/signatures produced by earlier tasks match what later tasks consume.
6. **Signal-to-noise:** No pasted boilerplate code/test dumps, no fragile line numbers, no copied command logs.
7. **Real checks & prerequisites:** Every verification command is a real repository command with objective pass criteria, fresh-worktree build prerequisites (such as `pnpm build`) are stated, and no machine-specific flags (such as `--maxWorkers=2`) or unavailable command wrappers are hardcoded in the plan.
8. **Docs compliance:** Plan lives under `docs/build/<workstream>/<topic>/plan/`, `docs/build/README.md` links to it, and `pnpm check:docs` passes.

Fix any issues found, then present the plan path to the user for review.
