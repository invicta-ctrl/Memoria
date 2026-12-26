# Current state

As of 2026-12-26, 10:15 (Asia/Manila). Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**Body's data foundation (pull request 5) is on `main`, and the [Body specification change](looks/body/spec-change.md) is accepted. The Body screens come next**, built by the Body session on `Board` and the shell contract; it is paused until the usage limit resets. Tasks 3 to 5 in [PLAN.md](PLAN.md) belong to sessions that are working or paused, so a new agent does not start them, and tasks 6 and 7 wait for Earl. If Earl hands one over, continue from its section below. If Earl gives you nothing, ask what to do and stop there.

## On `main`

- **Holds:** the launcher (Phase 0, pull request 2), the first redesign (pull request 3), better note search with unsent words kept (pull request 4) and round two of the redesign for the shell and Home: Home as a player hub built to [the contract](redesign/contract.md), seven areas and the Core sheet, with made-up data. The areas still have their first-redesign look. Also Body's data foundation (pull request 5): saved data version 2 with an upgrade from version 1, `backup()` and `restore()` on `DataAdapter`, and commands to edit and delete workouts and meals and to manage the exercise list, with no screen for them yet. Nothing is deployed.
- **Checks:** the local run on 2026-12-26, with the shell and Home work and pull request 5 together, passed typecheck, check:tokens, 181 unit, 29 script and 277 browser tests, check-repo and privacy-scan, with a first load of 91.8 kB of 95 kB JavaScript (3.2 kB left) and 7.8 kB of 12 kB CSS.
- **Not verified:** nothing was tried on a real iPhone or in Safari: the floating tab bar, loop swipe, keyboard anchoring, microphone recording, 3D speed, installed-app behaviour, and sheets with a screen reader. The upgrade from saved data version 1 has run only on made-up data.
- **Known gaps:**
  - On Home, "Voice note" opens Notes, and in the Add sheet "Voice note", "Log sleep" and "New task" open an area, not the control. The areas must support those links first, so they come with the areas pull request, as does the shared `Meter` `ring` for the round meters on Home's boards.
  - A task completed from Home cannot be undone there. Undoing the current mission leaves its linked Focus task finished.
  - `Board` has no hover look of its own (Home adds one to its area boards).
  - The 3D Body figure is a placeholder built in code; no model files.
  - Network cannot add or edit a person. At 390 px some names in the 3D view overlap, and a ring with more than about a dozen people would crowd. The 3D view keeps drawing while open, and its 1.1 MB chunk imports a WebGPU build of three that the app does not use.
  - Mind forgets the chosen quality and shape on reload. Small Treemap pillars are drawn larger than their share, as the screen says.
  - A recorded cylinder strength can be changed but not cleared. Body has no screen yet for editing or deleting a logged workout or meal (the commands exist), and no custom meal entry. Unsaved run fields are lost on a tab switch. Unsaved lift sets are kept while the app is open; a reload drops them.
  - Every captured note lands in Mind's `mind` pillar, whatever its tags (`note.captured` in `src/core/commands.ts`).
  - The Core sheet's reset deletes all data saved on this device after one confirmation.
  - A build from before saved data version 2 cannot read upgraded data: it copies that data aside and shows the sample. Close other tabs when updating.
- **Assumed, for Earl to confirm:** the list in [SPEC.md](../SPEC.md) under "Assumptions to confirm"; a run's aim pace is the last run's pace times the heat factor, never adjusted twice; Body's month picker shows the last three saved months plus this one.
- **Known limits:** `/api/*` and `/mcp` answer with the app page until a server exists. The privacy scan does not read Git history. GitHub cannot block a merge with red checks on the current plan.

## Open branches

### `feat/components-rebuild`

- **State:** paused on 2026-12-26 for the 5-hour usage limit. `src/components/Board.tsx` is built with unit tests, and no screen uses it yet. Browser, accessibility and Safari checks were not run on it.
- **Next:** the rest of the shared pieces, then Pulse, Rhythm, Network and the Core sheet, then Focus, Mind and Notes. The branch's own section has the list.
- **On the laptop:** worktree `Memoria-components`, `E2E_PORT=8791`.

### `fix/sign-in-updates`

- **State:** in progress on 2026-12-26. Change 1 of the second brain changes: the service worker leaves Cloudflare Access sign-in addresses alone, and a quiet sign-in link shows when the Access session has ended. Nothing on Cloudflare is created or deployed by this branch.
- **Next:** build, check, open the pull request.
- **On the laptop:** worktree `Memoria-signin`, `E2E_PORT` 8811 to 8813.

## Skills used

From the session records on the laptop, and Body's cloud session for its own row. The cloud session behind the note search was not checked.

| Work | Invoked | Only read as guidance |
|---|---|---|
| Phase 0 | None | Writers: `ponytail`, `impeccable`, `accessibility`. Reviewers: `review`, `performance`, `ponytail-review` |
| Home and Pulse drawings | None | `impeccable`, `hallmark`, `ponytail`, `make-interfaces-feel-better`, `motion-foundations`, `liquid-glass-design`, `frontend-a11y`, `react-performance`, `gstack-design-taste` |
| First redesign | None | `ponytail` |
| Audit of `main`, since 2026-12-26 09:36 | `impeccable` 4.9.2 and `hallmark` 2.0.0, by a separate auditor | No findings reported yet |
| Body drawings and data foundation (cloud), 2026-12-26 | `claude-api`, for the model prices in the proposal | None |
| Component rebuild | `impeccable` and `hallmark`, only to confirm that they load | |
| Shell redesign, 2026-12-26 | `hallmark` for the design direction at 09:44, `impeccable` for one audit and polish pass at 09:59 | Results not reported yet |
| Shell and Home finishing pass, 2026-12-26 | `impeccable` 4.9.2 (`polish`, with its detector) and `ponytail`, by the writer of the change | |
| Design audit of pull request 7, 2026-12-26 | None run in full | `impeccable` and `hallmark`, loaded in audit mode by a separate Haiku auditor, which applied their criteria by hand and did not run their full workflows. No blockers; findings fixed or answered on pull request 7 |

The baseline of `main` and the audit of the areas are still task 4. In the shell and Home finishing pass the Impeccable detector reported one advisory, "bounce easing" on `--ease-spring` in `src/styles/shell.css`; that curve does not overshoot, so it stays.
