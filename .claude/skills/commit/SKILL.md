---
name: commit
description: Analyze git diffs, split changes into atomic commits when needed, and create Conventional Commits following the 50/72 rule without AI attribution. Use when the user asks to commit changes, split diffs into clean commits, or write commit messages.
user-invocable: true
---

# Git Atomic Commit Skill

Create clean, **atomic** git commits following **Conventional Commits** and the **50/72 formatting rule**, with **no AI attribution** and **no `CHANGELOG.md` edits**.

## Instructions

### 1. Inspect repository state

Run these checks in parallel:
- `git status --short --branch`
- `git diff --cached --stat` and `git diff --cached`
- `git diff --stat` and `git diff`
- `git log --oneline -5` (to match existing repo scope and naming conventions where compatible)

If there are no staged, unstaged, or untracked changes to commit, inform the user and stop.

### 2. Check staging scope and sensitive files

- **Never stage secrets or junk**: skip `.env*`, credentials, keys, tokens, personal scratch files, or build artifacts. Flag them to the user and leave them unstaged.
- **Respect pre-staged changes**:
  - If the index already has staged changes (`git diff --cached` is non-empty) and the user did not ask to commit everything, scope the commit(s) to the staged changes and note any related unstaged/untracked files before touching them.
  - If nothing is staged (or the user asked to commit all changes), inspect all unstaged changes and relevant untracked files.

### 3. Analyze the diff and split into atomic commits

Each commit must solve **one single logical purpose** so it is easy to review and cleanly revertable with `git revert`. Do not bundle unrelated bug fixes, dependency bumps, formatting changes, and new features into one commit.

- **Group by logical concern**: separate distinct responsibilities (e.g., `chore(deps)`, `refactor`, `feat`, `fix`, `test`, `docs`).
- **Order by dependency**: place foundational changes first (config/deps or refactor -> feature/fix -> tests -> docs) so every intermediate commit stays coherent.
- **File-level vs hunk-level splitting**:
  - Prefer grouping whole files (`git add <file1> <file2>`).
  - If a single file mixes two unrelated concerns with clean hunk boundaries, write a targeted patch and stage only those hunks with `git apply --cached` (never run interactive `git add -p`).
  - If unrelated edits inside the same file are tightly interleaved so splitting could break intermediate commits or corrupt patches, tell the user and ask how to proceed instead of forcing a fragile split.
- **Confirmation gate**:
  - **1 clear atomic commit**: proceed directly to staging and committing.
  - **2 or more commits, OR any hunk-level split inside a single file**: present a compact commit plan table (Order, Files/Hunks, Proposed Message) and wait for user approval before committing — unless the user explicitly asked to split and commit without asking.

### 4. Write commit messages (Conventional Commits + 50/72)

Format:
```text
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

Allowed `<type>` values:
- `feat`: new feature
- `fix`: bug fix
- `docs`: documentation only
- `style`: formatting, whitespace, semicolons (no logic change)
- `refactor`: code restructuring without feature or bug fix
- `perf`: performance improvement
- `test`: adding or updating tests
- `chore`: build tools, dependencies, or configs outside app source

Formatting and style rules:
- **Imperative mood**: must complete `"If applied, this commit will <description>"` (use `add`, `fix`, `update`, `remove` — never `added`, `fixed`, `adding`).
- **Subject line <= 50 characters** (including `<type>`, optional `(<scope>)`, `: `, and `<description>`). No trailing period (`.`). If an optional scope pushes the line over 50 characters, shorten the description or omit the scope.
- **Blank line** between subject and body whenever a body is included.
- **Body <= 72 characters per line**: wrap every line at 72 characters. Focus on **why** the change was made (motivation, trade-offs, behavior impact), not a list of files or a mechanical repeat of *what* changed. Omit the body for small, self-explanatory commits.
- **Footer**: reference issues/tickets (e.g., `Closes #123`, `Refs #45`) and mark breaking changes with `BREAKING CHANGE: <description>` at the start of the footer (optionally paired with `!` after type/scope, e.g., `feat(api)!: ...`).

Hard prohibitions:
- **Never** add `Co-Authored-By` trailers or any attribution to AI tools, agents, or models.
- **Never** create or modify `CHANGELOG.md` as part of committing.

### 5. Stage and execute each commit

For each commit in planned order:
1. Stage only the files or hunks belonging to that commit. (If pre-staged files must be split across multiple commits, unstage with `git reset` only after the user approves the split plan.)
2. Run `git commit` using shell-safe syntax for the current environment:
   - Subject only:
     ```text
     git commit -m "<subject>"
     ```
   - Subject with body and/or footer (works in both PowerShell and Bash):
     ```text
     git commit -m "<subject>" -m "<body wrapped <= 72 chars>" -m "<footer>"
     ```
     Or pipe via stdin with `git commit -F -` (PowerShell here-string `@' ... '@ | git commit -F -`; POSIX `git commit -F - <<'EOF' ... EOF`). Never use Bash-only `$(cat <<'EOF'...)` in Windows PowerShell.
3. If a pre-commit hook fails, report the error and fix the root cause before retrying.

### 6. Verify and report

Run `git status --short` and `git log --oneline -n <count>` (and verify subject <= 50 chars / body lines <= 72 chars / zero AI attribution).

Report:
- Every created commit hash and subject in order.
- Any files intentionally left uncommitted (e.g., secrets, unrelated unstaged work).

## Safety

- **Never** skip hooks with `--no-verify` unless explicitly requested.
- **Never** amend commits that have already been pushed.
- **Never** discard user work with `git reset --hard` or destructive checkout commands.
