# Current state

As of 2026-12-26, 13:05 (Asia/Manila). Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**Body's Eat and Cook come next** (steps 3 and 4 of the [specification change](looks/body/spec-change.md)), once Earl gives the food targets, budget and foods to avoid. Tasks 4 and 5 are taken, so a new agent does not start them. If Earl gives you nothing, ask what to do and stop there.

## On `main`

- **Holds:** the launcher (Phase 0, pull request 2), the first redesign (pull request 3), better note search with unsent words kept (pull request 4), and round two of the redesign: Home as a player hub (pull request 7), then the shared pieces, Pulse, Rhythm, Network, the Core sheet, Focus, Notes and Mind, built to [the contract](redesign/contract.md) (pull request 8), and Mind's Map tab with two views, the linked-notes graph (default) and the 3D brain, all with made-up data. Body is Today, Train, Eat and Progress: Today and Train follow the accepted specification, and Eat and Progress still have their first-redesign look. Also Body's data foundation (pull request 5): saved data version 2 with an upgrade from version 1, `backup()` and `restore()` on `DataAdapter`. Every merge into `main` is built and deployed by Cloudflare, behind Earl's private sign-in.
- **Checks:** on 2026-12-26 the graph work passed typecheck, check:tokens, 212 unit and 29 script tests, check-repo and privacy-scan, with a first load of 91.9 kB of 95 kB JavaScript (3.1 kB left) and 8.2 kB of 12 kB CSS. The browser tests run in CI on its pull request.
- **Not verified:** nothing was tried on a real iPhone or in Safari: the floating tab bar, loop swipe, keyboard anchoring, microphone recording, 3D speed, installed-app behaviour, and sheets with a screen reader. The graph's touch gestures were driven in Chromium only, and its speed with 500 made-up nodes was measured without a real screen. The upgrade from saved data version 1 has run only on made-up data.
- **Known gaps:**
  - A task finished from Home can be undone there until Home is left; the habit tick and Mind memory it made stay. Undoing the current mission leaves its linked Focus task finished.
  - `Board` has no hover look of its own (Home adds one to its area boards).
  - The 3D Body figure is a placeholder built in code; no model files.
  - Network cannot add or edit a person. A ring with more than about a dozen people would crowd, and names in the 3D view are small at 320 px. Its 1.1 MB chunk imports a WebGPU build of three that the app does not use.
  - Mind node titles can be cut mid-word (a 60-character limit in `src/core`), and its lens tabs scroll 6 px sideways at 320 px.
  - Sample data saved before the areas work still calls the sleep habit's eight hours a gate.
  - Mind forgets the chosen quality and shape on reload. Its graph forgets hidden pillars, zoom and place when you leave the view, and keeps the shape it settled to when the window turns. Small Treemap pillars are drawn larger than their share, as the screen says.
  - A recorded cylinder strength can be changed but not cleared. Body has no screen for editing a logged meal or the exercise list, and no custom meal entry. Unsaved run fields are lost on a tab switch. Reading run screenshots waits for a server. The plan's thresholds are starting values to tune, not research findings. Unsaved lift sets are kept while the app is open; a reload drops them.
  - Every captured note lands in Mind's `mind` pillar, whatever its tags (`note.captured` in `src/core/commands.ts`).
  - The Core sheet's reset deletes all data saved on this device after one confirmation.
  - A build from before saved data version 2 cannot read upgraded data: it copies that data aside and shows the sample. A build from before version 3 still sees the old copy, not newer changes. Close other tabs when updating.
- **Assumed, for Earl to confirm:** the list in [SPEC.md](../SPEC.md) under "Assumptions to confirm"; a run's aim pace is the last run's pace times the heat factor, never adjusted twice; Body's month picker shows the last three saved months plus this one.
- **Sign-in and updates:** the offline page leaves sign-in addresses to the server, and a "Sign in" link shows when the sign-in has ended. Tested with made-up answers only, not yet behind the real sign-in or on an iPhone.
- **Storage:** saved data is version 3 in the browser's database. The move from the old storage, two tabs at once, a full or refused database and 10,000 notes are tested with made-up data, not on an iPhone.
- **Known limits:** `/api/*` and `/mcp` answer with the app page until a server exists. The privacy scan does not read Git history. GitHub cannot block a merge with red checks on the current plan.

## Open branches

### `feat/body-today-train`: Body's Today and Train

Taken over on 2026-12-26 at 14:00 (Asia/Manila) by a cloud session, at Earl's word.

- **State:** both screens are written. The branch holds `main` and `feat/device-storage` (pull request 12), which it builds on, so it merges after 12.
- **Browser tests:** they run on the pull request.
- **Next step:** fix what the browser tests find. Once 12 is on `main`, take in `main`, and merge with Earl's yes when `checks` is green.
- **Then:** Eat and Cook, which wait for Earl's food targets.

### `feat/workout-builder`: your own workouts, set by set

Claimed on 2026-12-26 at 14:20 (Asia/Manila) by a cloud session. Earl's words and the plan are in [looks/run-lift](looks/run-lift/spec-change.md), part 1. Part 2, automatic planning, is parked. It builds on `feat/body-today-train` and merges after it.

- **Where:** the laptop worktree `Memoria-runlift`. Code is written there by Sonnet 5.6 at high effort through `claude -p`, as Earl asked. Test ports from 8800.
- **State:** saved workouts, their commands, the upgrade to version 5, the total time and the builder screen are written; Train and the tests are not finished. Commits marked wip have not passed the checks.
- **Next step:** finish step 1 from its brief (part 1 of the change), run every check, then open its pull request.
- **Then:** step 2, the set-by-set session and the finish screen; step 3, the new Today. One pull request each, merged when `checks` is green, as Earl asked.
- **Stop:** at $150 of Earl's credit, or when the day's free credit is used up. Push, finish this section and report.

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
| Storage and whose words (cloud), 2026-12-26 | None | None |
| Component rebuild | `impeccable` and `hallmark`, only to confirm that they load | |
| Shared pieces and areas, and their integration, 2026-12-26 | None | `ponytail` |
| Design audit of the areas, 2026-12-26 | By a separate Haiku auditor: `impeccable`'s context loader and detector, and `hallmark`'s sloplint, without rendering | It reviewed the code and screens by hand and ran the full workflow of neither. No blockers; findings fixed or answered on the areas pull request |
| Shell redesign, 2026-12-26 | `hallmark` for the design direction at 09:44, `impeccable` for one audit and polish pass at 09:59 | Results not reported yet |
| Shell and Home finishing pass, 2026-12-26 | `impeccable` 4.9.2 (`polish`, with its detector) and `ponytail`, by the writer of the change | |
| Design audit of pull request 7, 2026-12-26 | None run in full | `impeccable` and `hallmark`, loaded in audit mode by a separate Haiku auditor, which applied their criteria by hand and did not run their full workflows. No blockers; findings fixed or answered on pull request 7 |
| Mind graph (laptop) and its refinement (cloud), 2026-12-26 | None | `ponytail`, by the laptop writers. No design audit was run |

The baseline of `main` is still task 4. In the shell and Home finishing pass the Impeccable detector reported one advisory, "bounce easing" on `--ease-spring` in `src/styles/shell.css`; that curve does not overshoot, so it stays.
