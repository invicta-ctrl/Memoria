# Current state

As of 2026-12-26, 10:15 (Asia/Manila). Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**Body's data foundation (pull request 5) is on `main`. The Body screens come next**, built by the Body session on `Board` and the shell contract; it is paused until the usage limit resets. Tasks 2 to 5 in [PLAN.md](PLAN.md) belong to sessions that are working or paused, so a new agent does not start them, and tasks 6 and 7 wait for Earl. If Earl hands one over, continue from its section below. If Earl gives you nothing, ask what to do and stop there.

## On `main`

- **Holds:** the launcher (Phase 0, pull request 2), the first redesign (pull request 3) and better note search with unsent words kept (pull request 4): Home, seven areas and the Core sheet, with made-up data. Also Body's data foundation (pull request 5): saved data version 2 with an upgrade from version 1, `backup()` and `restore()` on `DataAdapter`, and commands to edit and delete workouts and meals and to manage the exercise list, with no screen for them yet. Nothing is deployed.
- **Checks:** pull request 5 had 179 unit tests locally and a first load of 91.8 kB of 95 kB JavaScript, so 3.2 kB is left. CI passed 262 browser tests on it.
- **Not verified:** nothing was tried on a real iPhone or in Safari: the floating tab bar, loop swipe, keyboard anchoring, microphone recording, 3D speed, installed-app behaviour, and sheets with a screen reader. The upgrade from saved data version 1 has run only on made-up data.
- **Known gaps:**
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

### `feat/shell-redesign`

- **State:** the contract is written, `docs/redesign/contract.md`: look, tokens, the `Board` card, who owns which file, and Home's content. A first version of the shell and of Home as a player hub is pushed. Which checks passed on it is not recorded yet, and there is no pull request.
- **Next:** merge `main` and the `Board` commit `67c00d7`, use `Board` on Home, run the design pass and the whole check set, then ask for the audit.
- **On the laptop:** worktree `.claude/worktrees/shell-redesign` in the main checkout, `E2E_PORT=8790`.
- **For Earl, with the default until answered:** how real profile details get in (Home only shows them), a profile picture (initials), and a player level or total score (none, because the app has no such data).

### `feat/components-rebuild`

- **State:** paused on 2026-12-26 for the 5-hour usage limit. `src/components/Board.tsx` is built with unit tests, and no screen uses it yet. Browser, accessibility and Safari checks were not run on it.
- **Next:** the rest of the shared pieces, then Pulse, Rhythm, Network and the Core sheet, then Focus, Mind and Notes. The branch's own section has the list.
- **On the laptop:** worktree `Memoria-components`, `E2E_PORT=8791`.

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

No finished design audit exists yet. The next ones are task 4.
