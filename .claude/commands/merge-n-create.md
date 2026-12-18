---
description: Commit current work, merge it into a target branch, then start a new branch
argument-hint: <target-branch> <new-branch>
allowed-tools: Bash(git:*), Bash(npm run:*), Bash(pnpm:*), Bash(yarn:*), Read, Edit
---

## Context
- Current branch: !`git branch --show-current`
- Working tree status: !`git status --short`
- Local branches: !`git branch --list`
- Changes summary: !`git diff HEAD --stat`

## Task
- Target branch: `$0`
- New branch: `$1`

### 0. Preconditions
- If `$0` or `$1` is missing, stop and ask me for it. Usage: `/merge-n-create <target-branch> <new-branch>`.
- If `$0` doesn't exist locally or on the remote, stop and ask. Don't create it.
- If I'm already on `$0`, stop and ask. There's nothing to merge.
- If a branch named `$1` already exists, stop and ask.

### 1. Commit
- Review the full diff and any untracked files before you stage anything.
- Don't stage secrets (`.env`, keys, credentials) or build artifacts. If you see any, list them for me.
- Write a Conventional Commits message: `type(scope): summary` in imperative mood, 72 characters or fewer, then a blank line and a short body explaining what changed and why.
- If there's nothing to commit, skip to step 2.

### 2. Merge
- Switch to `$0`. If it tracks a remote, run `git pull --ff-only` first.
- Merge the feature branch with `git merge --no-ff <feature-branch>`.

### 3. Resolve issues
- If there are conflicts, resolve each one so that both sides keep what they were trying to do. If the right resolution isn't clear, stop and show me the conflict. Don't guess.
- Run whichever project checks exist (lint, type-check, tests, build). Fix any failures the merge caused and commit those fixes with a `fix:` message.
- Never use `--force`, `reset --hard`, or `--no-verify`.

### 4. New branch
- Create the new branch from the updated `$0`: `git switch -c $1`.

### 5. Report
Summarize: the commit hash and message, the merge result, any conflicts and how you resolved them, which checks ran, and the branch you ended on. Don't push.