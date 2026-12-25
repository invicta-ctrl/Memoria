# Memoria workflow

For people and agents. Earl owns the project, and Earl's latest instruction wins over this file.

## Order of work

Build the launcher first and harden it. Start the brain only after that. [docs/ROADMAP.md](docs/ROADMAP.md) tracks the stages.

## Every change

1. Update `main`, then create a short-lived branch: `feat/`, `fix/`, `chore/` or `docs/` plus a few words. One branch holds one change.
2. Add a [CHANGELOG.md](CHANGELOG.md) entry. Update [docs/CURRENT.md](docs/CURRENT.md) when the state or the next step changes.
3. Run the checks in the [README](README.md), push the branch and open a pull request into `main`.
4. Wait until the `checks` job is green on the latest commit. Fix a failure at its cause. Never skip a test or weaken a check to get green.
5. Merge with a merge commit once Earl gives the go-ahead for that pull request.
6. Confirm that the merged branch is gone, along with any additional branch whose work went in with it.

Never push to `main` directly. GitHub does not block that for this repository on its current plan, so the `.githooks/pre-push` hook and this rule do.

## Pruning

The [prune workflow](.github/workflows/prune-branches.yml) runs after each merge into `main` and every Monday. It deletes a branch when its latest commit is part of a pull request that was merged into `main`. It keeps:

- `main` and protected branches
- branches that an open pull request uses
- branches with commits added after the merge, or whose pull request was closed without merging
- new branches with no commits of their own

To see what it would delete, run it by hand from the Actions tab with `dry_run` on. Clean up your own clone after a merge:

```sh
git switch main && git pull --prune
git branch -d <branch>
```

## Checks

The `checks` job in [CI](.github/workflows/ci.yml) tests the repository scripts, then looks for missing core files, secrets, personal data, merge conflicts, oversized files, broken Markdown links, unpinned actions and a missing changelog entry. The `app` job typechecks, tests, builds and drives the launcher in a browser, and `checks` needs it. CI fails if app code has no `app` job.

## Keep it simple

Use the smallest solution that meets the need. Add a dependency, a folder or a document only when something uses it. Never commit secrets or personal data.

## Lean Governance v2.0

[SPEC.md](SPEC.md) is the accepted specification for Phase 0.

### Completion-only testing

While building a slice, run only the check that answers the question in front of you. Run the whole set once, when the slice is complete: `node --test scripts/*.test.mjs`, `node scripts/check-repo.mjs`, `node scripts/privacy-scan.mjs`, `npm run typecheck`, `check:tokens`, `test`, `build`, `check:budget`, `test:e2e`. After a fix, run it again before calling the slice done.

### Hard invariants

1. All state goes through `DataAdapter` and its commands. Screens do not touch storage or the network.
2. No raw color outside `src/styles/theme.css`.
3. Kawing & Co. never gets a fifth active task.
4. Sample data is made up. No real person, note or number enters Git, and `Plan/` stays untracked.
5. The 3D libraries stay out of the first load.
6. The service worker never caches `/api/*` or `/mcp`.
7. No sideways overflow, no console errors, WCAG 2.2 AA, targets of 44 px.
8. Nothing is deployed, and no Cloudflare resource is written, without Earl's go-ahead for that action.
