---
name: commit-push
description: Analyze git diffs, split changes into atomic Conventional Commits (50/72 rule, no AI attribution), and push safely to the remote. Use when the user wants to commit and push changes in one workflow or ship work to the remote.
user-invocable: true
---

# Git Atomic Commit & Push Skill

Analyze diffs, split changes into **atomic Conventional Commits (50/72)** with **no AI attribution** and **no `CHANGELOG.md` edits**, then push safely to the remote.

## Instructions

### 1. Pre-flight remote and branch check

Run these in parallel with the inspection commands from the `commit` skill:
- `git remote -v` to confirm a remote exists
- `git branch --show-current` to check the current branch

Checks:
- **No remote configured**: stop and inform the user — there is nowhere to push (ask if they want local-only commits instead).
- **Primary branch (`main` or `master`)**: note that pushing will target the primary branch directly. You must warn the user and get confirmation before running `git push`.

### 2. Run the atomic commit workflow

Read and follow [../commit/SKILL.md](../commit/SKILL.md) (Steps 1-6) to inspect diffs, filter sensitive files, split into atomic commits, and create the commit(s).

Hard invariants that always apply:
- **Atomic commits**: split unrelated concerns; show the commit plan and get user approval whenever creating **2 or more commits** or splitting hunks inside a single file (unless the user explicitly opted out).
- **Conventional Commits + 50/72**: `<type>[optional scope]: <description>` with subject <= 50 chars (imperative, no trailing `.`), blank line, body wrapped <= 72 chars/line explaining *why*, optional footer (`Closes #...`, `BREAKING CHANGE:`).
- **No `CHANGELOG.md` edits**.
- **No AI attribution**: never add `Co-Authored-By` or any AI/agent/model trailer.
- **Cross-shell safe `git commit`**: use multiple `-m` flags or `git commit -F -` (never Bash-only `$(cat <<'EOF'...)` in PowerShell).

If there are no changes to commit:
- Check if local commits are already ahead of upstream (`git status --short --branch`).
- If ahead, skip committing and proceed to Step 3 to push.
- If already up to date with no changes, inform the user and stop.

### 3. Confirm primary branch and push

1. If the current branch is `main` or `master` and the user has not already confirmed pushing to it in this request, **warn the user and ask whether to proceed with pushing** before running `git push`.
2. Check upstream tracking (`git rev-parse --abbrev-ref --symbolic-full-name @{u}`):
   - If upstream is configured: run `git push`.
   - If no upstream is configured: run `git push -u origin <branch>`.
3. If the push is rejected (e.g., remote has newer commits, auth/permission error), **report the exact error and stop**. Never force-push or auto-rebase to work around it.

### 4. Verify and report

Run `git status --short --branch` and confirm:
- Working tree is clean (or note intentionally uncommitted files).
- Local branch is synced with its remote tracking branch.

Report:
- Created/pushed commit hash(es) and subjects.
- Target branch name and remote URL.

## Safety

- **Never** use `--force` or `--force-with-lease` on push.
- **Never** skip hooks with `--no-verify` unless explicitly requested.
- **Never** amend commits that have already been pushed.
- **Never** auto-rebase or reset when a push is rejected.
