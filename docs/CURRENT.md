# Current state

As of 2026-12-26, 10:05 (Asia/Manila). Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**Pull request 5 (Body's data foundation) is built and waits for Earl's yes to merge.** It must first take in `main`. Tasks 2 to 5 in [PLAN.md](PLAN.md) belong to sessions that are working or paused, so a new agent does not start them, and tasks 6 and 7 wait for Earl. If Earl hands one over, continue from its section below. If Earl gives you nothing, ask about pull request 5 and stop there.

## On `main`

- **Holds:** the launcher (Phase 0, pull request 2), the first redesign (pull request 3) and better note search with unsent words kept (pull request 4): Home, seven areas and the Core sheet, with made-up data. Nothing is deployed.
- **Checks:** CI passed on pull request 4 on 2026-12-26. Its local run had 155 unit and 262 browser tests, and a first load of 90.4 kB of 95 kB JavaScript, so 4.6 kB is left.
- **Not verified:** nothing was tried on a real iPhone or in Safari: the floating tab bar, loop swipe, keyboard anchoring, microphone recording, 3D speed, installed-app behaviour, and sheets with a screen reader.
- **Known gaps:**
  - The 3D Body figure is a placeholder built in code; no model files.
  - Network cannot add or edit a person. At 390 px some names in the 3D view overlap, and a ring with more than about a dozen people would crowd. The 3D view keeps drawing while open, and its 1.1 MB chunk imports a WebGPU build of three that the app does not use.
  - Mind forgets the chosen quality and shape on reload. Its graph forgets hidden pillars, zoom and place when you leave the view. Small Treemap pillars are drawn larger than their share, as the screen says.
  - A recorded cylinder strength can be changed but not cleared. Body has no editing or deleting of a logged workout, and no custom meal entry. Unsaved run fields are lost on a tab switch. Unsaved lift sets are kept while the app is open; a reload drops them.
  - Every captured note lands in Mind's `mind` pillar, whatever its tags (`note.captured` in `src/core/commands.ts`).
  - The Core sheet's reset deletes all data saved on this device after one confirmation.
- **Assumed, for Earl to confirm:** the list in [SPEC.md](../SPEC.md) under "Assumptions to confirm"; a run's aim pace is the last run's pace times the heat factor, never adjusted twice; Body's month picker shows the last three saved months plus this one.
- **Known limits:** `/api/*` and `/mcp` answer with the app page until a server exists. The privacy scan does not read Git history. GitHub cannot block a merge with red checks on the current plan.

## Open branches

### `feat/mind-graph`

- **State:** built and pushed; no pull request, not merged. As Earl asked on 2026-12-26, Mind's first tab (now "Graph") has two views: a linked-notes graph at `#/mind`, the default, and the 3D brain at `#/mind/brain`. It starts from `c618330` on `feat/components-rebuild`.
- **Checks:** on 2026-12-26: typecheck, check:tokens, unit (186), build, budget (first load 90.4 kB of 95 kB JavaScript, 8.0 kB of 12 kB CSS), script tests (29), check-repo and privacy-scan passed. Browser tests: 121 of 122 passed at each of the three sizes, and the update test passed. The one failure, the switch row test in `core-hub.spec.ts`, comes with the starting commit and is fixed by `60d5ac7` on `feat/components-rebuild`.
- **Not verified:** a real iPhone, iPad or Safari. Touch gestures were driven in Chromium only, and the timing with 500 made-up nodes was headless, so drawing on a real screen is not counted.
- **Next:** take in `main` and `feat/components-rebuild`, run the checks again, then the design audit and the pull request.
- **On the laptop:** worktree `Memoria-graph`. Screenshots in `test-results/shots/graph` (ignored by git).
- **Skills:** none invoked by the integrator; `ponytail` read as guidance. No design audit was run.

### `feat/shell-redesign`

- **State:** built to [the contract](redesign/contract.md), with `Board` taken from `feat/components-rebuild` (67c00d7). `main` is merged in, up to e296c83 (pull requests 4 and 6). No pull request; not merged into `main` or deployed.
- **Done:** tokens, Home, dock, sidebar, More sheet, top bar title.
- **Left:** Impeccable audit and polish pass (not run: usage limit; the skills table below records a start at 09:59 with no results); Meter `ring` in `Board` tiles once Components builds it; "Voice note" needs `#/notes/voice` in Notes; the "Voice note", "Log sleep" and "New task" shortcuts in `src/shell/AddSheet.tsx` open an area, not the control; update `SPEC.md`; try on a real iPhone.
- **Checks before `main` was merged in:** typecheck, check:tokens, unit (143), build, budget, check-repo and privacy-scan passed. Full e2e on the Board build: 246 passed, 3 failed on one new test clicking covered text, 1 (update) not run; the rerun of the shell and update specs after the test fix exited 0.
- **Checks after the merge:** on 2026-12-26, typecheck, check:tokens, unit (157), build, budget (first load 90.4 kB of 95 kB JavaScript, 7.8 kB of 12 kB CSS), script tests (29), check-repo and privacy-scan passed. Browser tests not run since the merge.
- **Pictures:** `test-results/shell-redesign/before` (`main` before pull request 4) and `after` (ignored by git). The after set was taken before the `Board` swap; retaking it failed once and was not retried. No contact sheets.
- **Next:** `E2E_PORT=8790 npm run test:e2e`, then the audit and the pull request.
- **On the laptop:** worktree `.claude/worktrees/shell-redesign` in the main checkout, `E2E_PORT=8790`.
- **For Earl, with the default until answered:** how real profile details get in (Home only shows them), a profile picture (initials), and a player level or total score (none, because the app has no such data).

### `feat/components-rebuild`

- **State:** resumed on 2026-12-26, after a pause for the 5-hour usage limit. `main` (up to e296c83) and `feat/shell-redesign` (up to f182a1d) are merged in. `src/components/Board.tsx` (`67c00d7`) is built with unit tests, to [the contract](redesign/contract.md); Home uses it since the shell merge. Browser, accessibility and Safari checks were not run on it, and `Meter` has no `ring`.
- **Next:**
  1. Finish the shared pieces in `src/components`: a `Meter` ring, a `GroupedList` row with a target and a separate action, a whole-row press for `Switch`, and press feedback in `components.css`, `ui/button.ts` and `ui/segment.ts`.
  2. Then Pulse (not the Fuel panel), Rhythm, Network and the Core sheet. Body and the Fuel panel belong to another branch.
  3. Then Focus, Mind and Notes. They are no longer blocked, because `feat/quieter-brain` is merged.
- **On the laptop:** worktree `Memoria-components`, `E2E_PORT=8791`.

### `claude/project-thread-24vs2y` (Body)

- **State:** the proposal and drawings are in `docs/looks/body/`. The data foundation is built: saved data version 2 with an upgrade from version 1, `backup()` and `restore()` on `DataAdapter`, and commands to edit and delete workouts and meals. Pull request 5 holds it, CI green at 09:56 before pull request 4 was merged. No screen has changed.
- **Next:** merge `main` into it, keeping the layout of this file, and merge pull request 5 after Earl's yes. Then the Body screens, on `Board` and the contract from the two branches above.
- **Careful:** a build from before version 2 cannot read upgraded data. It copies that data aside and shows the sample.
- **Related:** `feat/body-train-eat` (worktree `Memoria-body`) holds only the icons for the drawings.

## Skills used

From the session records on the laptop. The cloud sessions behind Body and the note search were not checked.

| Work | Invoked | Only read as guidance |
|---|---|---|
| Phase 0 | None | Writers: `ponytail`, `impeccable`, `accessibility`. Reviewers: `review`, `performance`, `ponytail-review` |
| Home and Pulse drawings | None | `impeccable`, `hallmark`, `ponytail`, `make-interfaces-feel-better`, `motion-foundations`, `liquid-glass-design`, `frontend-a11y`, `react-performance`, `gstack-design-taste` |
| First redesign | None | `ponytail` |
| Audit of `main`, since 2026-12-26 09:36 | `impeccable` 4.9.2 and `hallmark` 2.0.0, by a separate auditor | No findings reported yet |
| Component rebuild | `impeccable` and `hallmark`, only to confirm that they load | |
| Shell redesign, 2026-12-26 | `hallmark` for the design direction at 09:44, `impeccable` for one audit and polish pass at 09:59 | Results not reported yet |

No finished design audit exists yet. The next ones are task 4.
