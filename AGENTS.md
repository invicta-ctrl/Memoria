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

The `checks` job in [CI](.github/workflows/ci.yml) tests the repository scripts, then looks for missing core files, secrets, merge conflicts, oversized files, broken Markdown links, unpinned actions and a missing changelog entry. The first pull request with app code must add an `app` job that lints, tests and builds it, and make `checks` need that job. CI fails without it.

## Keep it simple

Use the smallest solution that meets the need. Add a dependency, a folder or a document only when something uses it. Never commit secrets or personal data.
