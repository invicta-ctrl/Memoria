# Current state

As of 2026-12-26, 14:10 (Asia/Manila). Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**Earl's part comes first:** open the live address, do the first-time setup and look at its screens (task 10 in [PLAN.md](PLAN.md)). Before that, someone with access sets the secret `PROFILE_DRAFT` on the Worker from `setup-draft.json`, which is with the project's private files and not in this repository.

**In code,** the studio look: its tokens (`feat/design-tokens`), then Home, the profile and the anatomy figure (`feat/player-look`), and the workout screens (task 11: next is the new Today) and Rhythm and Focus (task 13) are taken. Body's Eat and Cook wait for Earl's food targets, budget and foods to avoid. If Earl gives you nothing, ask what to do and stop there.

## On `main`

- **Holds:** the launcher (Phase 0, pull request 2), the first redesign (pull request 3), better note search with unsent words kept (pull request 4), and round two of the redesign: Home as a player hub (pull request 7), then the shared pieces, Pulse, Rhythm, Network, the Core sheet, Focus, Notes and Mind, built to [the contract](redesign/contract.md) (pull request 8), and Mind's Map tab with two views, the linked-notes graph (default) and the 3D brain, all with made-up data. Body is Today, Train, Eat and Progress (pull request 18): Train holds the workouts Earl writes by hand, each with its total time, in a workout builder, and a lift is done set by set with rest and a finish screen ([part 1 of the change](looks/run-lift/spec-change.md)); automatic planning is parked, its rules kept in `plan.ts`; Today is the timeline until its own step; and Eat and Progress still have their first-redesign look. Saved data is version 5, in the browser's database, and says whose words each text is (pull request 12); Core saves and restores a copy (15); Add opens ready to type, with Undo (16); and one search covers everything (17). Also the owner's sign-in and first-time setup (pull request 11; SPEC.md, "Sign-in and setup"). Cloudflare builds and deploys every push to `main` at a private address, behind Cloudflare Access until Earl has made the account and says yes to taking that lock off.
- **Checks:** on 2026-12-26 pull requests 12, 15, 16, 17, 11 and 18 each passed every CI job on their latest commit: typecheck, unit and script tests, budget, and the browser tests at three sizes, with `update` and `account` for the parts they cover.
- **Not verified:** nothing was tried on a real iPhone or in Safari: the floating tab bar, loop swipe, keyboard anchoring, microphone recording, 3D speed, installed-app behaviour, and sheets with a screen reader. The graph's touch gestures were driven in Chromium only, and its speed with 500 made-up nodes was measured without a real screen. The move of saved data into the database has run only on made-up data. Nobody has looked at the setup screens, no design audit was run on them, and the sign-in has never run on the live address.
- **Known gaps:**
  - A task finished from Home can be undone there until Home is left; the habit tick and Mind memory it made stay. Undoing the current mission leaves its linked Focus task finished.
  - `Board` has no hover look of its own (Home adds one to its area boards).
  - The 3D Body figure is a placeholder built in code; no model files.
  - Network cannot add or edit a person. A ring with more than about a dozen people would crowd, and names in the 3D view are small at 320 px. Its 1.1 MB chunk imports a WebGPU build of three that the app does not use.
  - Mind node titles can be cut mid-word (a 60-character limit in `src/core`), and its lens tabs scroll 6 px sideways at 320 px.
  - Sample data saved before the areas work still calls the sleep habit's eight hours a gate.
  - Mind forgets the chosen quality and shape on reload. Its graph forgets hidden pillars, zoom and place when you leave the view, and keeps the shape it settled to when the window turns. Small Treemap pillars are drawn larger than their share, as the screen says.
  - A recorded cylinder strength can be changed but not cleared. Body has no screen for editing a logged meal or the exercise list, and no custom meal entry. Unsaved run fields are lost on a tab switch. Reading run screenshots waits for a server. Moving a workout to all new weekdays starts its weeks in a row again. The default rest has no control on a screen; each workout has its own. A workout's time is an estimate from fixed assumptions. When the device's storage is full, a finished session counts as saved while it is held only in memory, with the storage warning on screen. The end of a rest vibrates where the browser can, which an iPhone cannot, and makes no sound.
  - Every captured note lands in Mind's `mind` pillar, whatever its tags (`note.captured` in `src/core/commands.ts`).
  - The Core sheet's reset deletes all data saved on this device after one confirmation, which offers a copy first.
  - A build from before saved data version 2 cannot read upgraded data: it copies that data aside and shows the sample. A build from before version 3 still sees the old copy, not newer changes. Close other tabs when updating.
- **Assumed, for Earl to confirm:** the list in [SPEC.md](../SPEC.md) under "Assumptions to confirm"; a run's aim pace is the last run's pace times the heat factor, never adjusted twice; Body's month picker shows the last three saved months plus this one.
- **Sign-in and updates:** the offline page leaves sign-in addresses to the server, and a "Sign in" link shows when the sign-in has ended. Not yet tried on an iPhone.
- **Storage:** saved data is version 5 in the browser's database. The move from the old storage, two tabs at once, a full or refused database and 10,000 notes are tested with made-up data, not on an iPhone.
- **Known limits:** Losing both the password and the recovery code means clearing the account on Cloudflare; what is saved on a device is not touched. The privacy scan does not read Git history. GitHub cannot block a merge with red checks on the current plan.

## Open branches

### `feat/rhythm-amounts`: Rhythm and Focus as rows that fill

Task 13. Handed over on 2026-12-26 at Earl's word, with no app code written yet.

- **Ready on this branch:** the accepted [change](looks/rhythm-focus/spec-change.md) with its rules and commands, the seven approved [drawings](looks/rhythm-focus/shots/) with their source, Earl's five reference pictures cut to the app, and [how to build it](looks/rhythm-focus/build.md): Earl's words, every measurement, and four steps with their tests. `feat/design-tokens` is merged in as it stood at `613a35a`, documents only.
- **Not built:** everything else. No writer ran, and no check but the document checks was run.
- **Exact next step:** step 1 in build.md, Rhythm's data. Then merge the finished studio tokens in, and do step 2, Rhythm's screens. Rhythm merges first, then Focus on its own branch from `main`.
- **Earl's yes:** the drawings are approved ("Build it exactly like that"), and each finished area merges once every CI job passes on its latest commit. The studio tokens still wait for Earl's look at their own pictures.
- **Thesis:** Focus shows the RCA Thesis row from untouched sample records only, counting finished tasks. Real records stay hidden and saved (step 3 in build.md).
- **On the laptop:** worktree `D:\Documents\Projects\Memoria-rhythm`, clean, `npm ci` done, `E2E_PORT` 8830.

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
| Sign-in and first-time setup (cloud), 2026-12-26 | None: the skills are not in cloud sessions | AGENTS.md's "Without it" column |
| Mind graph (laptop) and its refinement (cloud), 2026-12-26 | None | `ponytail`, by the laptop writers. No design audit was run |
| Workout builder (laptop), 2026-12-26 | `ponytail` and `impeccable` (context loader, craft floor and detector, no findings), by the Sonnet 5.6 writer. No separate design audit, because the look is being replaced | |
| Set-by-set session and finish screen (laptop), 2026-12-26 | `ponytail`, by the Sonnet 5.6 writer. No separate design audit, because the look is being replaced | |
| Fixes after Body's first browser tests (laptop), 2026-12-26 | `ponytail` and `systematic-debugging`, by the Sonnet 5.6 writer | |

The baseline of `main` is still task 4. In the shell and Home finishing pass the Impeccable detector reported one advisory, "bounce easing" on `--ease-spring` in `src/styles/shell.css`; that curve does not overshoot, so it stays.
