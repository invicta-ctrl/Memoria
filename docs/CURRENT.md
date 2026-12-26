# Current state

As of 2026-12-26, 12:17 (Asia/Manila). Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**The Body screens come next** ([specification change](looks/body/spec-change.md), accepted), built by the Body session on `Board` and the shell contract; it is paused until the usage limit resets. Hosting on Cloudflare is being set up in another session, and task 7 in [PLAN.md](PLAN.md) waits for its live address. Tasks 4 and 5 belong to sessions that are working or paused, so a new agent does not start them. If Earl hands one over, continue from its section below. If Earl gives you nothing, ask what to do and stop there.

## On `main`

- **Holds:** the launcher (Phase 0, pull request 2), the first redesign (pull request 3), better note search with unsent words kept (pull request 4), and round two of the redesign: Home as a player hub (pull request 7), then the shared pieces, Pulse, Rhythm, Network, the Core sheet, Focus, Notes and Mind, built to [the contract](redesign/contract.md), all with made-up data. Body still has its first-redesign look. Also Body's data foundation (pull request 5): saved data version 2 with an upgrade from version 1, `backup()` and `restore()` on `DataAdapter`, and commands to edit and delete workouts and meals and to manage the exercise list, with no screen for them yet. It is not live: the Cloudflare setup is under way.
- **Checks:** the local run of the areas work on 2026-12-26 passed typecheck, check:tokens, 196 unit and 29 script tests, check-repo and privacy-scan, with a first load of 91.9 kB of 95 kB JavaScript (3.1 kB left) and 8.0 kB of 12 kB CSS. Its pull request gives the browser results.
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
  - The Core sheet's reset deletes all data saved on this device after one confirmation, which offers a copy first.
  - A build from before saved data version 2 cannot read upgraded data: it copies that data aside and shows the sample. A build from before version 3 still sees the old copy, not newer changes. Close other tabs when updating.
- **Assumed, for Earl to confirm:** the list in [SPEC.md](../SPEC.md) under "Assumptions to confirm"; a run's aim pace is the last run's pace times the heat factor, never adjusted twice; Body's month picker shows the last three saved months plus this one.
- **Sign-in and updates:** the offline page leaves sign-in addresses to the server, and a "Sign in" link shows when the sign-in has ended. Tested with made-up answers only, not yet behind the real sign-in or on an iPhone.
- **Storage:** saved data is version 3 in the browser's database. The move from the old storage, two tabs at once, a full or refused database and 10,000 notes are tested with made-up data, not on an iPhone.
- **Known limits:** `/api/*` and `/mcp` answer with the app page until a server exists. The privacy scan does not read Git history. GitHub cannot block a merge with red checks on the current plan.

## Open branches

The Body session adds its own section on its next branch.

### Lessons from other second brain apps

Handover, 2026-12-26, 13:20 (Asia/Manila). The work stopped here on purpose, with everything pushed.

- **Live:** sign-in and updates (pull request 9).
- **Not merged, stacked in this order**, each branch holding the ones before it:
  1. `feat/device-storage` (12): the browser's database, and whose words each text is. Saved data version 3.
  2. `feat/copies` (15): save and restore a copy.
  3. `feat/fast-capture` (16): Add opens ready to type, with Undo.
  4. `feat/search` (17): one search for everything.
- **Checked locally on `feat/search`:** typecheck, 244 unit tests, check:tokens, check-repo, privacy-scan and the build, with a first load of 91.6 kB of 95. Browser tests cannot run on the cloud computer, so read them on each pull request.
- **Browser tests so far:** pull request 12 failed only where a test counted notes, because the sample gained one. That is fixed and pushed; its rerun had not finished here. 15, 16 and 17 had not finished either.
- **Not tried:** a real iPhone (the keyboard on Add, the share sheet, the move of saved data) and real data.
- **Next step:** read the checks on pull request 12. When they are green, take in `main`, wait for green again, and merge with a merge commit. It moves saved data, so do not merge it on anything less. Then 15, 16 and 17 in order, each after taking in `main`.
- **Expect conflicts** with pull requests 10, 11 and 14 in `CHANGELOG.md`, `SPEC.md`, `docs/`, `src/main.tsx` and `src/core/sw-routes.ts`. In `main.tsx` keep both `DeviceAdapter` and the signed-out check. In `sw-routes.ts` the two versions of `isLiveOnly` do the same, so keep one.
- **Not started:** topics that connect notes to Mind (topic pages, other names for a topic, mentions not linked yet), after pull request 10; and one old note a day on Home with "Add a thought", "Not today" and "Don't show again", agreed with whoever owns Home.
- **Rules:** AI tools never get `note.undoCapture`. Words on screen stay few and plain. Open-source apps are for ideas, not code.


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

The baseline of `main` is still task 4. In the shell and Home finishing pass the Impeccable detector reported one advisory, "bounce easing" on `--ease-spring` in `src/styles/shell.css`; that curve does not overshoot, so it stays.
