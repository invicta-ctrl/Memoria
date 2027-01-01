# Memoria Phase 0 specification

Phase 0 is the launcher: a complete, installable frontend. Its server parts are the owner's sign-in and profile, the shared copy that keeps the owner's devices the same ("Sync"), and turning a recording into words ([AI](#ai)). All state goes through one asynchronous `DataAdapter`, backed by the browser's storage, which starts empty. Phase 1 adds the rest of a Cloudflare backend under the same screens.

## Scope

In Phase 0: the shell with its Home overview, seven regions and the Core sheet, a PWA that opens offline, the owner's sign-in with a first-time setup, and hosting on Cloudflare Workers.

Not in Phase 0: more than one account, any AI beyond what [AI](#ai) says, and real devices or vault access. Cloudflare deploys every push to `main`.

## Slices

| Slice | Content | State |
|---|---|---|
| S0.1 | Shell, design tokens, contracts, data layer, Neural Bus, PWA, checks | Built |
| S0.2 | Pulse, Notes, Rhythm, Focus | Built |
| S0.3 | Body: Train, Fuel, 3D Body | Built. The 3D figure is a placeholder; no model files yet |
| S0.4 | Network, Mind, the full Core sheet | Built. Devices, storage and telemetry in Core are empty until something real fills them |

Every slice of Phase 0 is built; [docs/CURRENT.md](docs/CURRENT.md) says what is merged, what is verified and what is not. The look follows the approved [redesign decisions](docs/looks/home-pulse/decisions.md).

## Regions

`src/core/regions.manifest.ts` is the only registry. Screens show the action name only, with no biological subtitle. Each region has one hero: its key number or action, the biggest thing on the screen.

| Id | Name | Hero | What it holds |
|---|---|---|---|
| `pulse` | Pulse | Hours slept, against the 6.5 h gate that narrows the screen | Current mission, a Today rail in time order whose rows each go to their place (a due session has Log beside it), fuel with one-tap usual meals, open loops grouped by due date with swipe to Done (a task row opens its task), 14-day strips that go to Rhythm. `#/pulse/sleep` opens the sleep form. Three columns on wide screens |
| `mind` | Mind | Node count, region hubs left out | Two views of the same nodes: by default a linked-notes graph on a 2D canvas, laid out by its links (pan, zoom, full screen, chips that hide a pillar or the tags, one node with only its links, and a Show suggestions switch, off at first, that draws the names notes use without a link as dashed lines that count as nothing), and at `#/mind/brain` the 3D brainfield in three quality tiers with a 2D canvas fallback and a pillar cluster view. The brain draws every record in its own place by how it stands, with a legend of counts and a switch for an AI's words (see [The brain's places](#the-brains-places)). Topics and linked projects are nodes of their own kinds. A No links yet button shows the notes that nothing is linked to. Then a search that looks inside notes and finds a topic by any of its names, and Open Loops, Treemap and Days lenses. A picked dot, pillar or tag brings its rows into view, topics, people and tasks open their own screen, and nothing is drawn while the drawing cannot be seen |
| `notes` | Notes | Number of notes, with New note | Text and voice capture, live `#tag`, `[[link]]` and `@handle` parsing, a note that opens on your own words with a machine's version marked apart, added thoughts, search with own words first, related notes. Stopping a recording saves it, closing the sheet keeps it unsaved and only Discard throws it away; its words arrive by themselves ([AI](#ai)), and it plays from the note. `#/notes/voice` opens voice capture without asking for the microphone before a press. A note lists what it is joined to, draws it as a small still map, and offers suggested links below the box for a new thought, which stays in view only while in use. Beside the list, All, Topics, People and Dates (`#/notes/topics`, `/people`, `/dates`) with their counts, and No links yet. A thing's page is `#/notes/topic/<id>`, or `tag:`, `person:` or `project:` and its id: its notes by date, newest first, then Also mention it. See "Topics and suggested links" |
| `body` | Body | Today: kcal and protein left, and sessions done this week. Eat: calories left | Today (the week as tall pills, today in orange, with a tick for done, a ring for still to do and "rest" on an empty day; today's sessions with how many are done, the next one with Start and Change and the others as rows that open it or what was logged; "A rest day." with a way to start a workout; then kcal and protein left, opening Eat; then Your day, what was logged and what is still planned in time order, with Log food and Add a run; with no workout and no plan, one line and New workout), Train (pill filters by the groups the workouts really have, then a card for each saved workout and weekly run with its worked muscles, time, days, Start and Change for this week; New workout; what is still open; runs typed in at `#/body/run`; earlier workouts to change or delete at `#/body/session/<id>`; runs and BJJ of the weekly plan under Also every week), a workout's detail at `#/body/workout/<id>/details` (figure front or back, sets, minutes, exercises, muscles, the exercise list, Start and Edit), the builder at `#/body/workout/new` and `#/body/workout/<id>` (name, total time, one rest for all, exercises with sets, reps or seconds, weight and rest, days of the week; the tabs are hidden, and an unsaved workout is kept as a draft), a lift set by set at `#/body/train/<split or workout id>` (see below), the logger for a run or a BJJ class (heat adjust for a run), Eat at `#/body/fuel` (what is left of the person's own targets, Log, the usual meal in one tap, meals by time of day, water), logging at `#/body/fuel/log/<meal>` (search, several foods typed or dictated at once, or only the numbers) and changing at `#/body/meal/<id>`, Cook at `#/body/cook` and one dish at `#/body/cook/<recipe>`, Kitchen at `#/body/kitchen` (to buy, at home, what was paid), What I've learned at `#/body/learned` (see [Food](#food)), Progress at `#/body/3d` (muscle heatmap, week scrubber, neglected alerts, monthly shape, muscle XP). Memoria changes no weight, set or rep by itself. A split row made by saving a workout keeps that day as `since` and counts as planned only from then on. The week is worked out in `src/regions/body/plan.ts`, which also keeps the parked planning rules, and the time estimate in `src/core/workouts.ts` |
| `rhythm` | Rhythm | How many of today's habits are left, the week, and a row for each habit that fills with its progress | A sheet for each habit (amount, skip, undo, last 7 days, sleep form), new, edit and archive, mental reset timer. `#/rhythm/statistics` and `#/rhythm/statistics/<habit id>` show the month, four numbers, the week and the year |
| `focus` | Focus | How many tasks due today are left, the week, and a row for each task that fills when it has an amount | Today: overdue first, then by due date, then what was finished today; a row's round button adds a step or finishes, and a finish can be undone. Then Kawing & Co.'s four places, three projects and the notes that name the next deadline. A sheet for each task (amount, move, undo, due and with; its form parks, deletes and keeps every field). `#/focus/projects` fills each project by tasks finished out of all but parked, holds the Astral pointers, and `#/focus/projects/<id>` lists one with its parked and finished ones. `#/focus/calendar` is the month grid and the day's agenda. `#/focus/statistics` and `#/focus/statistics/<project id>` show the month, four numbers (finished, on time, days in a row with something finished, overdue), the week by project and the year by month. `#/focus/new` and `#/focus/task/<id>` open the add form and the task's sheet |
| `network` | Network | Number of people | Search and the list first, then the 3D social web centered on you or a flat 2D view (Show map goes to it), bloodlines filter, person profile with the notes that name them, own and derived facts kept apart and a private badge, where anyone but the owner is edited or removed. The map draws only while it can be seen. `#/network/person/<id>` opens a profile |

**A lift, set by set.** The tabs are hidden. In order: Back, the workout's name and End; the figure with the current exercise's muscles lit; a smoked panel with one muscle picture for each exercise to jump between, a line of sets done with the elapsed time, the rest with 15 seconds less, Skip rest and 15 more, the exercise with last time's sets, its sets, weight and reps or seconds, typed or stepped, Done with that exercise's rest, and Skip this set; then what is next, openable in any order.

- The numbers start as written. What is typed for one set carries to the later sets of that exercise that are not done. The saved workout is never changed from here.
- A done set can be opened, corrected or undone, and any set skipped. A set by time has a Start that counts down, and can also just be marked done. No rest follows the last set of all, and nothing starts the next set by itself.
- Everything is a draft on the device, counted from the time of day, so a reload, another tab or a locked phone loses nothing. If the workout was edited meanwhile, done sets stay and the rest is as now written.
- One session is open at a time. Train and Today show "Continue <name>"; starting another asks first. End offers Finish (when a set is done), Discard and Keep going.
- The screen is kept awake while the session shows, where the browser allows it.
- After the last set, or Finish from End: minutes, sets and exercises, how hard it was (Easy 3, Good 5, Hard 8, Too much 10; optional), this week as done of planned (when workouts have days), weeks in a row (from 1) and the next planned session. Nothing is saved before Finish there, and it saves once, even when Finish is pressed in two tabs or the app closes while saving (a session sent again with more in it changes the saved one, as an edit does, and never takes a set from it): the sets marked done, on the day of the first of them, with the minutes from start to finish (at least 1; left open over 4 hours, to the last done set).
- Weeks in a row: Monday to Sunday. A week counts when every session planned in it but at most one was done, and at least one was. This week counts as soon as it does and does not end the run before it is over. A past week is judged by today's split, for the rows that existed then.

Home (`#/`) is a dashboard, and every box on it goes straight to its place. In order: your portrait and name (the way into the profile) with Search and Core; a two-line greeting; today's workout with the figure, its time and Start (the next one not done, otherwise "Done for today" or "Rest day"); day streak, tasks due soon and this week's workouts; the current mission, with Mark done and Undo; what comes next, with Log and Mark done beside each row; and one small card for each area with its name and one line. From 1100 px the workout card stands tall on the left with the whole figure and its set counts. A task row opens that task, and a task finished here can be taken back with Undo until Home is left; the habit tick and Mind memory it made stay. There are no levels or scores. Known limit: undoing the current mission leaves its linked Focus task finished. The profile (`#/me`) shows the picture, name and line; the figure lit by the last seven days, front or back; day streak, all workouts and notes; the life bar; Edit profile and More about you.

The Core sheet (an icon button at the top right on phones, a row under More and in the sidebar) leads with what agents may do and the agent read and write switches, then appearance with a switch for solid surfaces instead of glass, and the Update button when a new version is waiting. There is no button that wipes everything. After them come device heartbeats, vault, inbox and drive metadata, telemetry and the agent audit log. Devices, storage and telemetry stay empty until something real fills them, and the agent switches take effect only once agents can connect. "Your data" also opens "Replaced copies": what this device set aside when it was replaced, to read, copy, put back or dismiss, with an Undo. A copy from before an update shows what it held then, the old sample included; restoring it runs the update again, so the screen says that the sample and edits to it stay out. Any whole copy can be saved as a file.

## Sign-in and setup

One person owns a Memoria. `worker/index.ts` sees every request first (`run_worker_first`). Without a session it serves only `/signin`, the files that page names, the manifest and the icons; a page is sent to `/signin`, and anything else gets 401, so a service worker can never save the sign-in page as the app. `/api/*` and `/mcp` are answered by the Worker, never with the app page.

| Route | What it does |
|---|---|
| `GET /api/account` | Whether there is an owner, whether this device is signed in, the salt, whether email works here, and whether a PC is ready (it has turned sync on, or the Windows app has said it is on) |
| `POST /api/email/code` | Sends a six-digit code to create, sign in, recover or add an address. For signing in and recovering, the answer is the same whosever address it is |
| `POST /api/email/verify` | Changes a code for a new account into a ticket |
| `POST /api/account` | Creates the owner, once, with that ticket, or with a username where email is off or the claim of an erased Memoria comes with it. Answers with the recovery code |
| `HEAD /api/session` | 200 while this device is signed in, else 401 |
| `POST /api/session`, `DELETE /api/session` | Signs in, with the passphrase or an emailed code, and out |
| `POST /api/recover` | A new passphrase with the recovery code or an emailed code. Signs every device out and replaces the recovery code |
| `POST /api/reset` | Erases the account and everything on the server, for the passphrase, and leaves the claim |
| `POST /api/links`, `GET /api/links/<id>` | A signed-in owner's code for a phone, and whether it was used. `POST /api/session` takes it |
| `GET /api/devices`, `DELETE /api/devices/<id>` | The signed-in devices, and the end of one |
| `POST /api/hubs/self` | A hub for the owner's own session on the PC, without a code. Native code only |
| `PUT /api/recovery` | A signed-in owner's new recovery code, for the passphrase. The old code stops working; nothing is signed out |
| `PUT /api/email` | Adds or changes the address: needs a code sent to the new one and the passphrase, tells the old one, and answers whether that worked |
| `GET /api/profile`, `PUT /api/profile` | The owner's profile and whether it has been checked |
| `POST /api/transcribe` | A recording in, its words out. See [AI](#ai) |

- **Storage:** one SQLite Durable Object (`OwnerObject`, free plan) holds the account, sessions, wrong tries and the profile. The rules are in `worker/owner.ts`, without a clock or a network, so they are unit tested.
- **Passphrase** (the password of older accounts): the browser runs PBKDF2-SHA256 with 600,000 rounds and sends the result; the server stores only a SHA-256 of that. The passphrase never leaves the device. The slow part is in the browser because the free plan gives a Worker 10 ms.
- **Session:** a random token in a `__Host-` cookie (HttpOnly, Secure, SameSite=Lax), stored as a hash, for 30 days on each device. The Windows app gets the token in the answer instead, when it says `X-Memoria-Client: desktop` and comes from no origin or from `http://tauri.localhost`; it sends it back as a Bearer token, which no other origin may use.
- **Wrong tries:** 5 in 15 minutes from one address, 60 an hour from everywhere; then every new sign-in waits, the right passphrase included, so 60 wrong tries in an hour from anywhere hold the owner up too. Devices that are signed in are not affected. Wrong codes count as wrong tries. Writes from another site are refused by their `Origin`.
- **Codes** (`worker/codes.ts`, `worker/email.ts`; limits in `src/core/account-api.ts`): Resend over HTTP, with the secrets `RESEND_API_KEY` and `MEMORIA_EMAIL_FROM`. Kept only as a hash, for 10 minutes, one use, five tries. A new one after 60 seconds, at most 20 a day and 6 a day from one network; one that the email service did not take is given back to whoever has the claim or is signed in. At most 90 emails a day and 2,800 a month in all, under the free plan. After 10 wrong sign-in or recovery codes in a day, each compared with a code that was waiting for that address, no more are looked at or sent until the next, and the owner is told by email once. A write goes on, its notices included, when the client drops the connection. So a stranger who knows the address can stop codes for a day; the passphrase and the recovery code still work. Mock mode, with the fixed code of the tests, needs `MEMORIA_EMAIL_MODE=mock`, no key and a local address, so it can never be on where Memoria is live.
- **First-time setup:** whoever opens a Memoria that never had an owner first becomes the owner, so it must stay behind another lock (Cloudflare Access) until then. It closes once an owner exists.
- **Starting over** ([link.md](docs/sync/link.md)): "Erase everything and start over" in Core asks for the passphrase, offers a copy, and asks once more. The server is emptied in one transaction and keeps only the hash of the **claim**, 32 letters without which nobody can make the next account. The page makes the claim and keeps it before it asks, shows it, and goes on into setup with it. Wrong claims are counted like wrong sign-ins, on their own, but a right one never waits, so nobody can hold the owner out. A lost one is replaced with the Worker secret `MEMORIA_CLAIM`. A device that still holds the erased account sends nothing of it, says so on every screen, and asks in Core.
- **Linking a phone:** a code from the PC (Core, or Astral Brain) works once, for 5 minutes, and signs the phone in fully with sync on. The phone scans it (`src/setup/Scan.tsx`, jsQR, loaded on that screen alone; the picture never leaves the device) or the person types it. An address opened by the phone's own camera is used only on a press, since it opens the browser and not the installed app. Core lists the signed-in devices, each with Remove.
- **One journey** (`src/setup`), one progress bar. Welcome has "Get Started" and "I Already Have an Account". On a phone or tablet the first way on is "Set Up Memoria" while there is no account, and after that "Scan the code on your PC", beside "Type the code". Get Started: email, code, passphrase, the recovery code (shown once), name with an optional birth date and photo, and "This device is linked" with "Turn on sync" or "Not now". Nothing syncs without that press. Signing in takes the address or the older username. Where email is off, or after "Go on without email" with a claim code, a username stands for the address, there is no emailed code, and there is one screen less. A prepared profile adds the check of its facts. `#/setup/profile` opens the profile alone, from the Core sheet. An older account adds an address in Core, under Account, and a new recovery code is made there too.
- **Profile** (`src/core/profile.ts`): nickname, picture (a square JPEG of 384 px as a `data:` address), birth date, groups and facts `{ "text": "...", "guess": true }`. A fact is a guess unless it says `false`. A prepared one comes from the Worker secret `PROFILE_DRAFT` until the owner has saved a profile; it never enters Git or the build. Once checked, it becomes the `is_self` person on each device, with `picture` and `birthDate`; what is still a guess is stored as a derived fact.
- **Offline:** the saved app opens without a connection, also when the session has ended meanwhile. After signing out it does not. Signing out leaves the data on the device.
- **Older releases:** a browser that has never signed in gets a `/sw.js` that removes the old service worker and its caches, since that one would never show the sign-in.

## Sync

Earl's word of 2026-12-26: "I want them to all sync and share data right now". Every device keeps a whole copy and works offline. Where automatic sync is on, it trades changes with one shared copy on the server.

- **Where:** the `OwnerObject` that already holds the account gets a table of rows, the same rows as the browser's database: list, position, value. Not D1, which has the same free limits (100,000 rows written and 5 million read a day, 5 GB): the object needs no new Cloudflare resource, takes changes strictly one at a time, and can tell the other devices at once over a WebSocket that sleeps for free. The rules are in `worker/sync.ts`, unit tested without Cloudflare.
- **One order.** Every changed row gets the next number. A device sends its changes together with the number it has seen. If another device was first, nothing is taken: the device gets what it missed, runs its own unsent commands again on top, and sends the result. So totals, ticks and limits are worked out on everything, and the server never merges.
- **Waiting changes** are the commands themselves, kept with the data in the same save. Each has a number per device, and the server remembers the last one it took, so an answer that got lost never doubles an entry. A command's shape may only grow, because an old one may wait on a device through an update.
- **Clashes:**
  - Changes to different records, or to different fields of a task or the settings, all stay. Notes and thoughts only ever add up.
  - The same field changed in two places: the later change wins.
  - A deletion wins over a change made elsewhere, and does not come back. A thought added to a note that was taken back becomes a note of its own.
  - A fifth active Kawing task is kept as parked. An exercise that a waiting workout needs is put back.
  - A change that loses is copied aside on its device, never dropped without a trace.
- **First time on a device:** its data is copied aside first. An empty server takes everything. Otherwise the device takes the shared copy and adds what is its own: entries made by a person, found by comparing with a blank start. So nothing is lost or doubled, and joining never deletes anything from the shared copy.
- **A restore** changes this device only and turns its sync off, which the screen says; one that fails leaves sync as it was. Undoing a restore brings the data back and leaves sync off, which the screen says: joining the others again is the person's choice. Turning it on again joins as for the first time. No device can empty the shared copy.
- **Versions:** the shared copy has the version of the saved data. An older app neither reads nor writes a newer one: it keeps saving on the device and asks for the update. The first updated device upgrades the shared copy. Where that takes something out, it first keeps the copy as it was, under "Replaced copies"; if it cannot, it leaves the shared copy alone.
- **People travel, once switched on.** Earl, 2026-12-30: "take inspiration and integrate it to ours, also include real notes and people lists". People, and links from notes to them, go to his other devices and to a hub, never with a key in them, and never the owner's own card, which follows through the profile's route. It is built and switched **off** (`travel.people` in `src/core/shared.ts`); until he says yes for his real data, people stay on each device. The rules and the steps to switch it on: [docs/sync/step-3-people.md](docs/sync/step-3-people.md).
- **Stays on the device:** people and links to them (while that switch is off), and the part of Mind's map that is made from notes, which each device makes again for itself (`isLocal` in `src/core/shared.ts`, checked by the server too); the sound of recordings; unsent words and a workout still open; and the choice to sync. The owner's own profile already follows through its own route. There are no body photos in the app.
- **What a hub gets** (`KNOWLEDGE_FIELDS` and `knowledgeOf` in `src/core/shared.ts`, enforced in `worker/sync.ts`). Every session today is a phone's, a tablet's or a computer's and takes everything, as before. A hub takes and writes only knowledge: notes, topics (the hub's tags), links between notes, topics and tags, "Not related" (a person's lasting no to a pair), and the devices' heartbeats. Every other list, one added later included, is pocket. A hub is shown no reason of a link (it can name a project or a person) and no field not named there; it cannot remove or write over a row it cannot see, send in parts, change the copy's version, start a copy or count as the PC. The server decides what a session is, never the request. **No hub can sign in yet:** a session carries nothing that could tell one apart.
- **A record from the PC's Cortex** that may not leave the PC (not the owner's or an AI's, private, redacted, or about a person) is left out of a push and counted in the answer; the rest of the push is taken.
- **When:** just after a change, on opening, on return, on reconnecting, and when the server says that another device saved. Without that connection, every 30 seconds while the app is open.
- **Limits:** the object stops taking changes for the day before the free limit is reached, because past it the sign-in would stop too. One record may be up to 1.5 MB; a larger one is held back on its own device, by name in Core, while everything else goes on, and goes by itself once it is smaller. It is never taken for deleted. A push of more than 12,000 records can never fit one day, so it is not sent and Core says "Too much here to sync".
- **A record that will not go or cannot be read** (`src/core/sync.ts`). A record the server refuses is tried once a round; after five rounds with the same content it is set aside, and everything else goes on. A record from the shared copy that this device cannot read is left as it came, what the device had stays, and it is read again once a round, five times; a later version of it takes its place. Being offline, a server error, a rate limit or an ended sign-in counts as nothing. Nothing is dropped or sent in its place: Core lists each under "Not syncing yet" in plain words, with Try again and Save as a file, and a changed record starts again from none. New records here never take the place of one that could not be read.
- **Days.** A day is the date on the device's own clock when the thing was done, written by the device as `YYYY-MM-DD`; nothing saved takes its day from UTC. A change still waiting to be sent keeps that day, so that running it again after a move to another time zone does not shift it. The server's own daily limits are counted in UTC.
- **On and off:** Earl's word of 2026-12-28: "i want a button to turn on automatic syncing on and off. Just like how apple photos do it". Automatic sync is off until it is turned on in Core, on each device, signed in or not, and until then nothing is sent or asked for. Off stops both ways and keeps everything on the device; on again sends what was made meanwhile. The choice is kept on the device (`memoria:sync` is `on`, anything else is off). The connection and its rules load after the first data, never in the first load.

| Route | What it does |
|---|---|
| `POST /api/sync` | Takes a device's changes if it has seen everything, and answers with what it missed, in pages |
| `GET /api/sync/live` | A WebSocket that only says that something changed. Checks the session and the `Origin` |

## The Windows app

How it is built and released is in [docs/DESKTOP.md](docs/DESKTOP.md). The page in it cannot install an update or change Cortex by itself: Windows asks first, in a box the app writes. For a Cortex proposal the box confirms an **id**, not the proposal's text, because the Cortex contract has no way to read a proposal back. It stays so until Cortex can give it, and until then the words the page shows beside that id are not proof of what is approved.

## The PC's live status

The owner's PC says how it is, and Core shows only that. The contract is `src/core/telemetry-types.ts`, version 1.0.0.

- **The PC sends** `POST /api/desktop/telemetry` every minute and when a status changes, and its last report again every 20 seconds, which `X-Telemetry-Every: 20` says. It comes with the secret `ASTRAL_TELEMETRY_TOKEN` (32 characters or more) in `X-Telemetry-Token`, or a signed-in owner's Bearer token. At most 16 KB. Unknown fields are dropped, and text that looks like a path, an address or a key is refused.
- **The owner reads** `GET /api/telemetry` with the session. Core asks every 15 seconds while it is open, and at least every minute while it gets no answer.
- **Off** means silent for three reports, by the server's clock: 1 minute for a PC that says it reports every 20 seconds, 3 minutes for one that does not say. Shut down, asleep and without internet look the same from here. The outage log and the emails keep to 3 minutes, so a short gap fills neither.
- **Too old to know:** a device drops an answer it holds by the same limit (`pcState` in `src/regions/core-hub/logic.ts`). "Online" lasts only as long as the PC's last report does, also with this device offline or the app just back from the background; then it says "Not known" until an answer comes.
- **Kept** in the private R2 bucket as three small files under `desktop-state/`: the last report, the last 50 outages, and which emails went out. A write that another one overtook is done again on the newer state.
- **Emails:** a timer looks every 5 minutes. One email for an outage of the PC or its Bridge and one when it is over, each tried up to three times when sending fails; at least 30 minutes between outages, at most 6 a day with one place kept for the all-clear, and outage emails stay under half of the day's emails, so that sign-in codes keep theirs. They go to the secret `MEMORIA_ALERT_EMAIL`; without it nothing is sent.

## AI

Earl, 2026-12-27: "setup cloudflare workers ai", "no ai organising of notes", "make sure that the notes, brain, is all working". AI turns speech into words. It never files, tags, links, summarises or changes a note, and the app works without it.

**A voice note.** Record, stop, and it is saved: the note at once, with its sound kept on the device. Then the sound goes to `POST /api/transcribe` and the words come back.

**A sheet closed while recording** (X, swipe, Back, Escape, a tap outside) keeps what was said as the one unsaved recording, also over a reload. Opening voice again shows it with Save and Discard, and nothing else can be recorded until one of the two is pressed. Only Discard throws it away. A reload or a closed app **while the recorder is still running** loses that recording: nothing is written until it stops.

**Where the audio is kept, and how long.** On the device that recorded it and nowhere else, in that browser's IndexedDB database `memoria-recordings`: not in the saved rows, not in a copy or an export, not on a server. There is no time limit. It goes when the note is taken back with Undo, when the unsaved one is discarded, or when the browser or the person clears this site's data. There is no other way yet to delete it, and restoring a copy leaves it where it is. A device that refuses to store it holds it until the app closes. It is sent to Cloudflare to be turned into words and is not stored there. After words, silence or "could not be read" it is sent again only when "Try again" is pressed. One that got no answer, or was told full, busy, off or signed out, goes again the next time the app asks, and not a second time for the same press.

- The words are a `derived` block by `ai`, "from your voice", labelled "Made by AI from your voice". A correction is a new block by `me`; neither replaces the other, and no command changes a `me` block. A correction starts from the machine's words and cannot be saved unchanged.
- Tags, links and `@handles` in the words are read by the same plain rules as in typed text. No model reads a note for filing.
- A note without words says "Waiting for words" and why in words: Saved, Turning it into words, Waiting until you are online, Waiting until you sign in, full for today, busy, off, Nothing was heard, or could not be turned into words. It sends itself when the app opens, comes back to the front or the connection returns, one tab at a time, until it has an answer. Silence and an unreadable recording are sent again only when "Try again" is pressed. Writing the words by hand is possible throughout.
- Silence gets no words: an answer with under one second of speech, or fewer than two letters or numbers, adds nothing.
- Suggested links read only the person’s own words ([Topics and suggested links](#topics-and-suggested-links)), so a machine’s words suggest none.
- Saved data is version 10, which takes the old sample out ([Sample data](#sample-data)). Version 8 let a voice note have no words yet, and version 9 added the kitchen (what is at home, to buy and paid). Neither upgrade changes anything saved before, and a build from before them sets such data aside instead of writing over it.

**The server** (`worker/transcribe.ts`). The same sign-in and `Origin` checks as other writes, then the request goes unread to the Durable Object, which may use 30 s of CPU where a free Worker has 10 ms. It takes `audio/webm` or `audio/mp4` whose first bytes agree, at most 10 minutes and 10 MiB, and asks `@cf/openai/whisper-large-v3-turbo` to transcribe, never translate, with no language named (one sentence may mix English and Tagalog), the voice-activity filter on. Nothing is stored or logged, neither sound nor words; Cloudflare lists the model as keeping no data. The app shows the words as text only.

**Limits** (`worker/ai.ts`), our own, per UTC day, whatever the account's plan:

| Use | A day |
|---|---|
| Voice to words | 60 minutes of audio (about 2,800 of the account's 10,000 free neurons, which another app shares) |
| Living notes (not built yet) | 1,500 neurons |
| Search by meaning (not built yet) | 500 neurons |

A recording is counted before the model runs, by the claimed length or what its size shows, whichever is more, then put right to the model's own length. A model that fails counts nothing, except one that ran out of time. Answers: 429 full for today, 503 busy (both with `Retry-After`), 501 off (no model behind the binding, as in local development), 502 could not, 400, 413 or 415 refused. A client that lied about a length could pass the limit by one recording, once.

**Local development** runs Wrangler with `--local`, under which the `AI` binding has no model behind it: neither a test nor a preview reaches the real account or needs a Cloudflare sign-in. A deploy needs nothing for AI beyond the `ai` binding in `wrangler.jsonc`.

## Contracts for region writers

A region writer changes only `src/regions/<id>/**`, `tests/unit/<id>*.test.ts` and `tests/e2e/<id>*.spec.ts`, where `<id>` is `pulse`, `mind`, `notes`, `body`, `rhythm`, `focus`, `network` or `core-hub`. Everything else is shared. If something shared is missing or wrong, report it instead of editing it.

### Region component

`src/regions/<id>/index.tsx` default-exports a component that receives `RegionProps` (`src/core/regions.manifest.ts`): `{ path: string[] }`, the route after the region. `src/regions/core-hub/index.tsx` default-exports the sheet and receives `CoreSheetProps`, `{ open, onOpenChange }`. Every region loads lazily.

```tsx
import { ScreenHeader } from '../../components';
import { useAppData } from '../../core/data-context';
import type { RegionProps } from '../../core/regions.manifest';
import './notes.css';

export default function NotesRegion({ path }: RegionProps) {
  const { data, dispatch } = useAppData();
  return (
    <div className="screen">
      <ScreenHeader title="Notes" />
    </div>
  );
}
```

- Every screen of a region, unknown sub-paths included, keeps exactly one `h1` holding the region's name. The shared browser tests look for it.
- `data` is `null` until the first load.
- Links: `href(region, ...path)` and `navigate(to, { replace })` from `src/core/router.ts`. `href('focus', 'calendar')` is `#/focus/calendar`.
- When the path changes, the shell scrolls up and focuses `main`, unless the focused element is still on screen, so route-driven tabs keep keyboard focus.
- **CSS:** put it in your folder and import it from your code; it loads with the region. Prefix class names with the region id.

### Data and commands

```ts
const { data, status, dispatch, reset } = useAppData(); // src/core/data-context.tsx
const result = await dispatch({ type: 'task.add', projectId: 'kawing', title });
if (!result.ok) setError(result.error.message); // else result.id is the new record's id
useMemoryEvents(useCallback((events) => {}, [])); // new events, for live effects
```

Types are in `src/core/types.ts`. Regions never write storage. Every change is one of these commands (`src/core/commands.ts`):

| Command | Fields | Refused when |
|---|---|---|
| `priority.set` | `title`, `taskId?` | Empty title, unknown task |
| `priority.toggle` | `done` | No priority. Marking a linked priority done also completes its Focus task; undoing leaves the task done |
| `sleep.log` | `hours`, `quality`, `date?` | Hours outside 0 to 24 |
| `settings.update` | `patch` of `Settings` | Unknown theme, heat index outside 0 to 70, rest outside 5 to 3600 s, protein outside 0 to 500 g |
| `note.capture` | `text`, `source`, `derived?`, `durationSec?`, `date?` | Empty text, unless it is a recording (`voice` with `durationSec`), which starts with an empty block of the person's |
| `note.undoCapture` | `noteId` | Not the note saved last, older than two minutes, or added to since. Never offered to AI tools |
| `note.addThought` | `noteId`, `text` | Unknown note, empty text |
| `note.addWords` | `noteId`, `text`, `by` (`ai` or `me`) | Not a voice note, empty text, a second machine version. It keeps no event |
| `topic.rename`, `topic.addName` | `topicId`, `name` | Gone topic; a name that is empty, over 80 characters, holds `[ ] \|`, or belongs to another topic, a person or a project. A rename keeps the old name as another name |
| `topic.removeName` | `topicId`, `name` | Gone topic, not one of its other names. If notes still link by it, it becomes a topic again |
| `topic.merge` | `topicId`, `intoId` | A gone topic, or the same one twice. `intoId` keeps every name and accepted link |
| `link.accept`, `link.dismiss` | `noteId`, `to` (a key, see below), `why` | Unknown note or target, a note to itself. Deciding the same pair again replaces the record |
| `link.undo` | `linkId` | No such decision |
| `routine.save` | `workout` (`name`, `restSec`, `items`; with `id` to edit), `weekdays` | No name or exercise, unknown exercise, both or neither of reps and seconds, a number out of range (sets 1 to 20, reps 1 to 1000, seconds 5 to 3600, rest 0 to 900, load 0 to 1000), a day twice or not 0 to 6, a gone workout. It writes one row of the weekly split for each weekday; a row that stays keeps its id and time |
| `routine.delete` | `workoutId` | Gone workout. Its rows of the split go, logged sessions stay |
| `workout.complete` | `sessionType`, `title`, `sets`, `durationMin`, `splitId?`, `workoutId?`, `run?`, `date?`, `key?` (one finished session: sent again, it is saved once; what differs changes the saved one as `workout.edit` does, the one with more sets winning, and no set of either is lost) | Unknown exercise, reps, seconds or load out of range, run without a positive distance and time |
| `meal.log`, `meal.edit`, `meal.remove` | `name`, `kcal`, `proteinG`, `carbsG?`, `fatG?`, `slot?` (`breakfast`, `lunch`, `dinner`, `snack`), `usualId?`, `recipeId?`, `date?`; `mealId` | No name, values out of range |
| `food.save`, `food.remove` | `food` (`name`, `kcal`, `proteinG`, `carbsG?`, `fatG?`; with `id` to edit); `foodId` | No name, values out of range, a gone food. Logged meals stay |
| `kitchen.set` | `items`: for each ingredient, recipe (`recipe:<id>`) or pattern, any of `have` (a day), `buy`, `pricePerKg`, `pricedOn`, `no` (the day it was turned down). null takes a field away | A day still to come, a price of 0 or less |
| `fuel.setIntensity` | `intensity`, `date?` | |
| `plan.start` | `setup`, `split`, `exercises` | A plan exists already, or the new one is not complete |
| `plan.mark` | `mark` (`PlanMark`): one planned session moved or let go, how to come back, a suggestion undone, a rule switched, recovery corrected | Gone session, a day in another week |
| `plan.unmark` | `markId` | |
| `plan.slot` | `splitId`, `slot` (`weekday`, `time`) or null to take it out | Gone session, no real day or time |
| `exercise.save`, `exercise.remove` | `exercise` (with `id` to edit); `exerciseId` | No name or muscle, a name twice; removing one that a saved, planned or logged workout uses |
| `body.saveSnapshot` | `snapshot` (`BodySnapshot`) | Month still to come, height, weight or a slider out of range |
| `habit.toggle` | `habitId`, `date?` | Unknown habit. With a target, done sets the amount to the target and undone clears it |
| `habit.add` | `habitId`, `by`, `date?` | No target, or `by` is 0 or not a number. It adds, or takes away down to 0, so that amounts from two devices add up |
| `habit.set` | `habitId`, `amount`, `date?` | No target, or an amount outside 0 to 100,000 |
| `habit.skip` | `habitId`, `skipped`, `date?` | It is done that day, or not planned for it |
| `habit.save` | `habit` (`label`, `detail?`, `icon?`, `target?`, `unit?`, `step?`, `days?`; with `id` to edit) | No name or over 60 characters, a name twice, an unknown icon, target, unit and step not all there or out of range (target to 100,000, step to the target, unit 1 to 12 characters), days empty, twice or not 0 to 6, a target on one that ticks itself |
| `habit.archive` | `habitId`, `archived` | Unknown habit |
| `reset.complete` | `minutes` | Outside 1 to 240 |
| `task.add` | `projectId`, `title`, `due?`, `delegateTo?`, `target?`, `unit?`, `step?` | Fifth active Kawing task (`task_limit`); target, unit and step not all there or out of range (a habit's limits) |
| `task.complete`, `task.remove` | `taskId` | Unknown task |
| `task.update` | `taskId`, `patch` (`title`, `due`, `delegateTo`, `status` of `active` or `parked`, `target`, `unit`, `step`) | The Kawing limit; an amount not all there or out of range. All three null take the amount away. A target lowered to or below the amount finishes an active task as `task.complete` does it |
| `task.progress` | `taskId`, and `by` or `amount` | No target, a task that is not active, both or neither, `by` of 0, an amount outside 0 to 100,000. `by` adds or takes away down to 0; at the target the task is finished as `task.complete` does it |
| `matrix.update` | `cellId`, `status`, `strengthMpa?` | Unknown cylinder, strength outside 0 to 200 |
| `person.save` | `person` (with `id` to edit) | Name empty, taken or holding `[ ] \|`; handle taken; bad ring or closeness. A rename keeps the old name in `also`, and a topic with the person's name goes into the person |
| `agents.setAccess` | `read?`, `write?` | |

A `date` is `YYYY-MM-DD`, today or earlier; it defaults to today. A `due` date may be ahead. Error codes are `invalid`, `not_found`, `task_limit` and `unavailable`, and each message is written to be shown.

- A voice note keeps its words and length in the saved data, and its audio on the device that recorded it, with no time limit, outside the saved data ([AI](#ai) says where and until when). `src/core/words.ts` sends what waits and `src/core/recordings.ts` keeps it; screens call those, never the network or storage.
- A priority belongs to its `date`. Show it only when that is today.

### Derived values

Read these from core instead of working them out again. Days are `DayKey` strings on the device's own local date, not a fixed time zone; `dayKey(new Date())` is today (`src/core/dates.ts`, which also has `fromDayKey`, `addDays`, `weekday`, `weekStart`, `lastDays`, `monthKey`, `isDayKey`).

```ts
// src/core/rules.ts: Pulse and Rhythm (habit values come from src/core/habits.ts)
openLoops(data, today): { id, title, due? }[]        // id 'priority' is the priority; others are task ids
isLowSleep(data, today): boolean                     // today's sleep under LOW_SLEEP_HOURS (6.5)
latestSleep(data): SleepLog | undefined
consistency(data, today, days): { day, done, total }[]  // total is what was planned that day
habitsDoneOn(data, day): number                      // of those planned
bestStreak(data, today): number                      // the longest running streak of any habit not archived
// src/core/habits.ts, habit-stats.ts and habit-commands.ts: Rhythm. An amount has its own record in data.rhythm.logs
habitDay(data, habit, day, today?): { planned, done, skipped, amount?, target?, unit?, share }
plannedOn(data, day, today?), shownOn(data, day, today?): Habit[]  // shown adds the skipped ones
habitStart(data, habit): DayKey | undefined
habitStreak(data, habit, today), habitBest(data, habit, today, since?): number
fullDay(data, day, today?): boolean; fullDayStreak(data, today), fullDayBest(data, today, since?): number
successRate(data, today, days | null, habitId?): { done, planned, percent }
// Focus. core/focus.ts takes the tasks to count
dayShare(tasks, day): { done, due, share }           // due that day and finished by the end of it; the last saved due date counts
projectShare(tasks): { done, total, share }          // finished out of all but parked
overdue(tasks, today), finishedBetween(tasks, from?, to?): Task[]
onTime(finished): percent | null                     // of those that had a due date
finishingStreak(tasks, today): number                // today does not break it while it is open
finishedByMonth(tasks, year, today): (number | null)[]  // null before the first finish and after this month
tasksInTrack(data, track): Task[]
kawingActiveCount(data): number                      // limit KAWING_ACTIVE_LIMIT
calendarItems(data, from, to, today): { id, date, kind: 'deadline' | 'workout' | 'planned' | 'note', title }[]
// Body
splitFor(data, day): SplitSession[]
previousSession(data, splitId, before?, workoutId?): WorkoutSession | undefined
totalSeconds(workout), timeLabel(workout): 'About 25 min'   // src/core/workouts.ts: 4 s a rep, the rest between sets,
                                                            // at least 60 s between exercises, no warm-up
heatPaceFactor(data.settings): number                // multiply a run's seconds per km; run.heatAdjusted = factor > 1
hasTargets(data.settings), kcalFor(data.settings, intensity)   // the person's own, else FUEL_TARGETS
fuelTarget(data, day): number
fuelTotals(data, day): { kcal, proteinG }
fuelMet(data, day): boolean
muscleSets(sets, data.body.exercises): Partial<MuscleSets>
weekSets(data, day): MuscleSets                      // weeks on record: data.body.weekly
heatLevel(sets): 0 | 1 | 2 | 3 | 4                   // --heat-0 to --heat-4
neglectedMuscles(sets): MuscleGroup[]
muscleXp(data): MuscleSets
// Network
RINGS (types.ts), RING_LABELS, ringToken(ring)       // '--ring-best-friend'
personByName(data, '[[Name]]' or name): Person | undefined
personLinks(data): { source, target, kind }[]        // the target is the source's `kind`
bloodline(data): Set<personId>                       // you, plus blood relations (BLOOD_KEYS)
// Mind
PILLARS (types.ts), PILLAR_LABELS, pillarToken(pillar)
mindByPillar(data.mind): Record<Pillar, MindNode[]>  // cluster view, graph chips and Treemap; no hubs
mindByDay(data.mind): { day, nodes }[]               // Days lens, newest first
searchMind(data.mind, query): MindNode[]             // labels and tags
// src/core/topics.ts: the names things go by and the notes under one. A key is 'topic:', 'tag:', 'person:' or 'project:' and an id
topicNames(topic): string[]                          // its name, then its other names
foldName(name), linkNames(data)                      // what a [[link]] names: a person, then a project, then a topic
noteKeys(data): Map<noteId, Set<key>>                // tags, people, links and accepted links; a linked note is 'note:<id>'
notesIn(data, key): Note[]                           // newest first
subject(data, key), subjects(data), unlinkedNotes(data)
// src/core/names.ts and suggest.ts: names in plain words, and the suggestions made from them
textWords(text), nameIndex([[name, key]]), findNames(words, index): Map<key, name>
suggestionsFor(data, note), mentionsOf(data, key), namedEverywhere(data)
// src/core/recall.ts: finding notes again. A match always says why, and an empty list means show nothing
searchNotes(notes, query): { note, origin }[]        // every word, any order; origin 'own', 'thought', 'other', 'ai' or 'derived', in that order
searchMemories(data, query): MindNode[]              // whole notes first, then searchMind
searchAll(data, query, now): { found, total, words, when?, close }  // src/core/search.ts: everything, best first; `close` when no result has every word
relatedNotes(notes, note): { note, shares }[]        // up to 3 that share a tag, person or link; rare ones first
notesAbout(notes, text): { note, shares }[]          // up to 2 whose tag or link is named in the text
```

A `MindNode` points back to its record with `region` and `refId`.

```ts
parseInput(text): { tags, links, handles, tokens }   // src/core/parse-input.ts; tokens cover the text, for highlighting
linkTarget('[[Name|alias]]'): 'Name'
const [text, setText] = useDraft('note');            // src/core/drafts.ts: unsent words, kept on the device
const timer = useCountdown(onDone);                  // src/core/countdown.ts: remaining, running, start(seconds), stop()
formatClock(90): '1:30'
hasWebGL(): boolean                                  // src/core/webgl.ts
readToken(name), tokenRgb(name), useThemeName()      // src/core/theme.ts
```

`useCountdown` stops when its component unmounts.

A screen that shows today uses `useToday()` (`src/core/use-today.ts`), which moves on at midnight and when the app comes back to the front.

### Neural Bus

A command that records something emits a `MemoryEvent`, and `applyMemoryEvent` (`src/core/neural-bus.ts`) updates the other regions in one step. A region has nothing to add.

| Event | Mind | Rhythm habit ticked | Also |
|---|---|---|---|
| Workout completed | Node and edge to Body | Train | Week's muscle sets and the day's fuel target |
| Note captured or thought added | The note side of the map, rebuilt from the records | Capture one note | A topic for each new [[link]] |
| Task completed | Node and edge to Focus | One deep work block | Marks a matching priority done |
| Meal logged | | Fuel to target, once the day's calories reach the target | Removing that meal takes the tick back |
| Sleep logged | | Sleep 8 hours, from 8 h only | |
| Mental reset | | Mental reset | |

### Topics and suggested links

Notes organise themselves by plain rules, and the person decides. No AI files, tags, links or moves anything, and no command here touches a note.

- **Topics.** A `[[link]]` that names no person or project makes a topic (`data.topics`: name, other names), found again whatever the case, accents and extra spaces. A link that names a person or a project goes to it.
- **Suggestions.** A note whose own words name a topic, person or project without linking it, or that shares two rare marks (on ten notes or fewer) with another note. At most three on a note, each with its reason. After those, a note about the same thing by its words (see Alike). Names are whole words, the longest first, never inside a `[[link]]` or a web address. A name of one or two letters, or one everyday word, is not looked for. A person also goes by their handle, and by their first name when nobody else has it.
- **Decisions.** Link and Not related save one record each (`data.noteLinks`: note, target, state, `rule`, why, when), with Undo right there. A refused pair does not return. Nothing is shown when nothing fits.
- **Alike** (`src/core/vocabulary.ts`). TF-IDF over the person's own words. The count of notes that hold each word is kept in memory and changed by only the notes that changed, so a word that becomes common stops counting by itself. Two notes are alike with two or more shared rarer words that carry at least a quarter of the note's weight, from a note with three such words or more. Words already said by a name do not count again. Two notes that share two such words, at least half of what the note has, are also alike when they say nearly the same as written (see Words), however short.
- **Possible topics** (`src/core/discover.ts`). Topics lists at most three, from the newest 250 notes in no topic or project: non-negative matrix factorization over the same weights, started from the densest notes and never at random, so the same notes always give the same answer. Three notes or more, each with two of the subject's words. Make topic links them in one command (`topic.gather`), and its Undo (`topic.scatter`) takes the topic away again if nothing else uses it. Not a topic hides it on this device; only the latest 20 turned down there are remembered.
- **Opened together** (`src/core/learned.ts`). Two notes opened within half an hour move their bond 15% of the way to 1, each time they are opened together again, several times a day included; not twice within five minutes, so that a redraw or going back and forth is one visit, and not while a clock that was set back has yet to pass the last time. It keeps 98% a day. A pair is listed under Related notes from the second time, while it was used in the last 34 days or is still a quarter strong or more; the strongest first, three at most. A note keeps at most 32 such links and their strengths add up to at most 4: what is over comes off the ones not just used. A once-a-day limit belongs to what AI agents do in Cortex, not to the person's own openings here. Accepted links are saved data and count towards neither. At most 300 bonds in all, on this device only, and forgotten with a reset or a restore: it orders a list and is never a record.
- **Not related, and Unlink.** Under Related notes, each row has Link and Not related, as a suggested link does. Not related is the same saved record (`link.dismiss`), so it syncs and lasts: whichever of the two notes it was said on, neither is listed or suggested on the other again, and a suggested topic leaves one of them out. Under it the note lists what it is linked to, each with Unlink and Undo, and what was said not to be related to it, each with Undo. A link and a Not related never write over each other: the later one is refused, on one device or through sync, until the first is taken back, and where the refusal is on screen it offers to unlink. A take-back made on one device does not remove what another has since decided the opposite way. A decision set aside by sync is listed in Core under Replaced copies with both names and what was decided, and can be applied again from there on its own.
- **Words** (`src/core/text.ts`). One list of English and Tagalog words that only hold a sentence together. Search never throws such a word out: it is not required and counts a little. A name that is one of them, or two letters ("Kay", "Pa"), is found only where it is written with its capital and not as the first word of a sentence. A Tagalog verb prefix (nag-, mag-, pag-, naka-, maka-, pinag-, pa-) is cut from the word after it when four letters or more remain: "nag-sync", "nagde-deploy", "magdeploy". Joined without a hyphen, the rest must begin as a word can and with a consonant, so "partner", "pattern" and "magazine" stay whole, and a short list keeps the likely others ("parent", "paragraph", "pamilya"). In search the word as typed matches first, and the stem only adds notes where it stands as a whole word, so a wrong cut costs little. Names, reasons and topic names show words as they were written. How nearly two texts say the same: not at all when their numbers, days or times differ (week, month, year and night are ordinary words, and "am" is a time only after a number); else the overlap of runs of three words for plain English of five telling words or more, and for anything shorter or with Tagalog, only when every telling word is in both (give or take a plural), of runs of three to five letters. A name that is also a Tagalog word does not by itself make a line Tagalog. Runs of letters are taken from the first 100,000 characters of a line. 0.72 counts as the same. By rule, with no model.
- **The map.** `src/core/mind-map.ts` builds the note side of Mind (notes, thoughts, tags, topics, projects and their edges) from the saved records after every change and in the upgrade. Run twice it gives the same nodes and edges, and unchanged ones keep their objects, so a save writes only what changed. Workout, task, person and hub nodes stay as saved.
- **Pillars.** A note takes the pillar of the project it links (`people` for a person), else the one its tags and topics' other notes agree on, else `none`, shown as Not sorted. A note is never `mind` by default.

### Components

Import from `src/components`. Colors come from tokens only. The buttons, sheet, tabs, segmented controls, switches, badges and fields are shadcn/ui components in `src/components/ui`, built with Tailwind utilities and styled to this app; the components below keep their own small interfaces over them.

| Component | Props |
|---|---|
| `Button` | `variant` (`primary`, `secondary`, `plain`, `destructive`), `icon`, `block`, and button attributes |
| `buttonVariants` | `variant`, `block`, `className`. The classes for a link that looks like a button |
| `Input` | A bare text field for a grid that labels itself |
| `Pill` | `tone` (`neutral`, `accent`, `success`, `warning`, `danger`), children |
| `GroupedList` | `header`, `footer`, rows as children |
| `GroupedRow` | `title`, `subtitle`, `leading`, `trailing`, `href` or `onClick`, `disabled`, `action`. A second control goes in `action`, beside the row's link or button, never inside it |
| `SegmentedControl` | `label`, `options` (`value`, `label`), `value`, `onChange`. For filters and view toggles |
| `SegmentedTabs` | `label`, `tabs` (`value`, `label`, `content`), `value`, `onChange`. Only the chosen panel is mounted |
| `TextField`, `TextArea`, `SelectField` | `label`, `hint`, `error`, and the control's attributes |
| `Switch` | `label`, `description`, `checked`, `onCheckedChange`, `disabled`. A press anywhere on the row toggles it |
| `Sheet` | `open`, `onOpenChange`, `title`, `description`, children. It takes the focus on opening and gives it back on closing |
| `Board` | `href`, `title`, `area`, `icon`, `level`, `status`, `state` (`attention`, `done`, `empty`), `mission`, `actions`, children. A box that is one way into one place; other controls sit beside its link. The link is described by `status`, or by the body when there is none |
| `ScreenHeader` | `title`, `subtitle`, `actions` |
| `EmptyState` | `icon`, `title`, `description`, `action` |
| `Meter` | `label`, `value`, `max`, `unit`, `ring`. An amount against a target, as a bar or a ring, with thousands separators |
| `DayStrip` | `label`, `days` (`day`, `share` 0 to 1, `text`). The 7 and 14-day strips, a tall pill for each day with today's in orange |

### Tokens and classes

`src/styles/theme.css` holds every token; no raw color anywhere else in `src/` (`npm run check:tokens`).

| Kind | Tokens |
|---|---|
| Surfaces | `--bg`, `--surface-1` to `-3`, `--raised`, `--card` with `--card-line`, `--row`, `--well`, `--pane`, `--fill`, `--fill-strong`, `--scrim`, `--glass` and `--glass-sheet` with `--blur`, and the photograph behind the page: `--scene` with `--veil` |
| Text and lines | `--text`, `--text-2`, `--text-3`, `--hairline`, `--hairline-width`, `--border` |
| Accent and status | `--accent`, `--accent-2`, `--accent-fill`, `--accent-soft`, `--on-accent`, `--tint`, `--current`, `--on-current`, `--current-edge`, `--quiet`, `--quiet-shadow`, `--secondary`, `--focus`, `--success`, `--warning`, `--danger`, `--on-danger` |
| Data | `--mark`, `--mark-soft`, `--heat-0` to `-4`, `--pillar-<pillar>`, `--ring-<ring>`, `--accent-<region>` (calendar and pillars only) |
| Type and space | `--font`, `--font-display`, `--font-num`, `--text-xs` to `--text-4xl` with `--text-title`, `--text-hero`, `--text-headline`, `--weight-light`, `--weight-num`, `--track-tight`, `--leading`, `--space-1` to `-6`, `-8`, `-10`, `--title-soft` |
| Shape and layout | `--radius-sm` to `-xl`, `--radius-sheet`, `--radius-pill`, `--shadow-1`, `-2`, `--tap`, `--tab`, `--control-main`, `--dock-height`, `--header-height`, `--content-max`, `--vv-keyboard-offset`, `--safe-<side>`, and the card (`--box-bg`, `--box-press`, `--box-radius`, `--box-pad`, `--box-gap`, `--box-shadow`, `--box-blur`) |
| Motion | `--ease-spring` (answers a press), `--ease-out` with `--dur-arrive`, `--dur-grow` and `--arrive-*` (a page arriving), `--dur-fast`, `--dur-base`, `--dur-slow`, `--dur-press`, `--dur-enter`, `--press-scale`, `--enter-shift`. A new place settles in; nothing loops |

Global classes: `screen` (the region's wrapper), `num` (numbers and timers), `visually-hidden`, `group-header`, `card`, `head`, `check`, `hero` with `hero-label`, `hero-number`, `hero-title`, `hero-note` and `hero-actions`, and `headline` with `headline-say` and `headline-sub`. `data-area` names a screen's or a board's region and colors nothing. Region CSS is unlayered, so it wins over any Tailwind utility; Preflight and Tailwind's palette are left out. A pinned element uses `position: sticky; top: calc(var(--header-height) + env(safe-area-inset-top))`.

Icons are Phosphor (`src/components/icons.tsx`), filled for the selected tab. Below 768 px: a floating tab bar of round buttons with Home, Pulse, Focus, Body and More (Notes, Rhythm, Mind, Network and Core), and an add button for capture beside it. The Add sheet saves a note or goes straight to voice capture, the meal log, the workouts, the sleep form or a new task. From 768 px: a sidebar. The tab bar fills the current place orange and keeps the names for screen readers; the sidebar shows it as a raised pill with an orange icon; More is a grid of tiles.

### Design floor

- The glass look ([direction](docs/looks/glass/direction.md)), on the base of the studio look ([direction](docs/looks/studio/direction.md)): one photograph of a mountain behind the whole app, see-through cards over it, a light headline line over a bold one that says what is true now, large thin numbers, and charts in black or white. It has a light and a dark version and follows the device unless the person picks one. One orange, for the main action, the current choice, a working muscle and the newest thing in a chart. Area colors only where they tell things apart (the calendar, Mind pillars, Network rings). Long or many lists use `--row`, which has no blur. Body text is 17 px; numbers use tabular figures; no bounce.
- Targets at least 44 by 44 px, visible focus, reduced motion honored (canvas and 3D motion too), never `transition: all`, no `100vw`, no horizontal overflow. Cards arrive by moving, never by fading. Rows, buttons and segments answer a press.
- No cards inside cards, no emoji as icons, no decorative status dots, no purple-to-blue gradients.

### 3D

- Mind draws in 3D only on its Brain view. Its graph is a 2D canvas with its own small force layout and loads no 3D library.
- Load `three`, `react-force-graph-3d` and `three-spritetext` only in the screen that draws with them, with `import()` or from a module that is itself loaded that way (`npm run check:budget`).
- The security headers allow scripts from this site only: no external URL, no `eval`, no WebAssembly. So no Draco or Meshopt decoder, and keep the graph's default `d3` engine (`ngraph` compiles code at run time).
- Models are procedural or uncompressed GLB files imported from your folder with `?url`.
- Draw the 2D view when `hasWebGL()` is false or the import fails. Chunks over 200 kB are saved on first use, not on install, so this happens offline.
- Three.js takes colors from `tokenRgb()`, a 2D canvas from `readToken()`. Re-read them when `useThemeName()` changes.
- A canvas needs a text alternative.
- A view that animates gets its frames from `createLoop()` in `src/core/frames.ts`: none while the page is hidden or the view is off screen, and one loop when it returns. The Windows app calls `setAppShown(false)` before it hides its window to the tray. The Brain view uses `createLoop()`; the other views do not yet.
- The Brain view finds the dot under the mouse or a press by drawing the dot numbers as colors into a small patch on the graphics chip, never by testing every dot. The mouse shows the dot's name, and the sway waits while it is over the drawing. A press finds the shape that is seen under it, and else the nearest dot's shape within 27 px.
- A lost graphics context stops the Brain view's frames and shows a card that says it is paused. A restored one goes on with the same selection, turn and camera. After 8 seconds that the app can be seen without it, the 2D map stands in, with a button to try 3D again; the choice of quality is not changed.
- While the Brain view is in 3D, choosing a search result that has a dot there flies the camera to it, selects it and moves the focus to the selected node, with the sway paused. Turning, playing the motion, changing the shape or pressing empty space brings the whole view back. With reduced motion every move is a jump. Elsewhere a result opens its record.

### The brain's places

Where each record sits in the brain, and how it stands (`src/regions/mind/brain.ts`): pure rules over saved data. Nothing new is saved. A record is a node of the Mind other than a region hub; the brain draws records only, and the lines between them. The region hubs are not dots: the Brain view lists them under "Open a region", for a press or the keyboard, and the drawing's text gives the same count of links as the header.

- **Point bank.** 40,000 points made by our own code: lobes (27,512), limbic core (3,668), cerebellum (6,420), and the thin stalk of brainstem, spinal cord and nerve roots (800 each). The stalk holds 6% (`STALK_SHARE`), so that its dots do not stack; it held 18% before anything shipped, and places moved with that change. Drawn by us from simple shapes, **not medical anatomy**. The same every time it is built; nothing random.
- **A record's slot** comes from its id alone: the FNV-1a 64-bit hash of the id's UTF-16 units. Each half is first mixed (MurmurHash3’s finishing step, which loses nothing); the mixed high half chooses a bank point, and ten bits of the mixed low half for each axis a step of at most 0.012 from it. A slot is over the whole bank, never by the record's kind, area or state, so that changing those never moves it.
- **No probing to the next free point.** Which of two records got a point would then depend on which came first, so loading them in another order, or adding one, could move another. The offset keeps them apart instead. Two ids could still meet only if their hashes agreed in all 30 bits of the step and chose one point: about 1 chance in 100,000 that any two of 30,000 do.
- **State,** by the device's own date:
  - **Settled:** a **finished task** or a **logged workout** (the two finished or logged kinds the Mind holds: nothing is left to organise), one in an area (its colour is not "Not sorted"), or one tied by a line to a topic, tag, person, project or another record. The line to a region hub does not count. A finished record with no area keeps the theme's neutral colour for "Not sorted"; no area is made up for it.
  - **Organising:** neither, on the day it was saved and the 6 days after.
  - **Orphan:** neither, from the 7th day after it was saved.
  - A thought stands as its note does, and its line to the note does not count as a tie. A date that cannot be read, or one ahead of today, is new.
- **Confidence `c`:** orphan 0, organising 0.7, settled 1. **Place** = (1 − c²) · outer + c² · slot, so an organising record is about halfway in. `outer` lies on the halo, out from the slot: the halo is an ellipsoid with half-axes 1.85 (front to back), 1.6 (up) and 1.35 (side) that holds the whole bank. The id's hash lets the direction stray a little and the place lie up to 12% deep, so that the halo has no hard edge and the orphans of one thin part do not line up.
- **The AI layer:** a note is an AI's when every written text in it is by `ai` and none is the person's; a thought is when an AI added it. A note holding any words of the person's or of someone else is not. The switch **Show AI's words** is off at first and kept while the app is open. Off, they are not drawn and the screen says how many are hidden, and a search result for one opens the record. On, they lie in a pale shell from 1.07 to 1.14 times the halo.
- **The look** (`scene.ts`, `sprites.ts`, `flat.ts` for the 2D map). One point to a record. A settled record is a ball in its area's color, an organising one a smaller ball in a ring, an orphan a hollow ring, an AI's words a diamond in a color of its own (`--ai-words`, which no area uses), so that shape says it as well as color; the chosen one is a ball inside a glow. A legend names each state with its count, and then the areas under a heading that says which records they count: "Settled, by area" in the whole brain, "By area" (every record drawn but an AI's words) in the By area shape. With only some records shown ("No links yet"), the legend and the text alternative say that they count only those. The name under the mouse, the chosen row, the lists and the drawing's text alternative say the state too.
- **Lines:** none at rest, where they crossed empty space and hid the shape. A record that is picked or flown to, a search's matches when there are 8 or fewer, and a live signal show their own lines.
- **Live signals:** a note or thought saved, or a workout or task finished, while the Brain view is open lights its record and the lines to the records it is tied to, in orange, for 2.5 seconds, and a light travels out along those lines once. With reduced motion and on the 2D map it is a still highlight that ends. At most the newest 8 records pass at once. What had happened before the view opened is not live. The signals are Memoria's own (the [Neural Bus](#neural-bus)); Cortex's `synapse_fired` is **not connected** (docs/DESKTOP.md).
- **Drawn lightly:** a record's area, state, choice and search match are in a data picture, rewritten without rebuilding anything; a ball is lit from a small picture and a second one holds a glow and a grain, both made in code; the grain shows only on a dot drawn large. Fewer records are drawn larger, and more lines are drawn fainter.
- **Motion:** organising records breathe while the sway plays (full quality), and stop with it: Pause motion, the mouse over the drawing, a flight or reduced motion.

### Tests

- Unit: `tests/unit/<id>*.test.ts`, in Node without a DOM, so test the logic. `tests/unit/helpers.ts` has `seed()`, `apply()`, `run()`, `NOW`, `TODAY`, `MemoryStorage` and `MemoryStore`. Run yours: `npx vitest run tests/unit/<id>`.
- Browser: `tests/e2e/<id>*.spec.ts`, importing `test`, `expect`, `openApp`, `heading` and the checks from `./support`; any console error fails the test. Run yours: `npx vite build && npx playwright test tests/e2e/<id> --trace off`.
- The shared tests already check each region's first screen for overflow, target size and WCAG 2.2 AA in both themes at three sizes. Add the same checks for your sheets and sub-screens.
- Writers working at the same time each use their own checkout (`dist/` and the test results are per folder) and set their own `E2E_PORT`.

## Sample data

The app holds none, since 2026-12-27: "make sure to reset and strip the app clean so that it will be started from scratch and set up like how a new app is downloaded and everything". This ends the decision to keep the sample for now.

An empty database is filled by `src/core/blank.ts`: no record of anyone, only the tools (the exercise catalogue in `src/core/catalogue.ts`; Eat's food list and recipes), the settings and the card that is you. There are no food targets until the person sets them on Body's Eat tab (`settings.proteinTargetG` 0 says so); saved data keeps 1,500, 1,750 and 2,000 kcal unless changed there.

The made-up sample is a test fixture, `tests/fixtures/sample.ts`. Browser tests load it in one place, `loadSample` in `tests/e2e/support.ts`, as a save from before the database that the app moves in itself.

**The thesis is set aside** (`src/core/visible.ts`): saved, and shown nowhere.

**A device that still holds the sample** (`toVersion10` in `src/core/migrate.ts`): everything is copied aside first, then the sample leaves. A record stays when the app gave it its id, when it is dated after the day the app was first opened, or when something of the person's uses it; when in doubt it stays. Settings and the person's own card stay. An edit to a sample record that left no trace, such as a retitled task, leaves with it and can be read in Core under "Replaced copies". The rule runs only where devices, storage or telemetry were filled, which only the sample ever did.

A note's text is `blocks` (`TextBlock`: `kind` of `original`, `thought` or `derived`, `by` of `me`, `ai` or `other`). Read it with `src/core/notes.ts`: `originals(note)`, `thoughts(note)`, `derivedVersion(note)`, `lead(note)`, `noteTitle(note)` and `authorLabel(by)`.

## Food

Plain rules in `src/regions/body/` (`cooking.ts`, `learn.ts`), without AI and offline.

- **Food list** (`foods.ts`): energy, protein, carbs and fat of 100 g and one everyday measure, from USDA FoodData Central, SR Legacy (public domain, CC0 1.0), each row with its FDC id, read on 2026-12-28. Search takes English and Filipino words, whole words before the start of one, so that "egg" is an egg and not an eggplant. What it lacks, the person adds as a food of their own, which can be changed and removed there.
- **Several at once** ("2 eggs, half a cup of rice"): numbers, fractions and small number words, in grams, millilitres, cups, spoons, pieces and the like. Only whole words count. What names no known food is shown as such and stays in the box after the rest is logged.
- **Recipes** (`recipes.ts`): 15 everyday Filipino dishes written for Memoria. Their numbers are added up from the raw ingredients of one serving. Fish sauce, salt, pepper and bay leaf are asked for but not counted.
- **Ideas** rank by what is at home, what goes off first, what is left to eat, the budget, and what was cooked or turned down lately, and say why. A kind of food to avoid is never shown. A missed workout is not looked at: food is never cut to make up for one.
- **Cost** comes only from what the person typed that they paid, with the day. An ingredient without a price leaves the cost open, and nothing is guessed. No price list is shipped: the Department of Agriculture's daily prices cannot be read by a program, by its site's rules.
- **What I've learned**: the meal logged most at each time of day and dishes cooked often (three times in four weeks), training days a week and planned sessions that rarely happen (over full weeks only). They order suggestions and offer a tap. They change no workout, weight or target, and "Wrong" forgets one.
- **Undo** follows a meal or own food removed, a dish turned down and a pattern called wrong.

## Decisions

1. **Commands, not per-screen methods.** One `dispatch` keeps rules in one place and maps to one server endpoint later.
2. **Kawing limit in core.** Adding, or reactivating, a fifth active task is refused by `applyCommand`, so no screen can bypass it.
3. **Hash router.** Deep links and back work with no server rules and no dependency.
4. **Storage.** The browser's database (IndexedDB), one row for each record, so saving a note writes that note and not everything. `src/core/device-store.ts` is the database, `src/core/rows.ts` turns data into rows and back, and `DeviceAdapter` sits on both. Every save checks in the same transaction that no other tab saved first; if one did, the command runs again on top of it. Data that cannot be read, is upgraded, is replaced by a backup or no longer fits is copied aside in the database first. A full or refused database keeps the app running in memory and says so, and data from a later version is left alone. The old `memoria:data` value moves in once, is read back and compared, and stays where it was for now. The newest copy of data that could not be read can be saved as a file from the warning and from Core (`damaged()`). Only small choices about this device are kept in small storage: the theme and solid surfaces, for the first paint, sync, unsent words, and what was opened together. Backups keep one versioned JSON format, and older ones are upgraded when restored.
5. **Commands wait, not rows.** What a device has not sent yet is kept as commands and run again on what others saved, as two tabs already did. See "Sync".
6. **Service worker.** The shell and small chunks are saved on install, large lazy chunks on first use. `/api/*`, `/mcp`, `/cdn-cgi/*` and `/signin` are never intercepted, so a sign-in always reaches the server. Every other navigation gets the saved page, so Phase 1 must add any other live route to `isLiveOnly` in `src/core/sw-routes.ts`. On opening, on return and on reconnecting, `src/session.ts` sends an uncached `HEAD /api/session` without following redirects: a redirect, 401 or 403 means signed out and shows one "Sign in" link to `/signin`; an unclear answer changes nothing, and saved data stays usable. When Memoria's own sign-in has ended, opening the app goes to `/signin` instead. The Worker answers signed-out requests for files, `/sw.js` included, with 401 and never with the sign-in page, which would otherwise be saved as the app. A new version waits until the person presses Update, and the previous release's cache is kept for tabs that have not reloaded yet.
7. **Security headers.** `public/_headers` allows scripts from this site only. `style-src` also allows `'unsafe-inline'` because the sheet and scroll-lock libraries add style elements at run time. A later need such as a WebAssembly model decoder must be added there on purpose.
8. **Dependencies.** The libraries the later slices need are installed now so that parallel slices do not edit `package.json`.
9. **shadcn/ui.** The shared controls are shadcn/ui components on Radix and vaul, with Tailwind v4. Their color names are mapped to the tokens in `theme.css`. `cn` is `clsx` without `tailwind-merge`, because overrides here are plain CSS that already wins.
10. **Unsent words.** They are not app data, so they do not go through `DataAdapter`: `src/core/drafts.ts` keeps them under `memoria:drafts` until they are saved or the data is reset, and reads them again when another tab writes. The open lift session is kept the same way, until it is finished or discarded. A phone closes a web app it is not showing, and a lost thought is worse than one more key. Screens still never touch storage.
11. **Quiet by default.** Related notes and suggested links need a shared tag, person or link, or a name in the words, and a mark on more than ten notes does not count. No filler takes their place.
12. **Whose words.** Each piece of a note's text is a block that says who wrote it: `me`, `ai` or `other`. Your own words are never changed by a command, and leave only when a note just saved is undone, and `tests/unit/own-words.test.ts` checks every command for it. Notes saved before this count as yours, and their transcripts as a machine's.
13. **Rules after opening.** `commands.ts` loads just after the first data, to keep the first load small. A change made before then waits for it.
14. **Copies.** Core saves everything as one file, which restores: locked with a passphrase of at least 12 characters, offered first, or as plain JSON that anyone can read. It also saves the notes as a zip of Markdown files with their date, tags, links and whose words each part is (`src/core/export.ts`). A phone gets the share sheet, a computer a download (`src/core/save-file.ts`). Restoring shows what the copy holds first and can be undone until the sheet is left. `settings.copiedAt` is when the last copy was saved. A locked copy (`src/core/lock.ts`, loaded only when used) is made with the browser's PBKDF2-SHA-256 at 600,000 rounds and AES-256-GCM; a lost passphrase cannot be recovered. A digest of its header tells a damaged file from a wrong passphrase, and nothing in it is restored until the whole file opens. Kept copies, set-aside records and notes saved as files are not locked, and the screen says so.
15. **Writing within the tap.** An iPhone opens its keyboard only for a focus inside the tap, so `holdKeyboard()` in `src/core/viewport.ts` focuses an unseen box first, and a sheet moves the focus to its `data-first-focus` box. The Add sheet's code loads shortly after opening.
16. **One search.** `searchAll` runs on the device. Your own words count most, then others', then an AI's. A word that is nowhere is tried with one letter changed, a time such as "last night" (six to six) or "dec 12" narrows it, and question words are left out. `tests/unit/search.test.ts` asks 30 everyday questions, and at least 27 must be answered in the first three results.
17. **Sign-in state** is not app data either: screens call `src/core/account.ts` for it, never the network.
18. **Rules organise, the person decides.** Topics, suggestions and pillars are plain rules over the saved records; a suggestion is a link only once accepted, and its record is separate from the note. New records are small and flat with their own ids, made from the names or the pair, so that two devices make the same ones.
19. **Upgrades load when needed.** `migrate.ts` and `backup.ts` load only for old data, a legacy value or a backup file, which keeps them out of the first load. `SCHEMA_VERSION` in `data-adapter.ts` is checked against `CURRENT_VERSION` by a test.

## Assumptions to confirm

These were not specified and are placeholders:

- The ten non-negotiables in the sample data.
- Which days the runs and lifts fall on, and the exercises in each.
- The thesis matrix as 4 mixes by 3 curing ages (7, 14 and 28 days) by 4 specimens. It is set aside for now: saved, and its cylinders shown nowhere.
- Primus is a PC and Omnitrix a phone.
- The Mind pillars: academic, kawing, astral, body, mind, people, and Not sorted for what nothing places.
- A person's first name suggests them when nobody else has it. The everyday words that suggest nothing are the list in `src/core/names.ts`, in English and Tagalog.
- A week is neglected for a muscle below 4 weighted sets.
- "Fuel to target" is met when the day's logged calories reach the day's target. Without targets it is never met by itself.
- The hours of a meal (breakfast from 4, lunch from 11, dinner from 17) and the weights that order Cook's ideas.
- Heat adjust slows a run's pace 1% for each degree of heat index above 27 C, to at most 15%.
- The Bloodlines filter follows parent, child, sibling and relative links, not partners.

## Phase 1

The same `DataAdapter` gets a Worker implementation on the same `OwnerObject` (no D1, and nothing here connects to Cortex's cloud worker): R2 and Drive lifecycle, linking, remote MCP, push reminders and the link to the PC's vault. Each needs its own accepted specification.

## Verification

`node --test scripts/*.test.mjs`, `node scripts/check-repo.mjs`, `node scripts/privacy-scan.mjs`, then `npm run typecheck`, `check:tokens`, `test`, `build`, `check:budget` and `test:e2e`. The browser tests run the built app on the local Worker, signed in as a throwaway owner (`owner.setup.ts`; `account.spec.ts` has a second server with no owner), at 390x844, 768x1024 and 1440x900 and check overflow, console errors, WCAG 2.2 AA, target sizes (a target under the floating tab bar is checked again scrolled to the middle), routing, offline use and updating. One test narrows the window to 320 px for the dock.

The privacy scan reads the current files only, not Git history.

`tests/e2e/neural-bus.spec.ts` checks that logging a workout updates Rhythm, the Body heatmap and the Mind node count, on the navigation and on the Mind screen. `tests/e2e/shell.spec.ts` checks that Home and Pulse ask for no 3D library, that Home's mission can be marked done and undone and has an empty state, and that completing a task there keeps the focus on the list and can be undone, that the Add sheet's shortcuts land on their control without asking for the microphone, and that the area tiles are read in the order they are seen. `tests/e2e/mind.spec.ts` checks that Mind asks for no 3D library until its Brain view is opened.
