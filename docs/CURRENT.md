# Current state

As of 2026-12-26, 13:05 (Asia/Manila). Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**The Body screens come next** ([specification change](looks/body/spec-change.md), accepted), on `Board` and the shell contract. Earl handed Mind and Body to a cloud session on 2026-12-26. Body's screens save new kinds of data, so they wait for `feat/device-storage` on `main`. Tasks 4 and 5 are taken, so a new agent does not start them. If Earl gives you nothing, ask what to do and stop there.

## On `main`

- **Holds:** the launcher (Phase 0, pull request 2), the first redesign (pull request 3), better note search with unsent words kept (pull request 4), and round two of the redesign: Home as a player hub (pull request 7), then the shared pieces, Pulse, Rhythm, Network, the Core sheet, Focus, Notes and Mind, built to [the contract](redesign/contract.md) (pull request 8), and Mind's Map tab with two views, the linked-notes graph (default) and the 3D brain, all with made-up data. Body still has its first-redesign look. Also Body's data foundation (pull request 5): saved data version 2 with an upgrade from version 1, `backup()` and `restore()` on `DataAdapter`, and commands to edit and delete workouts and meals and to manage the exercise list, with no screen for them yet. Also the owner's sign-in and first-time setup (SPEC.md, "Sign-in and setup"). Cloudflare builds and deploys every push to `main` at a private address, behind Cloudflare Access until Earl has made the account and says yes to taking that lock off.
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
  - A recorded cylinder strength can be changed but not cleared. Body has no screen yet for editing or deleting a logged workout or meal (the commands exist), and no custom meal entry. Unsaved run fields are lost on a tab switch. Unsaved lift sets are kept while the app is open; a reload drops them.
  - Every captured note lands in Mind's `mind` pillar, whatever its tags (`note.captured` in `src/core/commands.ts`).
  - The Core sheet's reset deletes all data saved on this device after one confirmation, which offers a copy first.
  - A build from before saved data version 2 cannot read upgraded data: it copies that data aside and shows the sample. A build from before version 3 still sees the old copy, not newer changes. Close other tabs when updating.
- **Assumed, for Earl to confirm:** the list in [SPEC.md](../SPEC.md) under "Assumptions to confirm"; a run's aim pace is the last run's pace times the heat factor, never adjusted twice; Body's month picker shows the last three saved months plus this one.
- **Sign-in and updates:** the offline page leaves sign-in addresses to the server, and a "Sign in" link shows when the sign-in has ended. Not yet tried on an iPhone.
- **Storage:** saved data is version 3 in the browser's database. The move from the old storage, two tabs at once, a full or refused database and 10,000 notes are tested with made-up data, not on an iPhone.
- **Known limits:** Losing both the password and the recovery code means clearing the account on Cloudflare; what is saved on a device is not touched. The privacy scan does not read Git history. GitHub cannot block a merge with red checks on the current plan.

## Open branches

### `feat/player-look`: game-style profile and dashboard (task 9)

Taken over on 2026-12-26 at 14:00 (Asia/Manila) by a cloud session that leads and reviews, with Sonnet 5.6 writing the code on the laptop. The branch now holds pull requests 12, 15, 16, 17 and 11, which it follows. The direction and the three pictures are already on `main` (pull request 13, [direction.md](looks/player/direction.md)).

- **Written:** the dashboard (`src/shell/Home.tsx`, `home.css`), the profile at `#/me` (`src/me/`: card, life bar, numbers, look picker, edit sheet with photo), the 3D stage and the seven floating pieces (`src/stage/`), `me.save` and the life bar rule (`src/core/me.ts`). Home and the profile are always dark (`data-stage`, `applyScreenTheme`). Thesis tasks are kept off both (`offDashboard`).
- **Where the details live:** `settings.me` on the device only: nickname, line, photo, birthday, expected age, look. It fits the storage branch as it is. It is not in the sign-in branch's server profile, so it does not follow Earl to another device yet; agree on that with `feat/own-login`.
- **Models:** three characters from Quaternius' Ultimate Modular Men, CC0, in `src/stage/LICENSE.md`. The pieces are made in code.
- **Checked:** typecheck, check:tokens, 198 unit tests, the build, check-repo and privacy-scan pass, with a first load of 93.0 kB of 95 kB JavaScript and 8.5 kB of 12 kB CSS. Browser tests NOT RUN, and no one has seen it drawn: this cloud session has no browser.
- **Known problems:** every picture in `src/stage/art/` is an empty placeholder. The browser tests still describe the old Home (Needs attention, Quick actions, "no 3D on the launcher", the theme read on Home) and must be updated, and `me.ts` has no unit tests. SPEC.md, the redesign contract and the changelog still describe the old Home. The Home quick actions were dropped, since the add button has them, but Reset is only in Rhythm now. `feat/own-login` also changes `router.ts`, `App.tsx` and `main.tsx`; `feat/device-storage` changes `Home.tsx` and the shape of a note.
- **Next step:** make a throwaway branch like `chore/shots` that draws each piece from `createPiece()` and the avatar on a clear background, save them as `src/stage/art/<area>.webp` (224 px) and `avatar.webp`, then take pictures of Home and `#/me` on a phone and a PC and fix what looks wrong. Then tests and documents, take in `main`, open the pull request, and show Earl the pictures. **Do not merge before Earl says yes to them.**

### Lessons from other second brain apps

Taken over on 2026-12-26 at 13:50 (Asia/Manila) by a cloud session, at Earl's word.

- **Not merged, stacked in this order**, each branch holding the ones before it:
  1. `feat/device-storage` (12): the browser's database, and whose words each text is. Saved data version 3.
  2. `feat/copies` (15): save and restore a copy.
  3. `feat/fast-capture` (16): Add opens ready to type, with Undo.
  4. `feat/search` (17): one search for everything.
- **State:** all four hold `main` as of 13:30, with Mind's graph and the thesis change. Their checks run on each pull request.
- **Not tried:** a real iPhone (the keyboard on Add, the share sheet, the move of saved data) and real data.
- **Next step:** with Earl's yes, merge 12 with a merge commit once its `checks` is green on the latest commit. It moves saved data, so do not merge it on anything less. Then 15, 16 and 17 in order, each after taking in `main`.
- **Not started:** topics that connect notes to Mind (topic pages, other names for a topic, mentions not linked yet); and one old note a day on Home with "Add a thought", "Not today" and "Don't show again", agreed with whoever owns Home.
- **Rules:** AI tools never get `note.undoCapture`. Words on screen stay few and plain. Open-source apps are for ideas, not code.

### `feat/own-login` (pull request 11)

Taken over on 2026-12-26 at 13:50 (Asia/Manila) by a cloud session, at Earl's word.

- **Built:** Memoria's own sign-in (`worker/`, `signin.html`, `src/setup/signin.tsx`), the first-time setup (`src/setup/Setup.tsx`) and the profile's shape (`src/core/profile.ts`), as SPEC.md "Sign-in and setup" says. The profile and dashboard work reads nickname, `picture` and `birthDate` from the `is_self` person.
- **Checks:** commit `d827c91` passed all of CI: every screen size, `account`, `update`, `app`. The commit after it only takes in documents from `main` and adds this section.
- **Not verified:** nobody has looked at the setup screens, only the tests have. No design audit, no Safari, no iPhone, and never run on the live address.
- **Live today:** `main` without this branch, behind Cloudflare Access. That lock stays on until Earl has made the account, the sign-in is tested and Earl says yes. Without an account and without the lock, anyone could become the owner.
- **On Cloudflare:** the Worker `memoria`, its Access application, and the link that builds and deploys `main`. The first deploy of this branch adds one free Durable Object by itself. Nothing paid. The secret `PROFILE_DRAFT` is not set yet.
- **Known problems:** a lost password and a lost recovery code together mean clearing the account on Cloudflare. The throwaway branch `chore/shots-login` could not be deleted from the cloud session; never merge it. Branches that change `src/App.tsx`, `src/main.tsx` or the browser test setup will conflict: tests now run signed in (`tests/e2e/owner.setup.ts`).
- **Next step, in order:**
  1. After pull requests 12, 15, 16 and 17, which this branch now holds, and with Earl's yes, merge it once `checks` is green, then read the Cloudflare build's log.
  2. Set `PROFILE_DRAFT` on the Worker from `setup-draft.json`, which is with the project's private files and not in this repository.
  3. Check that the live address still asks for Cloudflare's sign-in, preview addresses included.
  4. Ask Earl to open the address and do the setup, and to look at the screens.
  5. Delete `PROFILE_DRAFT` once the setup is done, then ask Earl about taking the Cloudflare lock off.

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

The baseline of `main` is still task 4. In the shell and Home finishing pass the Impeccable detector reported one advisory, "bounce easing" on `--ease-spring` in `src/styles/shell.css`; that curve does not overshoot, so it stays.
