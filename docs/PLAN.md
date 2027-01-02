# Plan

**Goal:** Memoria is Earl's second brain and daily cockpit on iPhone, iPad and PC. Opening it shows within seconds what matters today, and one tap acts on it.

This file holds the order of work and what done means. [CURRENT.md](CURRENT.md) holds the state of each branch, and [SPEC.md](../SPEC.md) how the app works.

## Order

| Stage | State | Done when |
|---|---|---|
| 1. Launcher | Built with sample data and merged, with redesign round two for everything but Body. Hosting on Cloudflare is being set up | Every task under "Tasks now" is done |
| 2. Hardening | Not started | Every check in SPEC.md passes in CI. It installs and opens offline on Earl's iPhone, and an update never loses data. Saved data survives a schema change and can be exported and restored. A security review of headers, storage and dependencies has no open finding |
| 3. Brain | On the PC it is Astral Cortex, a repository of its own. Memoria only shows it and passes Earl's yes or no | Memoria speaks the frozen contract with Cortex (task 16) |

## Settled by Earl

| Date | Decision |
|---|---|
| 2026-12-25 | The name is Memoria on phone and PC |
| 2026-12-25 | It works without AI; AI only adds to it. AI tools may read, suggest links and add notes, never edit or delete |
| 2026-12-26 | On iPhone it stays a web app for now |
| 2026-12-26 | The [first redesign](looks/home-pulse/decisions.md) is approved, with shadcn/ui under the shared controls |
| 2026-12-26 | Look: "a video game dashboard but a blend of professionalism". Mobile first |
| 2026-12-26 | Home is a dashboard: the profile and general information about every area. Pressing a box opens its place, with no "Open in Pulse" button |
| 2026-12-26 | Body's Today screen is "Day as a timeline" |
| 2026-12-26 | Runs are a log: read by AI from Runna or Strava screenshots, or typed in |
| 2026-12-26 | Mind map: "the mindmap should look like mindcorpus or obsidian". Then: "Keep the 3D brain in Mind too, as a second view next to the new Obsidian-style graph, instead of removing it." |
| 2026-12-26 | The thesis stays out of the app for now. What is saved is kept |
| 2026-12-26 | One exception: Focus shows the RCA Thesis row from the made-up sample records only. "If sample yes for real no": a thesis record Earl made or changed stays hidden and saved, and the rest of the app keeps hiding the thesis |
| 2026-12-26 | Everything on screen is neat and clean, in few words, with no technical details |
| 2026-12-26 | MindCorpus is not a reference for anything in Memoria. Look at better apps and open-source alternatives instead, and mind their licenses |
| 2026-12-26 | Memoria is hosted on Cloudflare behind a private sign-in, built and deployed from `main` automatically. This replaces serving it from the laptop |
| 2026-12-26 | Its own sign-in page with a username and password, and a guided first-time setup with a walkthrough and a profile that is already filled in. No more work on Cloudflare's own sign-in, because Memoria has its own; its settings stay as they are |
| 2026-12-26 | The Body specification change is accepted ([spec-change.md](looks/body/spec-change.md)); reading screenshots still waits for a server |
| 2026-12-26 | Body takes the look of the [run and lift drawings](looks/run-lift/spec-change.md) ("Build as drawn"), with the timeline lower on Today. Workouts are written by hand, with a total time: "I dont need the prebuilt workout plan now". Automatic plans are parked |
| 2026-12-26 | Rhythm and Focus become rows that fill, with a week strip, a ring sheet and statistics, after the habit app Grit and in the studio look: "Build it exactly like that". [Change and drawings](looks/rhythm-focus/spec-change.md) |
| 2026-12-26 | Saved data moves to the browser's database, and each piece of text says whether it is Earl's, an AI's or someone else's |
| 2026-12-26 | Devices share their data: "Fix the biggest gap, I want them to all sync and share data right now". People stay on each device for now, after Earl's own system design. Rules: SPEC.md, "Sync" |
| 2026-12-26 | The profile has a photo, nickname and a bar for the share of life lived. Neat, few words, no technical details, and no thesis there for now ([direction.md](looks/player/direction.md)). The game-style look first chosen with it, with an avatar and floating 3D pieces, was dropped the same day |
| 2026-12-26 | The whole app gets a formal, modern look: "Use a more photorealistic anatomy natural and realistic. More formal and modern", "palantir/anduril design langiage mixed with Apple HIG", and, with six pictures, "For the workout app and the launcher theme i want this exact look and feel of UI/UX". Rules: [studio/direction.md](looks/studio/direction.md) |
| 2026-12-27 | "setup cloudflare workers ai", "no ai organising of notes", "make sure that the notes, brain, is all working". So AI turns speech into words and helps find notes; it never files, tags, links, summarises or changes one |
| 2026-12-27 | The brain and notes come first, and no AI organises notes: they organise themselves by plain rules, and Earl decides |
| 2026-12-27 | No sample data in the app: it starts like a newly downloaded one. "make sure to reset and strip the app clean so that it will be started from scratch and set up like how a new app is downloaded and everything". This ends the earlier "Retain the sample data for now". What people have already saved is kept |
| 2026-12-27 | Four parts, each its own repository under `D:\Documents\Projects\Astral`: Memoria, Cortex, Router and Bridge. Heavy memory work on the PC is Cortex's and is not built again in Memoria's server |
| 2026-12-27 | Order: finish the launcher's checks, then sync between devices, then the connection to Cortex |
| 2026-12-28 | Automatic sync has a switch, and is off on each device until it is turned on there: "i want a button to turn on automatic syncing on and off. Just like how apple photos do it" |
| 2026-12-28 | The whole app gets the glass look over a real photograph, from the theme's tokens, keeping the orange: "i want this to be applied to the entire memoria", "use real assets as much as possible, like a real mountain in the backgrond". Rules: [glass/direction.md](looks/glass/direction.md) |
| 2027-01-01 | It is one Mind: "Dont separate the whats on my pc, and on my phone. Its all in one database, my phone just happened to see the indexed and lightweight files" |
| 2027-01-02 | Mind on the phone looks and works like the desktop app, and notes get no Delete button: "Dont add delete button, make the “mind” region in the phone exactly how the desktop app look like and how it works" |
| 2027-01-02 | Memoria becomes a launcher: "separate the different region of the memoria app into standalone apps that you can press. Basically turning Memoria into a launcher". It goes live before the new workouts |
| 2027-01-02 | Workouts: "every workout i can input. Basically strava but for running and lifting for now", with real exercises from an open database and a simpler screen in the look of a picture Earl sent ([HANDOFF.md](HANDOFF.md), first section) |
| 2027-01-02 | Notes is a diary: "apply this exact design with an animated and smooth diary page flipping that shows past and current entries" ([HANDOFF.md](HANDOFF.md), first section) |

## Tasks now

Numbers are not reused. Task 1, finding notes again, task 2, the shell and Home dashboard, and task 3, the shared components and every area but Body, are merged. Task 6, serving from the laptop, is no longer needed.

| # | Task | Status and branch | Done when | Waits for Earl |
|---|---|---|---|---|
| 4 | Independent design audit with `impeccable` and `hallmark` | In progress, no branch: it only reports. Not published in the repository yet | A baseline of `main` and a report on tasks 2 and 3, each finding fixed or answered | Nothing |
| 5 | Body: Eat, Cook | Built (`feat/body-eat`): both steps in one branch, because Cook reads what Eat saves | Steps 3 and 4 in [spec-change.md](looks/body/spec-change.md), in the studio look, all checks green | Trying it on the live address, and typing targets, budget and foods to avoid there |
| 7 | Try it on a real iPhone and iPad | Ready: the address is live | Each item under "Not verified" in CURRENT.md is tried and written down | Trying it |
| 8 | Lessons from other second brain apps | Merged: sign-in and updates, storage, whose words, copies, fast capture, one search. Built: linked topics (topic pages, other names for a topic, suggested links and mentions not linked yet). Not started: one old note a day on Home with "Add a thought", "Not today" and "Don't show again", agreed with whoever owns Home. AI tools never get `note.undoCapture` | Each is merged and in SPEC.md | Nothing |
| 9 | The studio look on Home, the profile and Body's figure ([direction](looks/studio/direction.md)) | In progress, `feat/player-look` (cloud), built on task 12 | Both screens and the figure follow the direction on phone and PC, light and dark, in the checks' three sizes | A look at pictures before it goes live |
| 10 | Own sign-in and first-time setup | Built and merged (pull request 11), then one journey with email codes and the PC first (`feat/first-run`). For codes, `MEMORIA_EMAIL_FROM` is set on the Worker as a secret. In order: set `PROFILE_DRAFT` on the Worker, Earl does the setup, delete `PROFILE_DRAFT`. Until the account exists, whoever opens the live address first could make it, so the setup should not wait long. Earl decided on 2026-12-26 not to spend more on Cloudflare's own sign-in: leave its settings as they are | Earl has made the account on the live address | Making the account |
| 11 | Body: your own workouts | The three steps are built: the workout builder with its total time, the set-by-set session with the finish screen, and the new Today. Next they take Earl's new look, once its tokens and body figure are on `main`; the section in CURRENT.md says how | Part 1 of the [change](looks/run-lift/spec-change.md), one pull request for each step | Nothing |
| 12 | Design tokens and shared components for the studio look | In progress, `feat/design-tokens` (cloud) | Every token follows the direction, contrast is computed for light and dark, findings of the `impeccable` and `hallmark` audits are fixed or answered, and every area still passes its checks | A look at pictures before it goes live |
| 13 | Rhythm and Focus as rows that fill | Built: Rhythm (pull request 24) and Focus (`feat/focus-rows`), steps 1 to 4 in [build.md](looks/rhythm-focus/build.md) | Each screen matches its [drawing](looks/rhythm-focus/shots/) in light and dark, and its checks are green | Trying both on the live address |
| 14 | Voice to words by Workers AI (SPEC.md, "AI") | Built (`feat/voice-to-words`). Search by meaning is not started | A mixed English and Tagalog recording on the live address gets its words | Trying it on the live address |
| 15 | Sync between the iPhone, iPad and PC | Built (`feat/device-sync`) | SPEC.md, "Sync", works on two devices, offline edits and clashes included | Trying it on the real devices |
| 16 | The connection to Astral Cortex | Not started. Contract 1.2.1 settles how the desktop app talks to Cortex and how Earl approves or rejects a proposal; its live events need a change in Cortex first ([DESKTOP.md](DESKTOP.md)) | Memoria's types match the contract, and the web app is no larger for it | Nothing |
| 17 | The glass look on every screen ([direction](looks/glass/direction.md)) | Built (`feat/glass-look`) | Every area is on the photograph and the glass, Body matches its drawing, light and dark, in the checks' three sizes | Trying it on the live address |
| 18 | Memoria as a launcher of apps | Built (`feat/app-launcher`, pull request 76) | Memoria opens on app icons, each region is an app with its own navigation and a way back, old addresses still open, and it is still one install, one sign-in and one database | Trying it on a real iPhone |
| 19 | Log any run or lift | Built (`feat/any-workout`, pull request 78), after task 18 | Any exercise of an open library, or one of your own, can be logged for lifting, and any run; the screen is simpler and follows Earl's picture; the library's licence is met | Trying a run on a real iPhone. Linking Strava is an idea for Earl, not started |
| 20 | Notes as a diary | Built (`feat/notes-diary`, pull request 77), on top of task 18 | The cover and the pages follow Earl's picture in light and dark; a page follows the finger both ways, between past and current entries, with buttons, keys and a calm version; everything Notes did is still within reach; no note changes by being opened | A look at pictures before it goes live |

## Later

Known gaps in CURRENT.md are fixed with the area they belong to, or alone when Earl asks. Everything below needs an accepted specification first.

- **Reading run screenshots with AI.** It needs server code, which no accepted specification covers yet. The proposal uses Cloudflare.
- **Adding and editing a person** in Network. Home's profile card needs it to show real details.
- **Backend** (Phase 1 in SPEC.md): remote MCP.
- **Brain, first slice:** a read-only search of Earl's notes that shows Earl's own words first. It is a proposal in the private `Plan/` folder.
