# Current state

As of 2026-12-26, 09:55 (Asia/Manila). Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**Pull request 4 (`feat/quieter-brain`) is finished and waits for Earl's yes to merge.** It goes first because it edits files that the redesign needs. Tasks 2 to 5 in [PLAN.md](PLAN.md) have a session at work, so a new agent does not start them, and tasks 6 and 7 wait for Earl. If Earl hands one over, continue from its section below. If Earl gives you nothing, ask about pull request 4 and stop there.

## On `main`

- **Holds:** the launcher (Phase 0, pull request 2) and the first redesign (pull request 3): Home, seven areas and the Core sheet, with made-up data. Nothing is deployed.
- **Checks:** green in CI on 2026-12-26 at 05:24 for the merge of pull request 3, with 141 unit and 247 browser tests. First load 90.1 kB of 95 kB JavaScript and 6.8 kB of 12 kB CSS, so 4.9 kB is left.
- **Not verified:** nothing was tried on a real iPhone or in Safari: the floating tab bar, loop swipe, keyboard anchoring, microphone recording, 3D speed, installed-app behaviour, and sheets with a screen reader.
- **Known gaps:**
  - The 3D Body figure is a placeholder built in code; no model files.
  - Network cannot add or edit a person. At 390 px some names in the 3D view overlap, and a ring with more than about a dozen people would crowd. The 3D view keeps drawing while open, and its 1.1 MB chunk imports a WebGPU build of three that the app does not use.
  - Mind forgets the chosen quality and shape on reload. Small Treemap pillars are drawn larger than their share, as the screen says.
  - A recorded cylinder strength can be changed but not cleared. Body has no editing or deleting of a logged workout, and no custom meal entry. Unsaved run fields are lost on a tab switch. Unsent note text, added thoughts and unsaved lift sets are kept while the app is open; a reload drops them.
  - The Core sheet's reset deletes all data saved on this device after one confirmation.
- **Assumed, for Earl to confirm:** the list in [SPEC.md](../SPEC.md) under "Assumptions to confirm"; a run's aim pace is the last run's pace times the heat factor, never adjusted twice; Body's month picker shows the last three saved months plus this one.
- **Known limits:** `/api/*` and `/mcp` answer with the app page until a server exists. The privacy scan does not read Git history. GitHub cannot block a merge with red checks on the current plan.

## Open branches

### `feat/quieter-brain`

- **State:** built, pull request 4 open, CI green at 09:39. Locally 155 unit and 262 browser tests passed. Not tried on an iPhone.
- **Touches:** `src/core`, `src/shell/AddSheet.tsx`, and the Focus, Mind and Notes areas. Others leave those files alone until it is merged.
- **Next:** merge after Earl's yes, once conflicts are checked again.
- **Clean-up trap:** in its worktree `Memoria-brain`, `node_modules` is a junction to the main checkout's folder. Remove the junction by itself first (`cmd /c rmdir node_modules`, without `/s`), or the main checkout loses its packages.

### `feat/shell-redesign`

- **State:** only the contract is written, `docs/redesign/contract.md`: look, tokens, the `Board` card, who owns which file, and Home's content. No app code yet.
- **Next:** before pictures, then the shell and Home, leaving `AddSheet.tsx` and `src/core` until pull request 4 is merged. Home's boards wait for the `Board` commit from `feat/components-rebuild`, which this branch then merges. If that session has stopped too, ask Earl for both tasks.
- **On the laptop:** worktree `.claude/worktrees/shell-redesign` in the main checkout, `E2E_PORT=8790`.
- **For Earl, with the default until answered:** how real profile details get in (Home only shows them), a profile picture (initials), and a player level or total score (none, because the app has no such data).

### `feat/components-rebuild`

- **State:** started, with no commit and not on GitHub yet.
- **Next:** `src/components/Board.tsx` as its own commit, pushed, then the shared components and the areas in waves.
- **On the laptop:** worktree `Memoria-components`, `E2E_PORT=8791`.

### `claude/project-thread-24vs2y` (Body)

- **State:** the proposal and drawings are in `docs/looks/body/`. The data foundation is built: saved data version 2 with an upgrade from version 1, `backup()` and `restore()` on `DataAdapter`, and commands to edit and delete workouts and meals. Pull request 5 is open for it; see its checks there. No screen has changed.
- **Next:** merge pull request 5 after Earl's yes and after pull request 4, which also edits `src/core`. Then the Body screens, on `Board` and the contract from the two branches above.
- **Careful:** a build from before version 2 cannot read upgraded data. It copies that data aside and shows the sample.
- **Related:** `feat/body-train-eat` (worktree `Memoria-body`) holds only the icons for the drawings.

## Skills used

From the session records on the laptop. The cloud sessions behind Body and `feat/quieter-brain` were not checked.

| Work | Invoked | Only read as guidance |
|---|---|---|
| Phase 0 | None | Writers: `ponytail`, `impeccable`, `accessibility`. Reviewers: `review`, `performance`, `ponytail-review` |
| Home and Pulse drawings | None | `impeccable`, `hallmark`, `ponytail`, `make-interfaces-feel-better`, `motion-foundations`, `liquid-glass-design`, `frontend-a11y`, `react-performance`, `gstack-design-taste` |
| First redesign | None | `ponytail` |
| Audit of `main`, since 2026-12-26 09:36 | `impeccable` 4.9.2 and `hallmark` 2.0.0, by a separate auditor | No findings reported yet |
| Component rebuild | `impeccable` and `hallmark`, only to confirm that they load | |

No finished design audit exists yet. The next ones are task 4.
