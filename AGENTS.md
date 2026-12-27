# Memoria: start here

For people and agents. Earl owns the project, and Earl's latest instruction wins over this file. Where documents disagree, "Settled by Earl" in [docs/PLAN.md](docs/PLAN.md) beats SPEC.md. A proposal or a draft is not a decision.

## Read, in this order

1. This file: the rules.
2. [docs/CURRENT.md](docs/CURRENT.md): what is true now, who is working where, the next step.
3. Your task's row in [docs/PLAN.md](docs/PLAN.md): what done means and what waits for Earl.
4. Only what the task needs: the matching headings of [SPEC.md](SPEC.md) (the accepted specification, long), and the drawings in `docs/looks/`.

Do not load the whole of SPEC.md, the changelog or `src/` to get started.

## Where things are

- **GitHub:** `invicta-ctrl/Memoria`, **public** since 2026-12-27: nothing personal goes into a file, a picture, a commit message or an author address. Everything needed to continue is here. Setup and commands are in the [README](README.md).
- **Earl's laptop (Makina):** the main checkout is `D:\Documents\Projects\Astral\memoria`, moved there on 2026-12-27. Keep it on `main`. Work in a worktree under its `worktrees\`, with its own `npm ci` and its own `E2E_PORT` (each run also takes the next port; 8788 is Astral Bridge and 8791 Astral Router, so never use or stop those; `npm run preview` uses 8800).
- **Beside it in `D:\Documents\Projects\Astral`:** `router`, `bridge`, `cortex`, `contracts` and `mcps` are repositories of their own, kept by Antigravity. From here they are read only. What Memoria and Cortex say to each other is in `contracts\CORTEX_CONTRACT.md` (version 1.2.0, frozen, `b29671c` in `invicta-ctrl/Astral-Contracts`). `Astral` itself is not a repository.
- **`Plan/`** in that checkout is Earl's private planning folder. It never enters Git. If a task needs it and you only have GitHub, ask Earl.

## A task, from start to finish

1. **Check it is free.** `git fetch --prune`, then look at the remote branches and open pull requests. A task marked In progress belongs to another session until Earl gives it to you. At most three sessions change app code at the same time; reviews, documents and finished pull requests do not count. If nothing is free, say so and ask Earl.
2. **Claim it.** Update `main`, create one short-lived branch per change (`feat/`, `fix/`, `chore/` or `docs/` plus a few words), add its section to docs/CURRENT.md, and push at once. The pushed branch is the claim.
3. **Work** in small commits and push often. Never edit, clean or remove another session's branch or worktree. While building, run only the check that answers the question in front of you.
4. **Finish.** Add a [CHANGELOG.md](CHANGELOG.md) entry and write the documents as they should read after the merge: your facts under "On `main`", your skills in "Skills used", your section deleted, your row in PLAN.md updated, SPEC.md corrected if the app now differs. Run the checks, push, and open a pull request into `main`. From here on its description carries the state, in place of your section. A screen change then gets its design audit and Earl's look on that pull request, and the findings are fixed or answered there before you ask to merge.
5. **Wait** until the `checks` job is green on the latest commit. Fix a failure at its cause. Never skip a test or weaken a check to get green.
6. **Merge** with a merge commit once Earl gives the go-ahead for that pull request. Never push to `main` directly: GitHub does not block it on the current plan, so the `.githooks/pre-push` hook and this rule do.
7. **Clean up:** confirm the merged branch is gone, then `git switch main && git pull --prune` in your own clone and `git branch -d <branch>`.

**Handing over, at any point:** commit and push everything, then make your section say what is built, which checks really passed, what is unverified and the exact next step. Work that is not pushed is lost to the next agent. When account usage reaches 95%, stop and do this first.

**Worktrees.** Beside `main`, keep at most one. Parallel writers may each have their own only while they work, and the lead removes them when their work is joined. Paused work lives in its pushed branch and in [docs/ARCHIVE-INDEX.md](docs/ARCHIVE-INDEX.md).

**Taking over,** once Earl says so: read the branch's own section, then continue on that branch. On the laptop, run `git status` in its worktree first and commit unfinished work as it is before changing it. From GitHub alone you cannot see unpushed work, so ask Earl whether there is any.

**In docs/CURRENT.md,** a branch's section is edited only on that branch, by the session working on it. In a merge conflict there or in CHANGELOG.md, keep both sides' facts in the layout `main` has.

## Skills

Use a skill when its job comes up, not all of them. All of these are installed on the laptop for Claude Code and Antigravity (checked 2026-12-26). They are not in Codex or in cloud sessions: use the last column there.

| Job | Skill | Without it |
|---|---|---|
| Any code | `ponytail` | Reuse what the code has, make the smallest complete change, leave one test for new logic |
| Build or change a screen | `impeccable`, `make-interfaces-feel-better` | SPEC.md "Design floor" and "Tokens and classes" |
| Motion or glass | `motion-foundations`, `liquid-glass-design` | SPEC.md "Tokens and classes"; honor reduced motion |
| Accessibility | `frontend-a11y` | The axe, target-size and overflow checks in `tests/e2e/support.ts`, plus a keyboard pass |
| First load or 3D | `react-performance` | `npm run check:budget` and SPEC.md "3D" |
| Tests | `e2e-testing` | Copy the pattern in `tests/e2e/support.ts` and `tests/unit/helpers.ts` |
| A bug | `systematic-debugging` | Reproduce it, write the failing test, then fix the cause |
| Review before a pull request | `gstack-review` | Reread the whole diff against SPEC.md and the invariants below |
| Design audit | `impeccable` and `hallmark`, audit mode only, by a session that built none of it. Findings go in the audited pull request; a baseline of `main` goes in docs/CURRENT.md | Write "not run" and ask Earl for one. Your own review is not a substitute |
| Security review (stage 2) | `security-review` | Check `public/_headers`, storage and dependencies by hand |

Log each skill in your section of docs/CURRENT.md: invoked or only read, on what, and the result. Never write "invoked" for a file you read, and say so when one could not run.

## Checks

For a change to documents only, the first three. For anything else the whole set, once when it is finished and again after a fix: `node --test scripts/*.test.mjs`, `node scripts/check-repo.mjs`, `node scripts/privacy-scan.mjs`, `npm run typecheck`, `check:tokens`, `test`, `build`, `check:budget`, `test:e2e`. [CI](.github/workflows/ci.yml) runs all of them on the pull request, so mark one you cannot run as NOT RUN there.

CI also refuses a missing changelog entry, broken Markdown links, secrets, personal data, unpinned actions and app code without an `app` job. The [prune workflow](.github/workflows/prune-branches.yml) deletes merged branches after each merge and every Monday, and keeps any branch with an open or unmerged pull request or newer commits.

## Hard invariants

1. All state goes through `DataAdapter` and its commands. Screens do not touch storage or the network.
2. No raw color outside `src/styles/theme.css`.
3. Kawing & Co. never gets a fifth active task.
4. Sample data is made up. No real person, note, number, weight, food target, location or screenshot enters Git, and `Plan/` stays untracked.
5. The 3D libraries stay out of the first load.
6. The service worker never caches or answers for `/api/*`, `/mcp`, `/cdn-cgi/*` or `/signin`.
7. No sideways overflow, no console errors, WCAG 2.2 AA, targets of 44 px.
8. Nothing is deployed, and no Cloudflare resource is written, without Earl's go-ahead for that action.
9. Never commit secrets. Add a dependency, a folder or a document only when something uses it.
