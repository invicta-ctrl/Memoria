# Archive index

Where paused and finished work is kept, and how to bring it back. Only a few worktrees stay on the laptop ([AGENTS.md](../AGENTS.md), "A task, from start to finish"); the work itself lives in its pushed branch. Listed as of 2026-12-28. Branches move, so run `git fetch --prune` first.

## Branches

Every branch on origin except `main` and the branches being worked on now, plus `feat/shell-redesign`, which is only on the laptop. The Dependabot branches (`dependabot/*`) are left out: Dependabot makes them again by itself.

| Branch | Commit | For | State | Bring it back |
|---|---|---|---|---|
| `feat/desktop-tauri` | `5ab3f250246fe5c8218c6b442a22557cb511e5781d7092d9849ad2655cce4dfe` | The Windows desktop app: a Tauri shell, the link to Cortex and a private updater | Another session's work. Pull request 41 is open | `git worktree add worktrees/desktop feat/desktop-tauri` |
| `feat/device-sync` | `7cc77fc14dd9b227a974dcb1dcdaacaaae651a6bad904c72413c06e53a3e526c` | One set of data on every signed-in device ([PLAN.md](PLAN.md), task 15) | Built, not in `main`. Pull request 40 is open. Not tried on real devices | `git worktree add worktrees/device-sync feat/device-sync` |
| `feat/live-figure` | `05dfe2d1e59174ffa14e99580c78b23a1534b2b91674e3c8ab47c6d2c9616a26` | A moving 3D body | Paused by Earl. The newest model is not reviewed | `git worktree add worktrees/live-figure feat/live-figure` |
| `feat/living-notes` | `9813a4e960957dea492ce1df633e30b0ed1186acc310f1a71b21d88ed93a83fd` | Pages that rewrite their own lines, joined with voice (saved data version 9) | Unfinished. Typecheck, tokens and unit tests passed; build, budget and browser tests were not run. What is left is in the branch's own `docs/CURRENT.md` | `git worktree add worktrees/living-notes feat/living-notes` |
| `feat/living-sources` | `64ca6d23c4deaf6a49f79aefa74639fa3b24419ee4abb517e12869748a3a032e` | Connected folders and imported files as sources for those pages | Its own tests passed. Not in `main`, and Git shows it is not yet in `feat/living-notes`, whatever [HANDOFF.md](HANDOFF.md) says | `git worktree add worktrees/living-sources feat/living-sources` |
| `fix/mind-daily` | `1e35365f5b52b70595cf6c765a5144987b15bee995c2256a7ef499699a8b598d` | Mind with thousands of notes, Back keeping your place, other word endings in search | Complete by the handoff. Not in `main`, no pull request | `git worktree add worktrees/mind-daily fix/mind-daily` |
| `test/notes-mind` | `299c3974e957d69deb8e7b0c11b7d35e1d33aec802a5df9678f270ae69f84ff5` | A browser test of a day of writing notes | `fix/mind-daily` holds the same change as another commit. Can go once that branch is merged | `git worktree add worktrees/notes-mind test/notes-mind` |
| `feat/shell-redesign` | `9f58c6f8c9ef3fe3b66a29deaa27faaab16a8144337b2c7999fb12cdc1c31fb6` | The shell and Home as a player hub | Merged (pull request 7) and deleted on GitHub. The commit is part of `main` | `git worktree add worktrees/shell-redesign feat/shell-redesign` |

In a clone that has no `feat/shell-redesign`, make it first: `git branch feat/shell-redesign 9f58c6f`.

## Local copies on the laptop

They are in the folder `Memoria-archive`, written `<archive>` below. It is not on GitHub.

| What | Where | Bring it back |
|---|---|---|
| Every branch as of the evening of 2026-12-27. Some have moved since | `<archive>/2026-12-27/all-branches.bundle` | `git fetch <archive>/2026-12-27/all-branches.bundle refs/heads/<branch>:refs/heads/restored/<branch>` |
| What existed only on the laptop before the move, commit `3529000`. Never push it: this repository is public | `<archive>/backup-laptop-2026-12-27.bundle` | `git fetch <archive>/backup-laptop-2026-12-27.bundle refs/remotes/origin/backup/laptop-2026-12-27:refs/heads/backup/laptop-2026-12-27` |
| Files Git ignores from the removed worktrees: test results, pictures, briefs, logs and scripts. Not installed packages, builds or test servers' state | `<archive>/2026-12-27-worktrees/<name>/`, where `<name>` is `figure3d` (`feat/live-figure`), `folders` (`feat/living-sources`), `living` (`feat/living-notes`), `review` (`fix/mind-daily`) or `shell-redesign` | Copy what you need into the new worktree |
