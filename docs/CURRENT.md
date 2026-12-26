# Current state

As of 2026-12-26, 14:10 (Asia/Manila). Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**Earl's part comes first:** open the live address, do the first-time setup and look at its screens (task 10 in [PLAN.md](PLAN.md)). Before that, someone with access sets the secret `PROFILE_DRAFT` on the Worker from `setup-draft.json`, which is with the project's private files and not in this repository.

**In code,** the game-style Home and profile (`feat/player-look`) and the workout screens (task 11: next is the new Today) are taken. Body's Eat and Cook wait for Earl's food targets, budget and foods to avoid. If Earl gives you nothing, ask what to do and stop there.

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

### `feat/device-sync`: one set of data on every device

**State, 2026-12-26 16:00:** handed over before any code was written. Specification and build plan only: SPEC.md "Sync", then [step 1](sync/step-1-data.md) and [step 2](sync/step-2-connection.md). No app code, no Cloudflare change, no pull request; nothing syncs yet. `main` is merged in up to `0f10acd` (pull request 20). No code writer ran. Only the documents' own checks were run (`check-repo`, `privacy-scan`).

**In Earl's words:**

- 15:29: "Fix the biggest gap, I want them to all sync and share data right now". It answered a message that named the gap: "each device keeps its own data today. Your iPhone and iPad don't share anything yet."
- 13:49, asked about installing the project's packages in a separate folder on the PC and merging finished changes: "Yes to both, also merge to main when each functionalities are finished. Make sure to use sonnet 5.6 high reasoning writer instead of opus".
- 14:38, as the channel's notes have it: "Retain the sample data for now".
- 15:50: "Prepare for handoff to claude code, create a new session."
- From Earl's own system design (15:17, not yet confirmed as a whole): "syncs live iPhone <-> iPad even when PC is powered OFF"; "Works 100% offline"; "Service Worker NEVER caches /api/* or /mcp"; "Raw user text/transcript (`mark: 'own'`) is NEVER overwritten by AI"; and, never synced to the cloud, "Restricted company/client folders, `.env`, raw chat archives, `private: true` notes, `Network` person profiles (`private = 1` by default), body photos."

**Decisions, all made by the session and open to Earl's correction:**

| Decision | Why |
|---|---|
| The shared copy is a table in the existing `OwnerObject`, not D1, which Earl's design names | Same free limits, no new resource, one change at a time without extra code, and it can tell the other devices at once. The rules sit apart from Cloudflare, so moving to D1 later changes one adapter |
| Devices resend commands on top of what others saved; the server never merges | The adapter already does this between two tabs, and totals, ticks and the Kawing limit come out right |
| A number per device for each waiting command, remembered by the server | An answer lost on the way would otherwise double an entry |
| Nothing is raised or added in the browser's database (one more key in `meta`) | An older release must still open it, so a rollback loses nothing |
| Joining never deletes from the shared copy; reset and restore turn sync off on that device only | No device can wipe the others |
| People, and what Mind knows of them, stay on each device | Earl's design. One function, `isLocal`, changes it. Earl was told and has not objected |
| Sync is on by itself once signed in, with a switch in Core | "right now". The browser tests also need the switch, or they would share data |

**Not shared either, by the plan:** unsent words and a workout that is still open, because both are drafts kept on the device. A finished workout is shared.

**Not settled:** whether the free plan's 10 ms applies inside a Durable Object. Cloudflare's Durable Objects limits page says 30 s a request, its FAQ says the same limits as any Worker. So the plan keeps the server's work small and sends large first uploads in parts. The free limits of 100,000 rows written a day are shared with the sign-in, so sync stops itself before them.

**Next, in order:**

1. Merge `main` into this branch. For every command added there since `0f10acd` (pull request 20 added none), decide its clash rule in step 1, section D.
2. Build step 1 with its unit tests, review, commit, push. Then step 2 the same way. On the laptop the worktree is `D:\Documents\Projects\Memoria-sync` (`npm ci` done, `E2E_PORT` 8820, which also takes 8821 and 8822).
3. An independent review by a session that wrote none of it: lost or doubled entries, the session and `Origin` checks, rollback.
4. Changelog entry, documents as they should read after the merge, pull request, all CI jobs green on the latest commit, merge. The merge deploys to the live app.
5. Tell Earl the measured delay and the steps for the iPhone, iPad and PC. The planned steps: open Memoria on each, press Update, sign in, and look for "Up to date" in Core. Check them against the finished app first.

**Must pass before it goes live:** the whole set in SPEC.md "Verification"; the scenarios listed under TESTS in step 1, the random three-device test included; every numbered browser test in step 2, with a delay under 5 s between two devices; and a check that the release before this one still opens a synced device's data. Tests use a throwaway owner on a local server and made-up data. Trying it on the real devices needs Earl's own sign-in and stays with Earl.

**Skills:** none invoked or read.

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
