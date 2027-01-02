# Current state

**Newest: the first section of [HANDOFF.md](HANDOFF.md), 2027-01-02**, which wins over this file: what is live, Earl's rules and what is for later. Below, as of 2026-12-28 (Asia/Manila) for what is on `main`; the rest is from 2026-12-26. Branches move faster than this file, so check first: `git fetch --prune && git branch -r`, then the open pull requests. A branch's own copy of its section is newer than the one here: `git show origin/<branch>:docs/CURRENT.md`.

## Next step

**Since 2027-01-02:** the launcher of apps and the workout library are built; Notes as a diary is being built on them: tasks 18 to 20 in [PLAN.md](PLAN.md).

**Since 2026-12-31:** light cards and Astral Brain's import window are done. What is left waits for Earl's word: [HANDOFF.md](HANDOFF.md), first section, "Later". What follows is older.

**Building the regions in Earl's new look:** read [HANDOFF.md](HANDOFF.md) first. It has the order of work, the files of each region and the picture each one must match.

**Earl's part:** he made his account on 2026-12-31. Still open is his look at the screens (task 10 in [PLAN.md](PLAN.md)). For a prepared profile, someone with access sets the secret `PROFILE_DRAFT` on the Worker from `setup-draft.json`, which is with the project's private files and not in this repository.

**The look is now glass** over a photograph, on every screen ([direction](looks/glass/direction.md)): a new screen starts from it.

**In code,** the studio look before it: its tokens (`feat/design-tokens`), then Home, the profile and the anatomy figure (`feat/player-look`), and the workout screens (task 11: next they take the new look) and Rhythm and Focus (task 13) are built. If Earl gives you nothing, ask what to do and stop there.

## On `main`

- **Notes as a diary** (`feat/notes-diary`, 2027-01-02; SPEC.md, "The diary"): the closed book at `#/notes`, the pages at `#/notes/diary`, and the list that was at `#/notes` at `#/notes/all`. Saved data is unchanged. Made and measured in Chromium with software drawing: with 4,000 made-up notes and the processor slowed four times, a frame of the turn takes about 1 ms of script and nothing blocks for 50 ms. Not tried on a real iPhone or in Safari. Skills: `ui-ux-pro-max`, `installed-web-app` and `writing-plans` read through Astral Router; no separate design audit was run.
- **Launcher of apps** (`feat/app-launcher`, 2027-01-02; SPEC.md, "Regions"): `src/shell/Launcher.tsx` and `AppBar` in `src/shell/Nav.tsx`, drawn from `screens` in `src/core/regions.manifest.ts`. It replaces the dashboard, the shared tab bar, the sidebar and More; what this file says of Home further down is history. Saved data is unchanged. Tested with made-up data in Chromium, not on a real iPhone.
- **Mind like Astral Brain** (`feat/mind-like-brain`, 2027-01-02; SPEC.md, "Mind's map"): `src/regions/mind/astral/`, with the PC's names and links kept by `src/core/pc-whole.ts`. The earlier Brain, Map, Treemap and Days views, `brain.ts`, `measure-picking.mjs` and the `brain-*` specs are gone; what this file says of them further down is history. Needs an Astral Brain that answers `map`. Tested with made-up data, not on a real iPhone.
- **One Mind** (`feat/one-mind`, 2027-01-01; Earl: "Its all in one database, my phone just happened to see the indexed and lightweight files"). `src/core/one-mind.ts` joins what is saved, the light cards and the map of topics, and every screen draws, lists and searches that; nothing of it is saved. Pages: `#/mind/topic/<id>`, `/notes`, `/note/<id>`, `/active/<area>/<project>` in `src/regions/mind/`, and the one list of notes in `src/regions/notes/all.tsx`. The server's side is `worker/pc.ts` ([sync/hub.md](sync/hub.md), sections 6 to 8). Live with Earl's topics since 2027-01-01. Tested with made-up data, not on a real iPhone.

- **Holds:** the launcher (Phase 0, pull request 2), the first redesign (pull request 3), better note search with unsent words kept (pull request 4), and round two of the redesign: Home as a player hub (pull request 7), then the shared pieces, Pulse, Rhythm, Network, the Core sheet, Focus, Notes and Mind, built to [the contract](redesign/contract.md) (pull request 8), and Mind's Map tab with two views, the linked-notes graph (default) and the 3D brain, all with made-up data. Body is Today, Train, Eat and Progress (pull request 18): Train holds the workouts Earl writes by hand, each with its total time, in a workout builder, and a lift is done set by set with rest and a finish screen ([part 1 of the change](looks/run-lift/spec-change.md)); automatic planning is parked, its rules kept in `plan.ts`; Today is the timeline until its own step; Eat, Cook, Kitchen and What I've learned are built (below); and Progress still has its first-redesign look. Saved data is version 10, in the browser's database, and says whose words each text is (pull request 12); a voice note is saved as recording stops and Workers AI writes its words, with the sound kept on the device (`feat/voice-to-words`; SPEC.md, "AI"), and search by meaning is not built; notes organise themselves by rules into topics with their own pages, suggested links the person accepts or refuses, a small map on each note and ways to browse (`feat/linked-notes`; SPEC.md, "Topics and suggested links"); Core saves and restores a copy (15); Add opens ready to type, with Undo (16); and one search covers everything (17). Also the owner's sign-in and first-time setup (pull request 11; SPEC.md, "Sign-in and setup"). Cloudflare builds and deploys every push to `main` at a private address. Memoria's own sign-in guards it once Earl has made the account; until then, whoever opens the address first could make it.
- **Any run or lift** (`feat/any-workout`, 2027-01-02; SPEC.md, "A lift" and "A run"; [look](looks/workouts/direction.md)): in `src/regions/body/`, the library (`library/`, `library.ts`, `find.ts`, `ExerciseList`, `Exercise`), the lift as a table (`Lift`, `session.ts`), the run (`RunScreen`, `track.ts`), ready-made workouts (`Plans`, `plans.ts`), and Today, Train and a workout's page rebuilt. Saved data keeps its version: an exercise of the library is saved as any other. Checked with software drawing and a made-up location; not on a real iPhone, nor on a real run. Limits: no distance while an iPhone is locked; no sound when a rest ends; no map of a run.
- **The glass look** (`feat/glass-look`, 2026-12-28; [direction](looks/glass/direction.md)) on every screen, from the tokens. Body has the drawn screens: its counts are in `progress.ts`, its charts in `charts.tsx`, Strength and Running in `Form.tsx`, and the moving body in `src/figure/Bodies.tsx`, on the same `live.glb` as `feat/live-figure`. What screens do and what is saved did not change. The photographer's name is not known ([note](../public/icons/look/README.md)). Made and checked in Chromium with software drawing, so its smoothness on a real iPhone, and Safari's own blur, are not tried.
- **Focus** (`feat/focus-rows`) is rows that fill, as [drawn](looks/rhythm-focus/shots/): Today with the week, Projects, Calendar, a sheet for each task and statistics, with amounts on tasks. It needed no new saved data version. Its own pictures were taken in Chromium only, and no separate design audit was run. Known differences from the drawings: the bottom bar has no labels, the font is the system's, month days are not joined, the thesis has no row among the tasks, and Today lists every open task.
- **Learning without AI** (`feat/lessons-and-learning`, 2026-12-28): notes suggest others about the same thing, Topics suggests subjects, and notes opened together are listed on each other (SPEC.md, "Topics and suggested links"). Also a file of data that could not be read, a switch for solid surfaces, and an offline message. Body's screens were left to their own task: `.body-frost` has no solid look of its own beyond the rule in `theme.css`. Not tried with Earl's real notes or on an iPhone.
- **Eat, Cook, Kitchen and What I've learned** (`feat/body-eat`, 2026-12-28; SPEC.md, "Food"): in `src/regions/body/`, `Eat`, `MealSheet`, `Cook`, `Kitchen`, `LearnedScreen`, `Targets`, with their rules in `cooking.ts` and `learn.ts` and their lists in `foods.ts` and `recipes.ts`. Version 9 of saved data adds only the kitchen; data written by the version 8 release was opened with it and compared entry by entry. `feat/living-notes` also calls its own version 9 and must take 11; `Targets.tsx`, `BodyHero.tsx`, `hasTargets` and `kcalTargets` are the same as on `feat/fresh-start`. Not built: barcodes, meal photos and receipts (they need a camera or a server), price estimates by town, more recipes, how fast things run out, a meal logged for another day. No one has looked at the desktop and tablet layouts or the open forms and sheets: the browser tests press them and check their fit, size and contrast in both themes, but the pictures those tests took could not be opened where the audit ran.
- **Empty start, onboarding, email codes and sync fixes** (`feat/first-run`, 2026-12-28; SPEC.md, "Sign-in and setup", "Sync" and "Sample data"): joined from `feat/fresh-start`, `feat/onboarding` and `feat/email-codes`. Not tried: a real iPhone or iPad, Safari, a screen reader, a real email. A phone's "Get Started" waits for a PC that has turned sync on, so with "Not now" on the PC it goes on waiting; signing in does not. The Windows app cannot reach the server yet (`feat/desktop-ready`).
- **The PC's live status** (`feat/live-telemetry`, 2026-12-28; SPEC.md, "The PC's live status"): built, and the PC reports since 2026-12-30. The sender is `astral-watchdog.mjs` in `invicta-ctrl/Astral-MCPs`, not part of this repository. The timer's emails are proved by unit tests only.
- **The figure's poses** (`feat/figure-poses`, 2026-12-29; [poses.md](looks/figure/poses.md)): 14 pictures at 600 pixels a metre, which differ by at most 0.1 percent, with the scripts that draw them in `scripts/figure/`. Joint angles are set by hand after published figures, not measured from a person. The muscles are Z-Anatomy's, the shoulder's outline our own ([licence](../src/figure/still/LICENSE.md)). Weak: bodies are small on a phone's cards, because one scale must also fit the overhead bar and the plank.
- **Checks:** on 2026-12-26 pull requests 12, 15, 16, 17, 11 and 18 each passed every CI job on their latest commit: typecheck, unit and script tests, budget, and the browser tests at three sizes, with `update` and `account` for the parts they cover.
- **Not verified:** nothing was tried on a real iPhone or in Safari: the floating tab bar, loop swipe, keyboard anchoring, microphone recording, 3D speed, installed-app behaviour, and sheets with a screen reader. The graph's touch gestures were driven in Chromium only, and its speed with 500 made-up nodes was measured without a real screen. The move of saved data into the database has run only on made-up data. Nobody has looked at the setup screens, no design audit was run on them, and the sign-in has never run on the live address. Voice to words has never reached the real model: no test calls Cloudflare and the request’s shape rests on its published schema. Its CPU time on the free plan, and recording as audio/mp4 on an iPhone, are untried.
- **Known gaps:**
  - A task finished from Home can be undone there until Home is left; the habit tick and Mind memory it made stay. Undoing the current mission leaves its linked Focus task finished.
  - `Board` has no hover look of its own (Home adds one to its area boards).
  - Two tabs editing the same workout: the later save wins.
  - The moving body has two motions, turning and running. The shape sliders on Progress still move the older 3D body.
  - A ring with more than about a dozen people would crowd, and names in the 3D view are small at 320 px. Its 1.1 MB chunk imports a WebGPU build of three that the app does not use.
  - Mind node titles can be cut mid-word (a 60-character limit in `src/core`).
  - Mind forgets the chosen quality and shape on reload. Its graph forgets hidden pillars and zoom when you leave the view, keeps its nodes' places only while the app is open, and keeps the shape it settled to when the window turns. Small Treemap pillars are drawn larger than their share, as the screen says.
  - A recorded cylinder strength can be changed but not cleared. Body has no screen for editing the exercise list. Unsaved run fields are lost on a tab switch. Reading run screenshots waits for a server. Moving a workout to all new weekdays starts its weeks in a row again. The default rest has no control on a screen; each workout has its own. A workout's time is an estimate from fixed assumptions. When the device's storage is full, a finished session counts as saved while it is held only in memory, with the storage warning on screen. The end of a rest vibrates where the browser can, which an iPhone cannot, and makes no sound.
  - A merge of topics cannot be undone.
  - Suggestions read single names as written: a first name or a topic that is also an ordinary word outside the short list in `src/core/names.ts` can be suggested where it is not meant. Mind's dashed lines show name suggestions only, not notes that share marks.
  - Topics, projects and tags have no node colour of their own when their notes disagree; they show as Not sorted.
  - A recording still running when the app is reloaded or closed is lost. Two open tabs that both record keep only the later unsaved one. A kept recording is deleted only by Discard or Undo, and no screen deletes the recording of an older note.
  - Typing several foods at once knows only the food list, not the person's own foods or the dishes. A cup or a spoon of a food whose measure is something else counts as one of that measure, and the grams shown say so. A dish logs one serving, whatever number was typed.
  - Changing the calorie targets also changes the target of days gone by.
  - The random three-device sync test in `tests/unit/sync.test.ts` once failed for a few seeds when a command was added to its mix: a removed sample task came back. That was the test's model and not the sync rules (joining never removes anything), and the model allows for it since 37b8be2; 400 of 400 runs passed on 2026-12-29.
  - A build from before saved data version 2 cannot read upgraded data: it copies that data aside and starts over. A build from before version 3 still sees the old copy, not newer changes. Close other tabs when updating.
- **Assumed, for Earl to confirm:** the list in [SPEC.md](../SPEC.md) under "Assumptions to confirm"; a run's aim pace is the last run's pace times the heat factor, never adjusted twice; Body's month picker shows the last three saved months plus this one.
- **Sign-in and updates:** the offline page leaves sign-in addresses to the server, and a "Sign in" link shows when the sign-in has ended. Not yet tried on an iPhone.
- **Storage:** saved data is version 10 in the browser's database. The move from the old storage, two tabs at once, a full or refused database and 10,000 notes are tested with made-up data, not on an iPhone.
- **Known limits:** Losing both the password and the recovery code means clearing the account on Cloudflare; what is saved on a device is not touched. The privacy scan does not read Git history. GitHub cannot block a merge with red checks on the current plan.

## Open branches

`feat/cards` (pull request 64, 2026-12-31) is the one to finish; see the first section of [HANDOFF.md](HANDOFF.md).

### `feat/design-tokens`: the studio look, tokens, shared pieces and shell

- **Built:** the values in [direction.md](looks/studio/direction.md), the shared components, the shell, and each area's styles on the new tokens. Home's composition and Body's screens keep their structure. The set-by-set session from `main` was merged in afterwards and has not been looked at in the new colors.
- **Checks:** typecheck, unit tests, tokens, build, budget and privacy passed on the laptop before that merge. The pull request's `checks` job says how the merged branch does.
- **Next:** Earl's look at pictures, and merge. The three small touches are in: no brown edge on the current orange pill, Mind's search in line with its neighbours, an even edge on text fields.
- **Left for the next change:** Home's composition, the figure, XP and the percent signs on the shape sliders, middle-dot strings, long help texts, the height and weight that Progress fills in by itself, the Treemap's colored top edge, and the PNG app icons, which still show the old mark.

### `feat/player-look`: the body figure, then Home and the profile (task 9)

Built on `feat/design-tokens`, in `D:\Documents\Projects\Memoria-look`. This is the branch to start the region work from; the plan is in `docs/HANDOFF.md` on `docs/handoff`.

- **Built:** the figure in `src/figure/` (stills for both themes, front and back, one layer per muscle group, two running figures, a 3D body) with the scripts that draw it in `scripts/figure/`; `Figure.tsx` with labels and crops; Body's Progress on it, with no XP, no made-up height or weight, and Less and More on the sliders; the game-style stage and its look choices are gone.
- **Checks:** before the tokens were merged in, the browser tests for Body, the profile, the shell and offline use ran on the laptop at the three sizes: 141 passed, and "the add button captures a note from any screen" failed at each size, as it does there without these changes. After the merge: typecheck, 369 unit tests, tokens, build, budget and privacy pass; the browser tests have not run again, because no pull request is open.
- **Not built:** the new layout of Home and of the profile. Both work, plainly, with the new figure.
- **Skills:** `impeccable` and `ponytail` were asked for in the writer's brief; its report was not in when this was written, so nothing is claimed. The figure was made with Blender 5.3 as a Python package, by the lead.
- **Next step:** Home and the profile, wave 1 in the handoff. Their pictures need Earl's yes before the merge.

Each branch adds its own section, on that branch. The one here is work that no branch has taken yet.

### `feat/requirements`: Earl's requirements list, joined

Local commits only, never pushed, in `worktrees/app` (2026-12-30). No pull request, so CI has not run. It holds `feat/brain-reliability` (41a5031) and `feat/desktop-app` (a8d33d4, which holds `feat/desktop-ready` and pull request 45). All later work goes on here. **Take over from this section; keep it true at every commit.**

**Built** (newest last)

| What | Commits |
|---|---|
| 3D brain: dots picked on the graphics chip, a lost context recovered or replaced by the 2D map, no frames out of sight or in the tray, search flies to a dot (SPEC.md, "3D"; `node scripts/measure-picking.mjs`) | joined at 966d8fd, 917a6ed; 69035b8 |
| Windows app: monitor mode, quick capture key, heartbeat, Windows boxes before an update or a change to Cortex, verified signature, main-only release (docs/DESKTOP.md). **Main-only holds only with the GitHub environment and tag ruleset set as docs/DESKTOP.md says:** without them, a `desktop-v*` tag on an older commit, whose own copy of the workflow has no main check, could reach the signing key. The signing step runs the Tauri CLI with the key in its environment, so it rests on `package-lock.json` | joined; ecc27bc, 8bd6c81, cdd23bf |
| Taglish words, bounded learned links, Not related, and the audit's fixes | 6123c77 to 187eaa1; 1ea84d1 to 8ab65b6 |
| Sync: a record refused or unreadable five times is set aside, shown with Try again and Save as a file, never dropped | d1d4403 |
| Links build the same day again; a general Taglish prefix rule; ordinary words no longer read as times or Tagalog | 05893a3 |
| Unlink with Undo; a decision set aside by sync is named in Replaced copies and can be applied again | 6f7c5c1 |
| The leak check: file and line only, paths, records, copies, secrets in new files, a branch's commits, one exact host pinned by its digest | 95a9c9a, d02a750, 8969bbb, a920e59 |
| A change waiting to sync keeps the day it was made on (an optional `day` in the outbox) | 99844ae; its fallback pinned in edc37bd |
| Locked copies: the module (4076391, 9470c34) and the screen; a restore that fails leaves sync as it was | 523bd52, 25469ca |
| Windows app: a Cortex that does not answer is stopped after 15 s with all it started, lines are capped at 8 MB, waiting holds no worker; the box marks the page's note; a question that could not be asked is not a Cancel | 4ce3075, 60e7b5f, 02aab20 |
| Worker: a JSON body with no stated length is read no further than its limit | 8114766 |
| Second audit: only the reply with the request's id is its answer, notifications are passed over, a lost decision says it may have gone through, a panic or a request over 64 KB does not break Cortex | 831746f |
| Second audit: the leak scan reads quoted paths and long lines; a locked file may ask for 1,200,000 rounds at most; "Apply this again" keeps what stood if it fails, an odd kept copy is listed; after an undo the screen says sync stays off | 699d5fc, 3bd1fe6, 40b3cf7, 1cc10a3, 9654a7b |
| Quitting, or closing to install an update, stops Cortex with all it started, a stuck call or not (docs/DESKTOP.md) | 5e6a564 |
| Audit follow-ups: a put-back that fails too is said; 16 MB at most read from Cortex for one request; one very long run of characters no longer stalls reading words; comparing two very long notes no longer takes their words squared | b68d05d, d2bfd8f, b74e246, d15308a, df6946b |
| The brain's foundations, **not drawn yet**: point bank, places, states, confidence, the AI rule (`src/regions/mind/brain.ts`; SPEC.md, "The brain's places"); the baseline in `scripts/measure-picking.mjs` | 729c3cc, c905630 |
| From the audit of slice 2 to 3: finished tasks and logged workouts are settled; the step bound, the hash half and a gone note are pinned by tests; the command that stops Cortex is given 3 s; an install that does not start leaves Cortex usable; a decision already sent is given 2 s on quit; a date not in the calendar is not read as one; the found line is right for scripts whose folding changes length | 69b3d47, 5daa592, 7783a60, bec40b5, 6456543, 1646dd2, c400bab |
| **The brain's look, drawn**: one point to a record, shapes and colors by state, legend with counts, the AI switch, the 2D map alike, hubs no longer drawn (SPEC.md, "The brain's places") | 75819f5, 777c832 |

**Checks that really passed**, each on the commit named

- 1cf3c87: typecheck, tokens, 1,082 unit tests (70 files), 50 script tests, repository and privacy scans, the commit scan over `origin/main..feat/hub-sync`, build, budget (first load 92.4 kB of 95); the `account`, `sync` and `core-hub` browser specs, 44 pass; the `update` spec; an upgrade from `main`'s build and back again over one server and browser profile, made-up data.
- ae815fd, the full browser suite while other work ran: 909 pass, 108 fail (nearly all the app not ready within 5 s), 29 skipped, 1 not run. Every failed test passes when run again with two workers.
- c400bab, the last code commit (what follows it changes only this file: `git diff --stat c400bab`): typecheck, tokens, 954 unit tests (64 files), 50 script tests, repository and privacy scans, build, budget (first load 92.4 kB of 95), `cargo fmt --check`, clippy with warnings refused, 36 Rust tests; the whole browser suite, 988 pass, 5 fail, 23 skipped, 1 not run. The 5 are `mind.spec.ts:327` and `shell.spec.ts:118` at tablet and desktop size and `body.spec.ts:789` at desktop size (the app not ready within 5 s), all under load; run alone, 6 of 6 pass. The one not run is `update`, which waits for the screens, and passes alone.
- **The commit scan over `main..HEAD` FAILS** on c400bab with one finding, `b74e246` (below), and no other.
- df6946b: typecheck, tokens, 937 unit tests (63 files), 50 script tests, repository and privacy scans, build, budget (first load 92.4 kB of 95), `cargo fmt --check`, clippy with warnings refused, 32 Rust tests; the `mind`, `mind-brain`, `search`, `notes-topics`, `core-hub` and `sync` browser specs at three sizes (`sync` at phone size), 186 pass and 2 fail. The 2 are `mind.spec.ts:327` at phone and desktop size (no 3D library request in time under load); run alone it passes at all three sizes, 3 of 3. The full browser suite was not run.
- **The commit scan over `main..HEAD` FAILS** on df6946b: `b74e246: tests/unit/text.test.ts:99`, two made-up addresses on a domain the scan does not pass. df6946b changed them in the file, but the scan reads each commit's added lines. See "Waits for Earl".
- 9654a7b: typecheck, tokens, 919 unit tests (62 files), 50 script tests, repository and privacy scans, the commit scan over `main..HEAD` (73 commits), build, budget (first load 92.4 kB of 95), `cargo fmt --check`, clippy with warnings refused, 30 Rust tests; the `core-hub`, `sync`, `locked-copy` and `notes-topics` browser specs at three sizes, 90 pass and 2 skipped. The 21.2 MB locked copy under that load: longest main-thread task 131 ms saving, 154 ms opening. The full browser suite was not run again.
- a0e8023: typecheck, tokens, 916 unit tests (62 files), 47 script tests, repository and privacy scans, the commit scan over `main..HEAD` (66 commits), build, budget (first load 92.4 kB of 95, `lock.ts` in a chunk of its own), `cargo fmt --check`, clippy with warnings refused, 24 Rust tests; the `core-hub`, `sync` and `locked-copy` browser specs, 54 pass and 2 skipped (the 20 MB case runs at desktop size only). A locked copy of 21.2 MB saved and opened again in Chromium: longest main-thread task 62 to 94 ms over three runs.
- a0e8023, the full browser suite: 949 pass, 3 fail, 13 skipped, 1 not run. The 3 are `mind.spec.ts:327` at each size (no 3D library request within 5 s under load) and pass alone, 3 of 3; the one not run is `update`, which waits for the screens, and passes alone.
- 4076391: typecheck, tokens, 911 unit tests, 34 script tests, repository and privacy scans.
- cdd23bf: `cargo fmt --check`, clippy with warnings refused, 20 Rust tests. An unsigned NSIS installer was built from it (7,355,865 bytes, SHA-256 `23C98FF172E20467E1F037EB25D92A42699F298666CF3F848F829E375A1DC3E1`), never run.
- 6f7c5c1: build; first load 92.4 kB of 95; `notes-topics` browser spec, 24 pass at phone and desktop size.
- d1d4403: the random three-device sync test with 200 seeds (seeds 128 and 172 pass; they were a fault in the test's model, fixed on `main`), and the 14 sync browser tests. `sync.ts` has not changed since.
- 8ab65b6: notes, search and brain browser specs at three sizes, 102 pass.

**Smoke run**, 9654a7b, debug build with no bundle, the dev identifier, `MEMORIA_DEV_SERVER` on a closed local port (the `.exe` held that address and no live one) and a made-up `cortex.cmd` set by `ASTRAL_CORTEX_CLI` for that process alone, watched over WebView2's local debugging port:

- The window opened, titled Memoria, on the sign-in page: "Memoria is out of reach", with Try again. No console errors. Sent to `/` over the debugging port, the app showed its empty Home.
- The capture key was free before, taken while the app ran and free after. It was not pressed.
- Tray: **not verified**; no icon was on the visible taskbar, and the hidden-icons flyout was not opened. Tray Quit and monitor mode were not tried.
- Cortex: an answer behind a notification arrived; an unanswered request ended after 15.3 s with its processes gone; the next request started another and was answered. No decision was asked, so no Windows box was opened.
- Closing the window ended the app, exit code 0, with no web view left and no Cortex that reads its pipe left.
- Found then: a Cortex that was stuck when the app quit stayed running. **Fixed in 5e6a564** and seen on its code in the debug `.exe`: with a call never answered, and with a Cortex deaf to its closed pipe, `cmd.exe` and the `ping.exe` under it were gone and the app had ended 0.75 to 0.77 s after its window was closed; 0.48 s with no Cortex asked. Tray Quit (the same `exit`) and an update's install were not tried.

**Not verified:** a real iPhone, iPad or Safari (so also the share sheet after a slow lock), a screen reader, a password manager's offer on the passphrase fields, a sign-in or sync from the Windows app, either Windows box in the app, the real Cortex (made-up batch files only), the release workflow, the installer (installing it is Earl's step). No design audit, of the locked-copy screen neither.

**PAUSED 2026-12-30, mid slice 5. Earl changed the direction: the brain is to be an app of its own, Memoria only a bridge to it, and Memoria's design is not to be used for the brain.** Start nothing below until that is settled.

- **Done, committed:** quiet lines, the small stalk and soft halo, smaller dots (Part 1); the signal from Memoria's own neural bus; contract 1.2.1 mentions and the Cortex gap (docs/DESKTOP.md); P1 to P8.
- **Half done:** P9, the "Open a region" list: written and building, its test not run since (commit "wip").
- **Not started:** P10 (say here that a decision unanswered 2 s after quitting is stopped without a message), P11 (compare the mind and brain tests with bd775a3), the phone dock's "More" on the open list, the final checks, full browser suite, timing and the debug `.exe` smoke of the final build. A smoke run at eaad7a2 passed: events passed over, a flood refused, quit while events arrive, subscribe refused, a signal in the window.
- **Cortex's `synapse_fired` is not connected:** it cannot arrive as Cortex stands (docs/DESKTOP.md).
- **Waits for Earl:** the commit scan still fails on b74e246 (below).

**Since the pause, 2026-12-30: the sync scope split, in code, with no hub and no screen.**

- **Built:** the server refuses or leaves out, row by row, a Cortex record that may not leave the PC (1f9a386 to b68f0eb). A hub session would get knowledge only (SPEC.md, "Sync"; `tests/unit/sync-scope.test.ts`). No saved data changed, and no app file that a phone runs: phones send and get what they did.
- **How a hub is told apart (built since, below):** a key of its own. A signed-in device asks for it, sees it once, and the server keeps its hash as `hub:<hash>` beside the sessions. The hub sends it to `POST /api/sync` alone, which gives it the hub's scope; every other route, the live connection included, refuses it. Removing the entry, or a new passphrase, ends it. Asking for a narrower session at sign-in is not enough: a hub that knows the passphrase could ask for a full one.
- **Mute tombstone:** "Not related" already is one (a `noteLinks` row with state `dismissed`). Unlink only removes a link, so the pair may be suggested again, and a topic turned down is remembered on that device alone (`src/core/learned.ts`), so it does not travel. Nothing new is saved.
- **Choices to look at:** heartbeats are the `core.devices` rows, which the app does not write today; a note's words and the names typed in them go as written.
- **Limit:** the server does not know people, so a topic that another device made under a person's name stays in the shared copy, and a hub would be given it.

**Since then, 2026-12-30: people can travel, built and switched off.**

- **Built** (Earl: "include real notes and people lists"): people and note links to them sync between devices and reach a hub, keys removed; two devices that already hold people join them; `person.remove` (no button yet). All behind `travel.people` in `src/core/shared.ts`, which is **off**: off, nothing changes. Plan and switch-on steps: [sync/step-3-people.md](sync/step-3-people.md).
- **Needs Earl's yes** before it is switched on for his real data. The switch-on change also raises the data version and rewrites "People stay on each device" on two screens.
- **The key rule** moved to `src/core/secrets.ts`, shared by the app and the Worker.
- **State: work in progress.** Script tests, repo and privacy checks, typecheck, tokens, 1,026 unit tests, build, size budget (92.4 kB of 95) and the 14 sync browser tests pass, all with the switch off. The whole browser suite has not been run on this code, and no browser test turns the switch on.

**Since then, 2026-12-30: a hub can sign in, and the audit of c400bab..f85922e is answered.** Protocol: [sync/hub.md](sync/hub.md).

- **Built:** pairing with a one-time code made in Core ("PC programs": pair, list, remove); the hub's token opens knowledge sync and its heartbeat only; its heartbeat readies the PC; a hub drops or rewrites no note block, removes no note, takes no other record's place and writes no device row but its own.
- **Second audit (ae815fd):** a row nobody can read is not overwritten by a hub; a hub not seen for 30 days ends; a hub is shown no device row but its own; its heartbeat readies the PC only with Cortex ready and for 10 minutes; pairing tries are counted apart from signing in.
- **Audit:** every row is read as fields before the PC's rule, and a hub's are searched whole for marks and keys (`PRIVATE_STAYS` in `src/core/shared.ts` is the one switch for private records, **for Earl to decide**); the key finder is Cortex's of 885dae2 with its tests; what one device took out of a held record's lists stays out; every row left out is named, held on the device and listed in Core (an answer that counts more than it names holds the whole push).
- **Privacy settings:** Core shows "Agent access": "Agents may read" and "Agents may change". There is no "Given to agents". Nothing changed.
- **PC ready** comes from a paired hub's heartbeat, the desktop app's heartbeat, or a sync by a signed-in device that says it is a PC (the web setup needs it: "turn on sync on your PC"). The last is the device's own word. To take it from the server instead: keep the kind of device with each session at sign-in, and count only a PC's.
- **Device rows** (`core.devices`) of phones and PCs are not tied to sessions: the app writes none, and a restore or an old copy carries them. Tying them needs the device's id kept with its session and old rows left writable.
- **For the pull request:** branch `feat/hub-sync`, the same tree as this one, as a few commits from `main`, so that b74e246 is never pushed.

The text below was written before the pause.

**Next step:** Cortex's `synapse_fired` event (contract 1.2.1): connect it in the desktop app as the contract says, untrusted (known fields, ids checked, a rate limit, nothing written to notes), light a path briefly from the present neural bus, and correct Memoria's mentions of 1.2.0 where now wrong. Then the close-up detail and filaments the source names, if Earl wants them: the dots have only a grain when drawn large.

**Baseline before the look** (c905630, `node scripts/measure-picking.mjs`, the present scene; one line to each dot, 800 by 600, device pixel ratio 1; each first drawing in a browser started for it; medians of 3 runs). One laptop on mains, **drawn by its built-in graphics**, processor about 8% busy before the run, headless Chromium 161 on Direct3D 11. Milliseconds.

| Quality | Dots | First drawing | One frame, finished by the graphics chip | The same data set again | Between frames while swaying (95th of 100) |
|---|---|---|---|---|---|
| Full | 500 | 166 | 2.4 | 3.1 | 16.7 (16.8) |
| Full | 5,000 | 156 | 4.6 | 8.9 | 16.7 (16.7) |
| Full | 30,000 | 172 | 11.1 | 32.0 | 16.7 (16.7) |
| Light | 500 | 156 | 1.8 | 2.5 | 16.7 (16.8) |
| Light | 5,000 | 152 | 2.3 | 6.6 | 16.7 (16.8) |
| Light | 30,000 | 157 | 4.7 | 25.2 | 16.7 (16.7) |

"First drawing" is making the scene and the first finished frame with the dots, without the waits between; it does not include fetching the 3D files (`three.module` 153 kB, `scene` 2.7 kB gzip). Placing 30,000 records by the new rules took 41 ms in Node.

**After the look** (777c832, the same script and laptop, both run back to back on mains, processor 8% busy; "before" is c905630 again). One frame in milliseconds, then first drawing (placing the records, making the scene and the first finished frame).

| Quality | Dots | Frame before | Frame after | First before | First after (of it placing) |
|---|---|---|---|---|---|
| Full | 500 | 2.5 | 2.1 | 162 | 156 (15) |
| Full | 5,000 | 4.6 | 4.2 | 168 | 165 (21) |
| Full | 30,000 | 11.1 | **13.7** | 164 | **187** (41) |
| Light | 500 | 1.7 | 1.7 | 152 | 149 (14) |
| Light | 5,000 | 2.3 | 2.0 | 150 | 160 (20) |
| Light | 30,000 | 4.5 | 3.2 | 153 | 179 (41) |

All held 16.7 ms between frames while swaying. `mind.spec.ts:327` alone, medians of 5: before (6f20a5c) 1.61, 1.64, 1.64 s at phone, tablet and desktop size; after 1.70, 1.66, 1.68 s.

**Pictures** (made-up data, `tests/e2e/brain-look.spec.ts`, not in Git): `test-results/brain/{iphone,desktop}-{light,dark}-{0,1,50,500,5000}.png`, with `-ai` and `-2d` from 50 up. All 44 were looked at.

**Still looks weak:** 5,000 dots on a phone are one dense mass; orphan, organising and "Not sorted" share one grey and differ by shape; the cord and nerve roots read as a thin stalk; orphans of the cord bunch in a stripe at the bottom of the halo (the halo point is straight out from the slot); the outline is faint with one record; lines fan into the few hubs of the made-up data.

**Waits for Earl**

- **Commit scan:** replace the two addresses inside b74e246 by rewriting the local commits from it on (nothing is pushed), for example `host.org` to `host.example.org`. It must be done before a pull request, since CI runs that scan. Not done: history is not rewritten without a yes. The scan was not loosened.
- **Where the specification and queue item 5 differ** (item 5 was followed): the source names Z-Anatomy and BodyParts3D as downloads, ours is drawn by our own code; it picks a slot inside a record's anatomical region (`H mod |P_R|`), ours is over the whole bank, since a region that follows the kind or area would move the record when that changes; it has foundational records fill brainstem, spine and core first, ours does not; it names InstancedMesh close-up detail, filaments and `synapse_fired`: the first two are not built (a grain on dots drawn large stands for close-up detail), the last is the next step. The WebGPU path it allows for does not exist in the present scene.
- **Working defaults, each one constant or rule:** orphan from the 7th day (`ORPHAN_AFTER_DAYS`); confidence 0, 0.7, 1 (`CONFIDENCE`); "space" is read as area; a tag counts as a tie; finished tasks and logged workouts are settled; the AI shell at 1.14 of the halo (`AI_SHELL`).

**Open on purpose:** a join can bring back a record deleted here; commits carry their authors' names; the commit scan runs in CI on pull requests only; the time Unlink restores; a Cortex note is cut to 160 characters.

**Queue, in order**

1. **Leak check: built** (95a9c9a to a920e59). The address with the owner's name is the one named exception, reported as such on each run. The private folder names the scan lists were already public on `main`, so they stay. The `.glb`, `.png` and `.webp` files were checked once for a name or a local path in their metadata and none was found, **unverified** since: the script was a throwaway and is not in the repository. The whole history (`--commits HEAD`) still reports personal author addresses and nine email hits in old commits; history is not rewritten.
2. **Locked copies, the screen: built** (523bd52, 25469ca; SPEC.md, "Copies").
3. **People stay off the server:** done for the quarantine path (`tests/unit/sync.test.ts`, "never carries a person").
4. Full checks and the full browser suite: done for this state, above.
5. **The brain's look: drawn (777c832), live signals next** (requirements section D, items 17 to 20, and 2.4). Calm, legible and light on the graphics chip; read `docs/looks/glass/direction.md` and the impeccable skill first; reuse the present scene.
   - A point bank made by our own code, no download or outside model: lobes, limbic core, cerebellum, brainstem, spinal cord, nerve roots; described as drawn by us, not as medical anatomy. Each record keeps one place by a stable 64-bit hash of its id; collisions settled so two never share a point and adding one never moves another.
   - States worked out by rules from saved data, none newly saved: settled (in a topic or space, or linked), organising (new, neither yet), orphan (neither after some days). Settled sit in their Space's colour; organising breathe softly part of the way in; orphans rest in a dim outer halo. Place = (1-c²)·outer + c²·slot, c from 0 to 1 by a rule written in SPEC. Text and shape as well as colour; a small legend with counts.
   - A switch for the AI layer: records whose words are an AI's, in a pale outer shell, off by default (the present "whose words" field).
   - One point sprite per dot shaded as a sphere; one small light picture and one packed glow and grain picture made in code; state in data textures updated without rebuilding the scene; close-up detail only near the camera; colours from `theme.css`. Picking, loss recovery (data textures too), hidden pause and fly-to keep working.
   - Reduced motion: no breathing, no drift. The 2D map shows the same states. Screen-reader text and keyboard paths kept.
   - Live signals light a path briefly from the present neural bus. Cortex's contract 1.2.1 adds an opt-in `synapse_fired` event over IPC: connect it in the desktop app as the contract says, treating it as untrusted (known fields, ids checked, rate limit, nothing written to notes). Correct Memoria's mentions of 1.2.0 where now wrong.
   - Prove: unit tests for places, states and c; browser tests at three sizes, both themes; pictures of each state in `test-results/` with made-up data; frame time and first load for 500, 5,000 and 30,000 dots before and after. If frame time is worse at 5,000, simplify the drawing.
6. **Proposal text, only when contract 1.3.0 with `proposal_read` is ready:** `cortex_decide` in Rust fetches the summary and target itself from `cortex ipc` and shows only those in the box, never text from the page, and refuses to ask if the read fails.

**Decisions, and why**

- Sync stays full and on `OwnerObject`; no D1; nothing connects to Cortex's cloud worker.
- The person's own openings link the same day (not twice within five minutes, so a redraw is one visit). A once-a-day limit is for AI agents in Cortex only.
- Days are the device's own local date, written by the client. Checked: no saved or synced day key is made from a UTC date; the worker's `toISOString` days are its own daily limits. No saved record needed changing. Since 99844ae a change waiting to sync also keeps its day, an optional field of the outbox; one written before has none and is dated where the device is when it is sent.
- Taglish: a general prefix rule with a short exception list, not a verb list; the word as typed always matches first. A joined rest must start like a word and with a consonant, so "magazine" or "maganda" stay whole; "i-", "ipa-" and "na-" are no longer cut. Many joined "pa" words are still cut into non-words ("pacific"); that costs nothing, since a stem only adds whole-word matches.
- A locked copy is four parts: name, header, a SHA-256 of both, locked bytes. The digest has no key: it tells damage from a wrong passphrase before the key is made. Every later version keeps the four parts, so an older app can say "newer". The passphrase is at least 12 characters, which is a floor and no promise.
- A damaged header and damaged bytes say the same thing to the person: there is nothing different to do.
- A link between two notes has one id from either side. A link and a Not related never overwrite each other.
- Two audit claims were measured and rejected: WebGL test contexts stay at three across view switches, and Home asks for two pictures (the rest is the service worker saving the app for offline use).
- Contract, Cortex and router repositories are read only from here.

**Skills, this round** (one Sonnet 5.6 writer): `ponytail` (on as a mode), and from the Astral Router `systematic-debugging` and `ecc/rust-testing` (loaded by it) and `finish-a-screen` and `security-review` (read; the second only its first part), applied by hand. `impeccable` and `make-interfaces-feel-better` not run. Screens looked at as pictures: three of the eighteen in `test-results/screens/*-locked-*`.

**Skills, the quit fix and foundations** (one Sonnet 5.6 writer): `ponytail` (on as a mode). `tdd-workflow`, `impeccable`, `verification-loop` and the Astral Router were not invoked. Failing tests first for the quit fix and the follow-ups; the tests for `brain.ts` were written before it and first run after it.

**Skills, the drawing** (one Sonnet 5.6 writer): `ponytail` (on as a mode); Astral Router `route_task` (loaded `ecc/react-testing`) and `accessibility-engineering` (read; axe, targets and overflow through the browser tests, no screen reader); `impeccable` invoked for one polish pass (no PRODUCT.md, so the incumbent look was the authority; its detector reported nothing). No design audit by a session that did not build it: **not run**.

**Traps**

- `test-results/brain/` is made by `brain-look.spec.ts`; the next browser run clears it.

- The leak scan passes made-up addresses only on `example.com`, `.org`, `.net`, `.invalid` and `.test`, and the commit scan remembers every added line: run it before committing a new test that holds one.

- `npm run test:e2e` builds first; `npx playwright test` serves the present `dist/`, so build before it. A full project takes minutes: run it in the background, without an outer `timeout`.
- On this PC under load, `mind.spec.ts:327`, `shell.spec.ts:118`, `pwa.spec.ts:26` and `session.spec.ts:27` run out of time (measured: 3D after 4.9 to 5.9 s against 5 s, the service worker after about 20 s against 30 s). Each passes alone. The tests are unchanged.
- Set `E2E_PORT` to a free pair; never use 8788 or 8791.
- The Tauri build fails through `npx` ("npm is not recognized"): run `node node_modules/@tauri-apps/cli/tauri.js build` from PowerShell. Updater artifacts are turned off only by a local `--config` file in `node_modules`, never in `tauri.conf.json`; no signing key is ever set.
- A local build holds this PC's user folder name in Rust source paths inside the `.exe`: do not share it. A build on GitHub holds the runner's.
- A made-up `cortex.cmd` started from Git Bash finds Unix `find` on `PATH`: write Windows programs in it by their full path.
- The sync tests take `SYNC_SEEDS=21-200`; split the range over several processes.
- **Overlap:** the unmerged `fix/mind-daily` changes a few lines of `scene.ts`, `Brainfield.tsx` and Mind's search, and rewrites parts of `search.ts` and `recall.ts`, which this branch also changed; whoever merges second keeps both. Its coarser spheres for thousands of nodes are not here.
- **Earl's part:** before any release, set and check both GitHub settings in docs/DESKTOP.md, the `desktop-release` environment and the `desktop-v*` tag ruleset; installing the app.

### Body's workouts in the studio look (task 11): the next step, not started

**State, 2026-12-26 at 16:10 (Asia/Manila).** All three steps of [part 1](looks/run-lift/spec-change.md) work: the workout builder (pull request 19), the set-by-set session and finish screen (20), and the new Today (`feat/body-today-start`, the pull request that carries this section). They were built plain on purpose, from shared tokens and components, because the look was about to change. No branch is open for the new look of these screens, and nothing of it is written.

**Exact next step**

1. Wait until task 12 (`feat/design-tokens`) and task 9 (`feat/player-look`, which holds the body figure) are on `main`. Do not copy their work, edit `src/styles/theme.css` for this, or make a second figure.
2. Start a branch `feat/workout-look` from `main` and move the screens below to the new look, one pull request, with no change to how they work. The rules and drafts stay as they are; only `Train.tsx`, `Today.tsx`, `Lift.tsx`, `Builder.tsx` and `body.css` in `src/regions/body/` should need work, plus one new detail screen.
3. Show Earl pictures in light and dark before it goes live.

**What each screen must match.** Earl's five pictures of 2026-12-26 are named here by what is on them. For how things look, they and `docs/looks/studio/direction.md` (on `feat/design-tokens` until it merges) win over the older drawings in [looks/run-lift/shots](looks/run-lift/shots/); for what a screen holds, the older drawings and part 1 win.

| Screen, address | Now | Match for the look | Match for what it holds |
|---|---|---|---|
| Train, `#/body/train` | Plain list with Start and Edit | Light: "One Step Closer To Your Goal", with pill filters and tall cards: the figure on the left with the worked muscles lit; an orange muscle tag, the name and "30 Minutes" on the right. Dark: "Core Endurance Hold", the figure on top of the card, then the name, the time, and Details beside an orange Start | Every saved workout with its real total time and days, New workout, runs, earlier sessions |
| Workout detail, new | Does not exist; Edit opens the builder | Light: "Full Body Details", the figure large on top and a frosted sheet below with the name, the time, Start and a second button. Dark: "Core Endurance", three large numbers split by thin lines, then the muscles, then Start | Sets, time and exercises as the three numbers. Its muscles, its exercises, Start, Edit |
| Set by set, `#/body/train/<id>` | One exercise, set chips, steppers, rest | "Full Body Details" with a row of small muscle pictures over an orange progress line and three round buttons | [lift-dark](looks/run-lift/shots/lift-dark.png), [lift-light](looks/run-lift/shots/lift-light.png). The row of numbers 1, 2, 3 becomes the small pictures, the line is sets done, and the round buttons can be less rest, done, more rest |
| Finish, after the last set | Ring, effort, next | "My Progress", for its thick orange arc and white cards | [finish-dark](looks/run-lift/shots/finish-dark.png), [finish-light](looks/run-lift/shots/finish-light.png) |
| Today, `#/body` | Week strip, Start first, day in rows | "My Progress", for the week as tall pills with today in orange, and the plan cards of "One Step Closer" for the next workout | [today-dark](looks/run-lift/shots/today-dark.png), [today-light](looks/run-lift/shots/today-light.png), without the race and readiness boxes |
| Builder, `#/body/workout/<id>` | Works | The same tokens and cards; no picture shows it | [builder-dark](looks/run-lift/shots/builder-dark.png), [builder-light](looks/run-lift/shots/builder-light.png) |

**Earl's requirements, in Earl's words**

> I want you to copy this on my workout app and use its design as reference *(about the Papanca app)*
>
> Build as drawn
>
> I dont need the prebuilt workout plan now, i can kust manually customize each and list which workout and how reps and sets i should do and set my rest time and it calculates my total workout time for that session.
>
> Use a more photorealistic anatomy natural and realistic. More formal and modern. I want it to be exactly like this. I want palantir/anduril design langiage mixed with Apple HIG.
>
> For the workout app and the launcher theme i want this exact look and feel of UI/UX
>
> Prepare for handoff to claude code, create a new session. I aant you to build exactly waht you showed me on the regions based on my requirements. Especially the screenshot i sent now
>
> Yes to both, also merge to main when each functionalities are finished. Make sure to use sonnet 5.6 high reasoning writer instead of opus
>
> New session, opus 5.6 medium and use sonnet 5.6 writers and haiku reviewrr and auditor. 3 sun agents, 1 each for region . 3 region per wave, 1 haiku reviewer each wave. *(15:52, the latest word on who writes)*

**Keep to**

- Only what Memoria knows: no calories burned, heart rate, blood pressure, star ratings, "AI will help" or slogans, though the pictures show them. No other designer's pictures in the app or in this repository.
- The weights, sets and reps are what Earl wrote. Nothing changes them by itself. Automatic plans, race weeks and readiness stay parked (part 2) until Earl asks.
- A card's lit muscles come from its exercises' own muscle groups in the saved data. A workout whose exercises name no muscle shows the plain figure.
- JavaScript is near its limit (`npm run check:budget`), so pictures of the figure load on their own and never with the first screen.

**Known to fail or be missing**

- On the laptop, "the add button captures a note from any screen" (`tests/e2e`) fails at every size, with or without these changes; it passes in CI. The likely fix is `background: transparent; border: 0` on `.toast button` in `src/styles/shell.css`. The 3D tests fail there under load and pass with `--workers=2`.
- A planned run shows its distance and start time, not how long it takes: no duration is saved with it. Only the next session on Today has Change; the others are changed from Train.
- Nothing was tried on a real iPhone or in Safari: keeping the screen awake, the rest timer after a lock, and typing in the number fields come first. An iPhone cannot vibrate from a web page, so the end of a rest is silent there.
- No separate design audit was run on the workout screens. The new look needs one.

### Sync, from `feat/device-sync`

- **Holds:** one set of data on every device where automatic sync is on (SPEC.md, "Sync"). It is off on every device until it is turned on there in Core. The rules are `worker/sync.ts` and `src/core/sync.ts`, the connection is `src/core/sync-client.ts`, and Core has the row and the switch. The briefs it was built from stay in [docs/sync](sync/step-1-data.md).
- **Measured** on a local server, from pressing Save to seeing it on the other device, ten times: median 0.41 s, worst 0.43 s.
- **Tested** with made-up data: 97 tests of the rules, 20 random runs with three devices among them; the connection's timing; and eleven browser tests with two devices. By hand once: the release before sync opens a synced device's data and saves to it, and this one takes that up again.
- **Before turning it on for real:** the empty start has to be on `main` first, because the first device to turn it on also sends its sample data.
- **Not verified:** a real iPhone, iPad or Safari, above all the live connection and sending as the app is hidden. The real Cloudflare account's limits.
- **Known gaps:**
  - A first upload of more than 12,000 records does not go at all, and one record over 1.5 MB stops the changes of its device. Both keep everything on the device.
  - When a device has to join again (the server emptied, or an older release wrote in between), a change to an existing entry can go back to the shared version. A copy is kept aside, but no screen shows such copies yet.
  - The count of replaced changes starts again when the app opens.
  - A command added later needs its own clash rule in `aimsOf` in `src/core/sync.ts`, and a data upgrade must not need people, because it also runs on the shared copy.

## Skills used

From the session records on the laptop, and Body's cloud session for its own row. The cloud session behind the note search was not checked.

| Work | Invoked | Only read as guidance |
|---|---|---|
| Phase 0 | None | Writers: `ponytail`, `impeccable`, `accessibility`. Reviewers: `review`, `performance`, `ponytail-review` |
| Home and Pulse drawings | None | `impeccable`, `hallmark`, `ponytail`, `make-interfaces-feel-better`, `motion-foundations`, `liquid-glass-design`, `frontend-a11y`, `react-performance`, `gstack-design-taste` |
| First redesign | None | `ponytail` |
| Audit of `main`, since 2026-12-26 09:36 | `impeccable` 4.9.2 and `hallmark` 2.0.0, by a separate auditor | No findings were reported |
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
| Body's new Today (laptop), 2026-12-26 | `frontend-a11y`, by the Sonnet 5.6 writer. No separate design audit, because the look is being replaced | `ponytail` |
| Fixes after Body's first browser tests (laptop), 2026-12-26 | `ponytail` and `systematic-debugging`, by the Sonnet 5.6 writer | |
| Audit and finish of Eat, Cook, Kitchen and What I've learned (cloud), 2026-12-28 | None run: their scripts are not in cloud sessions | From the Astral Router: `impeccable` 4.13.21 (`audit`, `operate`), `hallmark` 2.0.0 (`gates`, `redesign`) and `finish-a-screen`, applied by hand by a session that built none of it, to the code, the phone pictures in light and dark, and the browser tests. Findings are on the pull request |
| Learning without AI, and the lessons of the last 30 days (cloud), 2026-12-28 | `impeccable` 4.13.21 (context loader and detector: the thick tile edge fixed, the gradient headings kept as Earl's look), `hallmark` 2.0.0 (sloplint), `simplify` (one shared answer list), `ux-copy` on the new words, and `design-critique` and `accessibility-review` on the code and the browser tests' accessibility checks | `taste-skill` 2.6. No screen was looked at as a picture |
| Design audits before the studio look (laptop), 2026-12-26 | `impeccable` 4.9.2 (`audit`, 13 of 20) and `hallmark` 2.0.0 (`audit`), each in its own Sonnet 5.6 run, with screens rendered in Chromium at 390 and 1440 px, light and dark. Main findings: a `.ring` class clash that drew boxes on Home, control edges under 3:1, area color as decoration, type below Apple's sizes, invented height and weight in Body's model panel, and a figure built from ellipsoids | |
| Focus as rows that fill (laptop), 2026-12-27 | `ponytail`, `impeccable` 4.9.2 (context, craft floor, detector with no findings) and `make-interfaces-feel-better`, by the Sonnet 5.6 writer. No separate design audit yet | |
| Design tokens for the studio look (laptop), 2026-12-26 | `impeccable` 4.9.2 (context, craft floor, detector) and `ponytail`, by the Sonnet 5.6 writer. No design audit of the result yet | |
| Fixes after the review of Body's workout screens (laptop) | `ponytail`, by the Sonnet 5.6 writer; each test was written first and seen to fail. No separate design audit | |
| Linked notes and topics (laptop), 2026-12-27 | `ponytail` and `impeccable` 4.9.2 (context, craft floor, detector), by the Sonnet 5.6 writer. No separate design audit | From the Astral Router: `ecc/regex-vs-llm-structured-text`, `ecc/react-performance`, `ecc/e2e-testing`, `accessibility-engineering` |
| Voice to words (laptop) | `ponytail`; Astral Router's `security-review`, `api-design` and `cost-aware-llm-pipeline`; `impeccable` 4.9.2 (`harden`, its context and detector, no findings); the built-in security review's categories applied by hand, because it could not start its own sub-tasks. All by the Sonnet 5.6 writer. No separate design audit | |
| Voice to words, finished for merge (laptop), 2026-12-27 | `security-review` (loaded; its categories applied by hand, without its sub-agents), by the Sonnet 5.6 writer. No separate design audit | `ponytail` |
| The glass look on every screen (cloud), 2026-12-28 | `dataviz`, for the charts | From the Astral Router: `finish-a-screen` |
| Design audit of the glass look (cloud), 2026-12-29 | None run: their scripts are not in cloud sessions | By a separate agent that built none of it, by hand, on pictures of every area on a phone and five on a PC. Findings and answers are on pull request 50 |
| The launcher of apps (cloud), 2027-01-02 | From the Astral Router: `land-and-deploy`, `ui-ux-pro-max`, `git-workflow-and-versioning`. No separate design audit | |

The baseline of `main` is still task 4. In the shell and Home finishing pass the Impeccable detector reported one advisory, "bounce easing" on `--ease-spring` in `src/styles/shell.css`; that curve does not overshoot, so it stays.
