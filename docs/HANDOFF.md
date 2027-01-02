# Handoff, 2027-01-02

**Status: ready.** The first section is of the evening of 2027-01-02 (Asia/Manila); the rest is older. `git log` on a branch wins over this file.

For one Claude Code session on Earl's laptop, in the Memoria folder, that builds the rest of the app region by region. Rules: [AGENTS.md](../AGENTS.md). What each picture governs: [looks/PICTURES.md](looks/PICTURES.md).

## Checkpoint, 2027-01-02, evening (Asia/Manila)

This section is newer than everything below it, and wins over it. Earl asked for three improvements tonight and for them to be written here and in [PLAN.md](PLAN.md) (tasks 18 to 20). Each is built on its own branch by its own session, and its pull request says how far it is.

| Order | What | Branch | State on 2027-01-02, 22:30 |
|---|---|---|---|
| 1 | Memoria as a launcher of apps | `feat/app-launcher` | Built: pull request 76. On `main` once that is merged |
| 2 | Any run or lift can be logged | `feat/workout-library` | Being built. Merges after the launcher |
| 3 | Notes as a diary | `feat/notes-diary` | Built on the launcher's branch: pull request 77. Waits for Earl's yes to pictures before it goes live |

**1. Launcher.** Memoria opens on a screen of app icons. Each region is an app of its own, with its own navigation and a way back to the icons. It stays one install, one sign-in and one database. Each region names its own screens in `src/core/regions.manifest.ts`, and the other two branches change only their own list there, not the shell or the router.

**2. Workouts.** An open library of exercises, with its licence, so that every workout can be entered; running and lifting for now, in the way of Strava and Hevy, with a simpler screen from design that is known to work. The look Earl sent, in words: a dark fitness app with a week strip, a photo card, a ring for the goal, rows of exercises with ticks, and one wide Start button. Keeping Memoria's orange on it is the session's reading, not Earl's word.

**3. Notes as a diary.** The look Earl sent, in words, is two dark and quiet screens:

- *Cover:* the date on top, a large serif headline, a closed book in the middle with a title and its owner's name, one line of help, and a wide button in two halves, Record and Type.
- *Browse:* a headline, an open page on a stack of pages with the entry's date, serif text on light lined paper, a fold across the middle, "Tap to edit" and a page count; below it a search field and a week in which the days with entries are marked.

Earl wants it exactly so, with a smooth, animated page turn that shows past and current entries. The book and the paper are drawn here, the fonts have a free licence, and the other designer's name, words and pictures are not used. What holds while building it: everything Notes does today stays within reach (topics, people, dates, links, voice with its sound, sync, old addresses), opening a note never changes it, and saved data keeps its version; if it ever has to change, agree the number with the workouts' branch first.

**Live since earlier on 2 January:** Mind looks and works as Astral Brain does, with the whole map on the phone (pull request 74).

**Earl's rules from these days:** notes get no Delete button on the phone. It is all one database: what is on the PC and what is on the phone are not shown apart.

**The PC was asleep** when this was written, so the files beside this repository do not have these facts yet.

## Checkpoint, 2026-12-31, evening (Asia/Manila)

This section is newer than what stands below it. Earl, 15:41: "Nevermind, finish the entire memoria + astral brain. Deliver finish products and dont over engineer anymore." This takes back his stop of 15:34. Cortex and Astral Brain have handoffs of their own.

### Live

Every merge to `main` is live at once. Of 31 December:

| Pull request | What it brought |
|---|---|
| 57 | A new recovery code, made in Core |
| 58 | A phone linked by scanning the PC's code; "Erase everything and start over", after which only the claim code makes the next account |
| 59, 60 | Date boxes fit an iPhone; an app left open during an erase goes to the welcome page |
| 63 | Before there is an account a phone makes it; with the claim, without an email |
| 64 | Light cards for what stays on the PC, and private notes behind a closed gate. Contract: [sync/hub.md](sync/hub.md), section 6 |
| 66 | A screen left open shows new cards by itself; Core's agent switches, which did nothing, are gone |

Astral Brain sends the cards: one for each imported chat or note, and for anything over 64 KB. It also has the import window (look, import, undo).

**Every screen was gone through** at 390 by 844, empty and with the made-up sample: about 80 screens, every button pressed once, no error, no empty page. The two switches in Core were the only find.

### Earl's rules that hold

- Private notes of up to 64 KB may reach the cloud and the phone only when all three are true: the key filter is **live** (Cortex pull request 9), the PC's sync-queue fix has passed review, and access can be ended app by app. The last two are built and reviewed. So `PRIVATE_STAYS` in `src/core/shared.ts` stays closed.
- Imported chats and anything over 64 KB stay on the PC; only light cards go. Never sent: keys, passwords, tokens, redacted entries, raw logs of AI tool calls.
- One writer. No new package, tag, release, installer, rewrite of history or change of GitHub's settings without Earl's yes. Approved so far: jsQR 1.4.0 here, qrcodegen 1.8.0 in Astral Brain.
- Erase nothing live again without a new yes from Earl.
- This repository is public: no codes, note contents, keys or personal paths. Commit with GitHub's noreply address.

### Not tried

- Anything on a real iPhone by a session: the setup, scanning the PC's code, the microphone.
- Whether Memoria's emails reach Earl. The likely cause of the refused address on 31 December is that Resend's test sender reaches only its own account's address; read from the code, not confirmed at Resend.

### Later

- Cortex pull request 9 was merged on 2026-12-31 at 17:40. Its go-live steps after the merge are still open, each after Earl's explicit yes. Then the gate for private notes; before it opens, titles of private notes still show in the Focus calendar (`core/rules.ts`), "Possible topics" and linked rows, and the export holds them whole.
- Tags, topic names and data in Cortex: a plan for Earl first.
- The "Living-Core" dashboard in Astral Brain.
- Linking a note to a card by hand.
- Small: a PC that synced before an erase keeps the old epoch: disconnect, then connect.
- Merges made on GitHub carry the address of Earl's account in this public repository. GitHub's setting "Keep my email addresses private" ends that for new ones; it is his to switch on.
- A browser job on a slow runner can fail with "app not ready in 5 seconds" or at 8 minutes; run again, it passed both times.

### Build, test, traps

- `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:budget` (first load 92.6 of 95 kB), `npm run check:tokens`, `npm run check:privacy`, `npm run test:e2e -- sync.spec --workers=3`. Desktop: `cargo test --manifest-path src-tauri/Cargo.toml`.
- `checks` fails without a line in `CHANGELOG.md` when code changed.
- The main checkout is far behind GitHub and serves a preview: do not build or switch there. Work in a worktree.
- `worktrees/cleared` is only for tests; its `node_modules` is a junction to another worktree. Take the junction away with `cmd /c rmdir` before removing the worktree, or the other one is emptied.
- From a remote shell on the PC, `PATHEXT` and the paths of Node and Git have to be set first.

## Checkpoint, 2026-12-28 (Asia/Manila)

This section is newer than everything below it. GitHub runs its checks again.

- **`feat/first-run`** joins the empty start, the onboarding, email codes and the sync fixes (SPEC.md, "Sign-in and setup"). Saved data is version 10, so `feat/living-notes` must take 11.
- **Next, each in a pull request of its own:** the PC's live status in Core (`feat/live-telemetry`), the Windows app's way to the server and its security fixes (`feat/desktop-ready`, which brings in pull request 45), and more poses of the figure, all at one scale (`feat/figure-poses`).
- **Waiting for Earl:** the secret `MEMORIA_EMAIL_FROM`, without which no email is sent. Resend's own test sender reaches only the address of the Resend account.

## Checkpoint, 2026-12-27, 22:00 (Asia/Manila): the move to Astral

This section is newer than everything below it, and wins over it. Paths below that start with `D:\Documents\Projects\Memoria` are the old ones.

**Where things are.** Worktrees are in the main checkout's `worktrees\`. Earl split the work into four parts. Each is a repository of its own:

| Part | What it does | Kept by |
|---|---|---|
| Memoria | The app on iPhone, iPad, web and later Windows, with its small server | Claude Code |
| Cortex | The memory on the PC: imports, search, living files, the local MCP | Antigravity |
| Router | Finds the fitting skill or tool for a task | Antigravity |
| Bridge | Connects the PC to other machines | Antigravity |

So heavy memory work (importing chat archives, embeddings, scrubbing secrets, the ledger) is Cortex's, and is not built again in Memoria's server. The agreement between them is `..\contracts\CORTEX_CONTRACT.md`, version 1.2.0, frozen (`b29671c` in `invicta-ctrl/Astral-Contracts`). It settles how the desktop app talks to Cortex and lets only the owner's app approve or reject a proposal.

**Nothing was lost in the move.** Everything that existed only on the laptop, the unsaved edits of `Memoria-graph` and `Memoria-signin` among it, is in `D:\Documents\Projects\Memoria-archive\backup-laptop-2026-12-27.bundle` on the laptop. It was a branch on GitHub until the repository became public. The full table is in `D:\Documents\Projects\Astral\STATUS-CLAUDE.md`.

**Order of work, by Earl's word of 2026-12-27:** first sync (`feat/device-sync`), then what Memoria needs to talk to Cortex. This replaces "Last" for sync in the table below; the other open branches keep their order after it. Each of them will need a sync rule for every command it adds.

**Still in the old folder:** `Memoria\.claude\worktrees\shell-redesign`, merged, held by an old Wrangler server on port 8794. After a restart, remove it with `git worktree remove`, then the empty `Memoria` and `Memoria-*` folders.

## Checkpoint, 2026-12-27, 21:00 (Asia/Manila)

This section is newer than everything below it, and wins over it. Below it, the parts about the figure, Focus, sync being next and the folders beside this one are out of date.

**In `main` and live:** Focus as rows (pull request 28), topics with suggested links (29), voice into words through Workers AI (30).

### What Earl asked for on 2026-12-27

- "do not focus too much on the 3d figure, focus on the brain, notes, no ai organising of notes, setup cloudflare workers ai, and make sure that the notes, brain, is all working and are a priority"
- Self-updating notes: accepted, "Yes, build it so". Rules: `docs/living/spec.md` on its branch. AI writes separate pages only, never his notes.
- "make sure to reset and strip the app clean so that it will be started from scratch and set up like how a new app is downloaded and everything". This ends "Retain the sample data for now". Earl presses the erase himself; no session erases the live data.
- Only two folders of notes are to be connected. He connects them himself in the app; their names and paths stay out of this repository.
- "Merge all and finish the work now" and "finish open pr, merge, and delete additional branches now".
- "utilize multiple and appropriate skills from astral router"

### GitHub cannot run its checks

Its answer: "recent account payments have failed or your spending limit needs to be increased". Until Earl settles that, a pull request is merged on a complete local run of its last commit: typecheck, tokens, unit, build, budget, script tests, check-repo, privacy scan and all five browser projects, with the results and the commit id in its text. Look first whether GitHub runs again.

At most two browser projects at a time on this PC, each with its own `E2E_PORT` (two apart), signed-in file and output folder; `update` alone and last.

### Open work, in this order

| Branch | State | Next |
|---|---|---|
| `fix/mind-daily` | Mind with thousands of notes, Back keeps your place, other word endings in search. Complete; its last full run was going when this was written | If its pull request is open and its text shows a full green run on its last commit, merge it. Then delete it and `test/notes-mind`, which it contains |
| `feat/living-notes` (`9813a4e`) | Self-updating notes, joined with voice, saved data version 9. Typecheck and 693 unit tests pass; not opened in a browser since the join | The list below |
| `feat/living-sources` (`64ca6d2`) | Folders and imported files. Its own tests passed | Is merged into `feat/living-notes`, not into `main` |
| `feat/fresh-start` (`53efc32`) | Empty start: sample data moved to test fixtures, empty screens part way, unfinished commit | Finish the empty screens; the guided first run; "Start from scratch" in Core; the safe erase on the server; then main, full run |
| `feat/device-sync` (`2ba90c9`) | Plan only, in `docs/sync/` | Last, because it needs a rule for every command the others add |
| `feat/live-figure` (`05dfe2d`) | Moving 3D body, paused by Earl. Its newest model is not reviewed | Nothing until Earl says so |

**`feat/living-notes`, what is left:**

1. Merge `fix/mind-daily`, then `main`.
2. Merge `feat/living-sources`. A file passage opens at `href('notes', 'file', passage.source.slice(5), textKey(passage.id))`.
3. Removed means removed: words of a removed or switched-off source, and of a note made private, also leave a page's History, the saved data and later backups. Today they stay in History.
4. Matching a page against a large folder takes 0.7 s in one piece. Match once for each changed source. No block over 0.2 s at 4x slowdown with 3,000 files.
5. The folder watcher loads late and only when a source exists; at least 1 kB of the 95 kB first load to spare.
6. Browser tests: a private recording is never sent; nothing of a switched-off source is in a request to `/api/revise`; both AI routes answer "off" on the test server.
7. Search finds living pages, after Earl's own notes; backup and restore carry them, never the text of files.
8. The page: Now, Decided and Open come right after the title, "1 note left out" after them; Delete is a plain button that asks and can be undone.
9. Full local run, pictures looked at, pull request.

What the models really did is in `docs/living/model-tests.md`: every model obeyed an instruction planted in a note, so the checks around the model must stay. They were fitted on 28 made-up notes: the first real pages are a trial.

### Later

- Search by meaning (part 2 of the Workers AI work): 8-bit vectors on the device, only when the ordinary search finds fewer than two good results, off until Earl switches it on.
- One old note a day on Home, with the reason, without AI (change 8 of the second-brain research).
- Small faults seen in topics: a refused suggestion can return after another name is removed; a web address with an unusual ending can give a suggestion; a person and a project can share a name.

### Asked, not answered

- Should Earl be able to edit and delete his own notes, with undo and the old version kept?
- Is the chat archive inside one of his two folders to be left out? (Suggested: yes.)
- Does "private" also mean that a note is never copied to the server by sync, or only never sent to AI?
- Labels under the icons of the bottom bar.

### On the laptop

- `D:\Documents\Projects\Memoria-archive\2026-12-27` has every branch as of that evening (`all-branches.bundle`), and the pictures, briefs and tools of the folders that were removed, `Memoria-handoff` and its `shoot.mjs` among them.
- Worktrees are in `Memoria\worktrees`: `review` (Mind), `living`, `folders`, `fresh`, `sync`, `figure3d`, and `figure-tools`, which is not a worktree. `.claude\worktrees\shell-redesign` is merged and can go once nothing holds it open. The empty `Memoria-*` folders can go after a restart.

## Where it stands, 2026-12-26, 18:15 (Asia/Manila)

This section is newer than everything below it, and wins over it.

**On `main` and live:** the studio look (pull request 21), Rhythm as drawn (24), Home, the profile and Body's workout screens with today's grey figure (25). Cloudflare's own lock is off at Earl's word; the app's own sign-in guards the address, and an owner account exists.

**Pull request 25 was merged while its browser tests at three sizes were still running.** Look at the checks on `main` first and fix what failed.

### The figure is wrong: this comes first

Earl, 2026-12-26, about the figure on those screens: "they dont look like the reference photo? i asked a 3d model that is interactive and adapts. i was expecting exactly like this, a model that moves and is modeled, find premade things like this". Earlier the same day: "smooth faceless head and smooth hands. copy the references exactly", and "Yes, use Z-Anatomy".

So the standing still pictures are not what Earl wants. Wanted: a live 3D body that can be turned, moves through the exercise being done, and lights that exercise's muscles, with the smooth grey faceless look of pictures 1, 3, 4, 5 and 6 in [PICTURES.md](looks/PICTURES.md).

Ready-made models found by search. Only search results were read; no page, file or licence was opened. **Ask Earl before anything is bought.**

| Model | What the search says | Price |
|---|---|---|
| [43 exercise highlights](https://www.cgtrader.com/3d-models/character/human-anatomy/muscle-anatomy-rigged-animated-43-exercise-highlights) | Rigged male anatomy, 43 gym exercises, working muscles lit by a Blender add-on, GLB export | $49 |
| [Human muscle anatomy v2](https://www.renderhub.com/eklirik19/human-muscle-anatomy-v2-173-animated-exercises-with-viewer) | 173 exercises, separate muscles, shape from BodyParts3D, credit needed | Not seen |
| [Female and male pack](https://www.turbosquid.com/3d-models/female-and-male-muscle-anatomy-pack-rigged-and-animated-43-gym-exercises-2677922) | The same 43 exercises on two bodies | $79 |

- **Check on the page before asking Earl to buy:** the licence allows the model inside a web app, where visitors can download the file; the exercise list covers Earl's workouts; the file size after compression; the face and the skin.
- **They are bare-muscle bodies.** The smooth head, hands and grey skin of the references still have to be made on top.
- **The free way:** `figure.glb` in `src/figure/` is smooth, faceless and ours, but has no skeleton. Z-Anatomy has accurate muscles and no exercise motion. Both would need a rig and motion made or found.
- **In the app:** three.js stays out of the first load, which is at 94.7 of 95 kB. Show the picture first, then the 3D body. Reduced motion keeps it still. An exercise without a motion shows a standing body that can be turned.
- **First step:** one workout detail screen with one moving exercise, shown to Earl beside the reference, before any other screen.
- On the laptop: `Memoria\worktrees\figure-tools` has Z-Anatomy, Blender's Python package and the test renders. `FIGURE-BRIEF.md` in `Memoria-handoff\test-results` describes the still pictures, so it is out of date where it differs from this.

### Then, in this order

1. **Review** of Home, the profile and Body by a Haiku reviewer. It never happened: the reviewer ran out of room, and Earl asked for the merge without it.
2. **Focus:** its data (step 3 in [build.md](looks/rhythm-focus/build.md)), then its three approved drawings, with the parts in `src/regions/rhythm/parts/`.
3. **Pulse and Notes,** then **Mind, Network, and Core with sign-in and setup.**
4. **Sync** between devices ([step 1](sync/step-1-data.md), [step 2](sync/step-2-connection.md)). It changes `src/core`, so nothing else may at the same time.

### Asked, not answered

- Labels under the icons of the bottom bar, as in Rhythm's drawing and Apple's guidelines.
- Food targets, budget and foods to avoid, for Eat.

### Known differences from the pictures

Body's filter pills take two rows, and the bottom bar covers the lower edge of the panel. Rhythm's made-up history has fewer full days than drawn. Bringing back an archived habit counts the days in between as missed. Nothing was tried on a real iPhone. The PNG app icons show the old colours.

### On the laptop

- Earl wants every Memoria folder inside `Memoria\worktrees`. `look`, `rhythm`, `sync` and `figure-tools` are there. The rest refused to move while old Git programs held them open; try `git worktree move` again after a restart. `Memoria-graph` and `Memoria-signin` hold unsaved changes: keep them.
- `Memoria-handoff\test-results` has `shoot.mjs` (a screen beside its picture, eight in eight seconds), `sheet.mjs` and `BRIEF.md` for writers.
- A separate session may be building the desktop app. Leave its files alone.

## How Earl wants it done

> Prepare for handoff to claude code, create a new session. I aant you to build exactly waht you showed me on the regions based on my requirements. Especially the screenshot i sent now

> New session directed to memoria folder, not in the project session in claude code. New session, opus 5.6 medium and use sonnet 5.6 writers and haiku reviewrr and auditor.
>
> 3 sun agents, 1 each for region . 3 region per wave, 1 haiku reviewer each wave. Start session now

- **Lead:** Opus 5.6, medium. Plans, does the shared files, all Git work, builds, checks and merges. Writes no region code.
- **Writers:** three Sonnet 5.6 a wave, one region each, each in its own worktree and branch.
- **Reviewer and auditor:** one Haiku a wave, after the three writers. It wrote none of it. It compares every screen side by side with its picture, in light and dark, and reads the diff.
- "The screenshot" is Earl's five pictures of the launcher and workout look, [1 to 5](looks/PICTURES.md).

## Start here

The main checkout, `D:\Documents\Projects\Memoria`, is far behind GitHub and serves a preview from its `dist/`. Don't build, switch or pull there. From it:

1. `git fetch --prune`, then read this file with `git show origin/docs/handoff:docs/HANDOFF.md` if it is not on `main` yet.
2. Make worktrees next to it: `git worktree add ..\Memoria-<region> -b feat/<region>-studio origin/feat/player-look`, then `npm ci` inside each. Give each its own `E2E_PORT` (8788, 8790 and 8791 are taken; use 8801, 8802 and so on).
3. Git and npm may need `C:\Program Files\Git\cmd` and `C:\Program Files\nodejs` on the path.
4. Never run `npm install` outside a worktree: a folder without its own `package.json` makes npm change the Windows user folder. It happened once today and was put right.

**Base branch: `feat/player-look`.** Merge `main` into it first, for Body's new Today. It holds `main` up to pull request 20, the new design tokens, the shared components and the body figure. `main` still has the old warm look, so nothing new may start from `main` until those two are merged.

## What is live

`main` is deployed by Cloudflare on every merge. Live today: sign-in and first-time setup, storage in the browser's database, Body's Today and Train, the workout builder, the set-by-set session with rest and finish, Body's new Today (pull request 22), and every area in the old look. Sample data stays, by Earl's word.

## Open branches

| Branch | Holds | State | Next step |
|---|---|---|---|
| `feat/design-tokens`, pull request 21 | Earl's look as tokens and shared components, on every screen | Built, `main` merged in. Pictures checked beside Earl's. `checks` is green at `cb34e7c` | The three small touches below, Earl's yes, merge first |
| `feat/player-look` | All of the above, plus the realistic body figure (stills, 3D), `src/figure/Figure.tsx` and Body's Progress on it. The game-style parts are gone | Unit tests and all static checks pass; browser tests ran in parts before the last merge, not after it | Home and the profile, wave 1 |
| `feat/rhythm-amounts` | [The rules](looks/rhythm-focus/spec-change.md), the approved drawings and [how to build them](looks/rhythm-focus/build.md), measured | No app code | Step 1 in build.md |
| `feat/device-sync` | SPEC.md "Sync", and the briefs for [step 1](sync/step-1-data.md) and [step 2](sync/step-2-connection.md) | No app code | Its section in docs/CURRENT.md on that branch, after wave 1 |
| `docs/run-and-lift`, `feat/body-train-eat`, `chore/shots*`, `chore/look-shots*`, `chore/sync-briefs` | Old or temporary | | Nothing to build from. Leave them |

**Three small touches for the tokens** (lead): remove the dark brown edge around the current orange pill in light (`--current-edge`), and keep the state readable by weight or a filled icon; line up Mind's "Search Mind" with the cards above and below it; text fields get an even 1 px edge at 3:1.

**On the laptop:** both writers of the look were stopped at 16:12 with nothing unsaved. Their worktrees, `Memoria-tokens` and `Memoria-look`, are clean and level with GitHub, with `npm ci` done, and free to use. `Memoria-look` can hold Home and the profile.

## Order of work

0. **Land the look.** Finish the touches, run the checks, show Earl pictures of the tokens on Home, Body and Rhythm, and merge `feat/design-tokens`, then `feat/player-look` with Home and the profile when wave 1 is seen. Earl has not yet seen real screens in the new look, and asked for a look at Home and the profile before they go live.
1. **Rhythm's data, one writer, before wave 1:** step 1 in [build.md](looks/rhythm-focus/build.md). It is the only part of wave 1 that changes `src/core`. The other two writers can start on their screens meanwhile.
2. **Wave 1: Home with the profile, Body, Rhythm.** Home and Body are what Earl's screenshot shows, and Rhythm's drawings are approved.
3. **Sync, one writer, alone.** It changes `src/core`, the data adapter and `worker/`, so nothing else may change them at the same time. Then Focus's data (step 3 in build.md), one writer. Earl on sync: "Fix the biggest gap, I want them to all sync and share data right now". If Earl wants it before the looks, do it first: it needs nothing from the other work.
4. **Wave 2: Focus, Pulse, Notes.**
5. **Wave 3: Mind, Network, Core with sign-in and setup.**

Each region is one pull request, merged with a merge commit when `checks` is green on its last commit. Earl: "also merge to main when each functionalities are finished". Home, the profile and the figure wait for Earl's yes to pictures.

## Only the lead changes these

`src/core/**`, `src/components/**`, `src/styles/**`, `src/figure/**`, `src/App.tsx`, `src/main.tsx`, `src/sw.ts`, `src/shell/{TopBar,Nav,MoreSheet,AddSheet,SearchSheet}.tsx`, `worker/**`, `scripts/**`, `public/**`, `package*.json`, `.github/**`, `tests/e2e/support.ts`, `tests/unit/helpers.ts`, `SPEC.md`, `CHANGELOG.md`, `docs/**`. A writer who needs one of them says what and why in its report, and the lead makes the change.

## Regions

Every writer: read AGENTS.md, [direction.md](looks/studio/direction.md) and only its own block. Use `ponytail`, `impeccable` and `make-interfaces-feel-better` when the skill list has them, and say truthfully which were invoked. Few words on screen, no technical details, no invented numbers, 44 px targets, light and dark, nothing cut off at 320 px.

**Checks for each region:** `npm run typecheck`, `npm test`, `npm run check:tokens`, `npm run build`, `npm run check:budget`, `npm run check:privacy`, then its own browser tests at the three sizes. The lead runs the whole set once per pull request.

**Pictures for each region:** 390 x 844 and 1440 x 900, light and dark, beside the picture named in its block. The clock and the sample data decide what shows, so set the clock as the drawing has it. A screen is done when the layout, spacing, type sizes, colours and corners match, not when the tests pass.

### Wave 1

**Home and profile**
- Files: `src/shell/Home.tsx`, `src/shell/home.css`, `src/me/**`, `tests/e2e/shell.spec.ts`, `tests/e2e/me.spec.ts`, `tests/unit/board.test.ts` and the profile's unit test.
- Match: light, pictures 3, 5 and 6; dark, pictures 1 and 2.
- Done: tokens, the figure component, the old game parts removed, a plain Home and profile that work with the new figure.
- Next, Home from top to bottom on a phone: round portrait and name; a two-line heading, first line light, second bold; the hero card with today's workout (torso figure with its muscles lit, cut by the card's edge, about 45 percent of the width and 230 to 280 px tall; beside it a small orange tag, the title, its time, one orange Start); three large numbers split by thin lines; the mission; what is next; the seven areas as small quiet cards in two columns. A run uses the running figure. A day with nothing planned says "Rest day", with no button. On a PC the hero stands tall on the left with the whole figure and its labels.
- Next, the profile: portrait, name, one line; the whole figure at least 420 px tall with front and back, lit by the last seven days, up to three labels with real set counts; three numbers; the thin life bar; Edit profile and More about you.
- Also try: a long workout name, no name, no picture, an empty device.

**Body**
- Files: `src/regions/body/**`, `tests/e2e/body.spec.ts`, `tests/unit/body*.test.ts`.
- Match: layout from the approved [workout drawings](looks/run-lift/shots) (builder, lift, finish, today; not plan, design or the two run screens, which are parked); colours, cards, figure and type from pictures 1, 2, 4 and 5. Orange replaces the drawings' green and blue.
- Done: Train, the builder, the session and finish are live in the old look, and so is the new Today (pull request 22), and Progress has the new figure on `feat/player-look`.
- Next: move these screens to the new look, with no change to how they work, plus one new detail screen. The table says what each must match; picture 4 and 5 are "Full Body Details" and "One Step Closer", 1 is "Core Endurance", 3 is "My Progress". Files that should need work: `Train.tsx`, `Today.tsx`, `Lift.tsx`, `Builder.tsx`, `body.css` and the new screen.
- Lit muscles come from the exercises' own muscle groups; a workout that names none shows the plain figure. Weights, sets and reps are what Earl wrote, and nothing changes them by itself.
- Eat stays as it is: it waits for Earl's food targets, budget and foods to avoid.

| Screen, address | Now | Match for the look | Match for what it holds |
|---|---|---|---|
| Train, `#/body/train` | Plain list with Start and Edit | Light: "One Step Closer To Your Goal", with pill filters and tall cards: the figure on the left with the worked muscles lit; an orange muscle tag, the name and "30 Minutes" on the right. Dark: "Core Endurance Hold", the figure on top of the card, then the name, the time, and Details beside an orange Start | Every saved workout with its real total time and days, New workout, runs, earlier sessions |
| Workout detail, new | Does not exist; Edit opens the builder | Light: "Full Body Details", the figure large on top and a frosted sheet below with the name, the time, Start and a second button. Dark: "Core Endurance", three large numbers split by thin lines, then the muscles, then Start | Sets, time and exercises as the three numbers. Its muscles, its exercises, Start, Edit |
| Set by set, `#/body/train/<id>` | One exercise, set chips, steppers, rest | "Full Body Details" with a row of small muscle pictures over an orange progress line and three round buttons | [lift-dark](looks/run-lift/shots/lift-dark.png), [lift-light](looks/run-lift/shots/lift-light.png). The row of numbers 1, 2, 3 becomes the small pictures, the line is sets done, and the round buttons can be less rest, done, more rest |
| Finish, after the last set | Ring, effort, next | "My Progress", for its thick orange arc and white cards | [finish-dark](looks/run-lift/shots/finish-dark.png), [finish-light](looks/run-lift/shots/finish-light.png) |
| Today, `#/body` | Week strip, Start first, day in rows | "My Progress", for the week as tall pills with today in orange, and the plan cards of "One Step Closer" for the next workout | [today-dark](looks/run-lift/shots/today-dark.png), [today-light](looks/run-lift/shots/today-light.png), without the race and readiness boxes |
| Builder, `#/body/workout/<id>` | Works | The same tokens and cards; no picture shows it | [builder-dark](looks/run-lift/shots/builder-dark.png), [builder-light](looks/run-lift/shots/builder-light.png) |

**Rhythm**
- Files: `src/regions/rhythm/**`, `tests/e2e/rhythm.spec.ts`, `tests/unit/rhythm.test.ts`.
- Match: [the four Rhythm drawings](looks/rhythm-focus/shots). Earl: "Build it exactly like that". The Grit screenshots show the idea only; never its colours, name or art.
- Next: step 2 in [build.md](looks/rhythm-focus/build.md), which has every measurement.

### Wave 2

**Focus**
- Files: `src/regions/focus/**`, `tests/e2e/focus*.spec.ts`, `tests/unit/focus*.test.ts`.
- Match: [the three Focus drawings](looks/rhythm-focus/shots).
- Next: step 4 in [build.md](looks/rhythm-focus/build.md), after its step 3. The thesis row shows from untouched sample records only: "As sample data or real? If sample yes for real no".

**Pulse**
- Files: `src/regions/pulse/**`, `tests/e2e/pulse.spec.ts`, `tests/unit/pulse.test.ts`.
- Match: no drawing of its own. The studio look: picture 5 for the page, the "My Progress" screen in picture 3 for its cards and the week as tall pills.
- Next: sleep as the one large number with its bar, the mission, today's rail, usual meals. Keep every function it has.

**Notes**
- Files: `src/regions/notes/**`, `tests/e2e/notes.spec.ts`, `tests/unit/notes.test.ts`.
- Match: the studio look, pictures 3 and 5 in light, 1 and 2 in dark.
- Next: capture first, then the list. "New note" is too large beside the other buttons. Keep Earl's own words apart from added ones.

### Wave 3

**Mind**
- Files: `src/regions/mind/**`, `tests/e2e/mind.spec.ts`, `tests/unit/mind*.test.ts`.
- Match: the studio look for the page. Earl on the map: "the mindmap should look like mindcorpus or obsidian", and later that MindCorpus is no longer a reference; the 3D brain stays as the second view. Area colours stay here, because they tell pillars apart.
- Next: fewer stacked rows of pills above the map, so that the map is seen first at 390 px.

**Network**
- Files: `src/regions/network/**`, `tests/e2e/network.spec.ts`, `tests/unit/network.test.ts`.
- Match: the studio look. Ring colours stay.
- Next: the page in the new spacing; the known gaps are in docs/CURRENT.md.

**Core, sign-in and setup**
- Files: `src/regions/core-hub/**`, `src/setup/**`, `src/session.ts`, `signin.html`, `tests/e2e/{core-hub,account,session}.spec.ts`, `tests/unit/{core-hub,copies,owner}.test.ts`.
- Match: the studio look; frosted sheets as in pictures 4 and 5.
- Next: the pages in the new spacing. Don't touch what the sign-in does.

## Earl's requirements, in Earl's words

- The look: "Use a more photorealistic anatomy natural and realistic. More formal and modern." "I want it to be exactly like this." "I want palantir/anduril design langiage mixed with Apple HIG" "Run impeccable and hallmark to fix design tokens now"
- "For the workout app and the launcher theme i want this exact look and feel of UI/UX"
- Workouts: "I dont need the prebuilt workout plan now, i can kust manually customize each and list which workout and how reps and sets i should do and set my rest time and it calculates my total workout time for that session."
- Habits and tasks: "Use this as reference for the focus and rhythm region" and "Build it exactly like that"
- Merging: "also merge to main when each functionalities are finished"
- Writers: "Make sure to use sonnet 5.6 high reasoning writer instead of opus"
- Sample data: "Retain the sample data for now"
- Cloudflare's own sign-in: "Dont bother with the cloudflare sign in anywmore because we alrwady have a memoria setup + login system". Change nothing in its settings and don't raise it.
- Spending: "Stop and prepare handoff when you reach your 150$ or daily free promotional credit usage". Also stop at 95 percent of the account's usage, with everything pushed and this file updated.
- Everything on screen: neat and clean, few words, no technical details.

More decisions are in "Settled by Earl" in [PLAN.md](PLAN.md).

## Limits

- The pictures are other designers' work. Match the feel, light, layout and spacing. Don't copy their images, names, slogans or exact screens, and use no photo of a real person.
- No heart rate, blood pressure, calories burned, ratings or AI claims.
- Text on orange is near black: white on it is only about 2.5 to 1.
- Ask Earl first before anything paid, a new program on the PC, a public post, or a message to someone else.
- No personal data in Git. `Plan/` never enters Git.

## Waiting for Earl

- A yes to pictures of the new Home and profile.
- Making the Memoria account at the live address, soon: until then the first person who gets that far could make it.
- Food targets, budget and foods to avoid, for Eat and Cook.
- Trying it on a real iPhone. Nothing has been tried on one.

## Known problems

- The app icons in PNG still show the old colours; only `mark.svg` is new. No tool on the laptop turns it into PNG yet.
- The prepared profile (`PROFILE_DRAFT`) was never set, and its file wasn't found. The setup works without it.
- A full browser run takes long on the laptop. Run a few files at a time.
- On the laptop, "the add button captures a note from any screen" (`tests/e2e`) fails at every size, with or without these changes; it passes in CI. The likely fix is `background: transparent; border: 0` on `.toast button` in `src/styles/shell.css`. The 3D tests fail there under load and pass with `--workers=2`.
- A planned run shows its distance and start time, not how long it takes: no duration is saved with it. Only the next session on Today has Change; the others are changed from Train.
- The rest are under "Known gaps" in [CURRENT.md](CURRENT.md).
