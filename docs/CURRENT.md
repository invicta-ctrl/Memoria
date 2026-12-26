# Current state

As of 2026-12-26, 12:17 (Asia/Manila). Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**The Body screens come next** ([specification change](looks/body/spec-change.md), accepted), built by the Body session on `Board` and the shell contract; it is paused until the usage limit resets. Hosting on Cloudflare is being set up in another session, and task 7 in [PLAN.md](PLAN.md) waits for its live address. Tasks 4 and 5 belong to sessions that are working or paused, so a new agent does not start them. If Earl hands one over, continue from its section below. If Earl gives you nothing, ask what to do and stop there.

## On `main`

- **Holds:** the launcher (Phase 0, pull request 2), the first redesign (pull request 3), better note search with unsent words kept (pull request 4), and round two of the redesign: Home as a player hub (pull request 7), then the shared pieces, Pulse, Rhythm, Network, the Core sheet, Focus, Notes and Mind, built to [the contract](redesign/contract.md), all with made-up data. Body still has its first-redesign look. Also Body's data foundation (pull request 5): saved data version 2 with an upgrade from version 1, `backup()` and `restore()` on `DataAdapter`, and commands to edit and delete workouts and meals and to manage the exercise list, with no screen for them yet. Also the owner's sign-in and first-time setup (SPEC.md, "Sign-in and setup"). Cloudflare builds and deploys every push to `main` at a private address, behind Cloudflare Access until Earl has made the account and says yes to taking that lock off.
- **Checks:** the local run of the sign-in work on 2026-12-26 passed typecheck, check:tokens, 208 unit and 29 script tests, check-repo and privacy-scan, with a first load of 92.4 kB of 95 kB JavaScript (2.6 kB left) and 8.2 kB of 12 kB CSS. Browser tests run in CI only for cloud sessions; the pull request gives their results.
- **Not verified:** nothing was tried on a real iPhone or in Safari: the floating tab bar, loop swipe, keyboard anchoring, microphone recording, 3D speed, installed-app behaviour, and sheets with a screen reader. The upgrade from saved data version 1 has run only on made-up data.
- **Known gaps:**
  - A task finished from Home can be undone there until Home is left; the habit tick and Mind memory it made stay. Undoing the current mission leaves its linked Focus task finished.
  - `Board` has no hover look of its own (Home adds one to its area boards).
  - The 3D Body figure is a placeholder built in code; no model files.
  - Network cannot add or edit a person. A ring with more than about a dozen people would crowd, and names in the 3D view are small at 320 px. Its 1.1 MB chunk imports a WebGPU build of three that the app does not use.
  - Mind node titles can be cut mid-word (a 60-character limit in `src/core`), and its lens tabs scroll 6 px sideways at 320 px.
  - Sample data saved before the areas work still calls the sleep habit's eight hours a gate.
  - Mind forgets the chosen quality and shape on reload. Small Treemap pillars are drawn larger than their share, as the screen says.
  - A recorded cylinder strength can be changed but not cleared. Body has no screen yet for editing or deleting a logged workout or meal (the commands exist), and no custom meal entry. Unsaved run fields are lost on a tab switch. Unsaved lift sets are kept while the app is open; a reload drops them.
  - Every captured note lands in Mind's `mind` pillar, whatever its tags (`note.captured` in `src/core/commands.ts`).
  - The Core sheet's reset deletes all data saved on this device after one confirmation.
  - A build from before saved data version 2 cannot read upgraded data: it copies that data aside and shows the sample. Close other tabs when updating.
- **Assumed, for Earl to confirm:** the list in [SPEC.md](../SPEC.md) under "Assumptions to confirm"; a run's aim pace is the last run's pace times the heat factor, never adjusted twice; Body's month picker shows the last three saved months plus this one.
- **Sign-in and updates:** the offline page leaves sign-in addresses to the server, and a "Sign in" link shows when the sign-in has ended. Not yet tried on an iPhone.
- **Known limits:** Losing both the password and the recovery code means clearing the account on Cloudflare; what is saved on a device is not touched. The privacy scan does not read Git history. GitHub cannot block a merge with red checks on the current plan.

## Open branches

No branch has a section here. The Body session adds its own on its next branch.


## Skills used

From the session records on the laptop, and Body's cloud session for its own row. The cloud session behind the note search was not checked.

| Work | Invoked | Only read as guidance |
|---|---|---|
| Phase 0 | None | Writers: `ponytail`, `impeccable`, `accessibility`. Reviewers: `review`, `performance`, `ponytail-review` |
| Home and Pulse drawings | None | `impeccable`, `hallmark`, `ponytail`, `make-interfaces-feel-better`, `motion-foundations`, `liquid-glass-design`, `frontend-a11y`, `react-performance`, `gstack-design-taste` |
| First redesign | None | `ponytail` |
| Audit of `main`, since 2026-12-26 09:36 | `impeccable` 4.9.2 and `hallmark` 2.0.0, by a separate auditor | No findings reported yet |
| Body drawings and data foundation (cloud), 2026-12-26 | `claude-api`, for the model prices in the proposal | None |
| Sign-in and updates (cloud), 2026-12-26 | None | None |
| Component rebuild | `impeccable` and `hallmark`, only to confirm that they load | |
| Shared pieces and areas, and their integration, 2026-12-26 | None | `ponytail` |
| Design audit of the areas, 2026-12-26 | By a separate Haiku auditor: `impeccable`'s context loader and detector, and `hallmark`'s sloplint, without rendering | It reviewed the code and screens by hand and ran the full workflow of neither. No blockers; findings fixed or answered on the areas pull request |
| Shell redesign, 2026-12-26 | `hallmark` for the design direction at 09:44, `impeccable` for one audit and polish pass at 09:59 | Results not reported yet |
| Shell and Home finishing pass, 2026-12-26 | `impeccable` 4.9.2 (`polish`, with its detector) and `ponytail`, by the writer of the change | |
| Design audit of pull request 7, 2026-12-26 | None run in full | `impeccable` and `hallmark`, loaded in audit mode by a separate Haiku auditor, which applied their criteria by hand and did not run their full workflows. No blockers; findings fixed or answered on pull request 7 |
| Sign-in and first-time setup (cloud), 2026-12-26 | None: the skills are not in cloud sessions | AGENTS.md's "Without it" column |

The baseline of `main` is still task 4. In the shell and Home finishing pass the Impeccable detector reported one advisory, "bounce easing" on `--ease-spring` in `src/styles/shell.css`; that curve does not overshoot, so it stays.
