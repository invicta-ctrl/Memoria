# Changelog

## Unreleased

- Redesign Notes: the count and capture lead the screen, a note opens on your own words with derived ones marked apart, a recording can be discarded, and `#/notes/voice` opens voice capture.
- Redesign Focus: the next deadline and what follows it lead the screen, each project is one card that says its state in words, a task row opens its task, and `#/focus/new` and `#/focus/task/<id>` open the task sheet.
- Redesign Network: search and the list come first on a phone, with Show map to reach the map; 3D names keep off each other; the map draws only while it can be seen; a profile opens on a compact card with derived facts marked apart.
- Redesign the Core sheet: what can be acted on comes first and the sample lists follow, a low battery says so, and the reset sits in its own danger zone.
- Shared pieces for the area redesign: a `Meter` can be a ring, a list row can carry its own action beside its link, a switch row toggles wherever it is pressed, rows, buttons and segments answer a press, and a board is described by its status.
- Redesign Pulse: sleep, the current mission and today come as clear boxes, every rail row goes to its place with Log beside it, the last 14 days are one link to Rhythm, and `#/pulse/sleep` opens the sleep form.
- Redesign Rhythm: a ring for today, the habits left and the best current streak, each habit row is its toggle and says Done or Not done, the sleep form folds away once logged, and the reset timer has a ring.
- Add `Board`, the shared box that opens its place wherever it is pressed, with any other action beside the link and never inside it. Home uses it.
- Redesign, shell and Home (branch `feat/shell-redesign`, not merged): Home is a player hub with a profile card, a current mission, needs attention, quick actions and an area board for each area; every box goes straight to its place; the tab bar and sidebar wear the selected area's color; More is a grid of tiles; new tokens per `docs/redesign/contract.md`.
- Make the repository ready for any agent to continue: `AGENTS.md` is the entry point (reading order, claiming and handing over a task, which skill for which job), `docs/PLAN.md` replaces `docs/ROADMAP.md` and holds the decisions and tasks, and `docs/CURRENT.md` gives each open branch its own section and lists the skills that were really used.
- Make notes easier to find again: search takes words in any order and ignores accents, puts your own words before added thoughts and derived versions and says which one matched; Mind's search looks inside notes, not only at titles; a note lists up to three related notes with what they share; Focus shows up to two notes that name the next deadline. Nothing is shown when nothing fits.
- Keep unsent words on the device until they are saved, so a reload or a phone closing the app does not lose them. The Add sheet and Notes share one unsent note, and the sample-data reset removes it.
- Redesign: warm paper theme with area colors, Phosphor icons, four phone tabs plus More and a sidebar, a Home overview, and a new Pulse screen with a sleep-gate hero, a Today rail, one-tap usual meals and swipeable open loops. Marking a linked priority done now finishes its Focus task.
- Base the shared buttons, sheet, tabs, segmented controls, switches, badges and fields on shadcn/ui with Tailwind, in the same look; `check:tokens` also refuses Tailwind palette classes.
- Give each area its color and one hero: Focus the days to the next deadline, Body the next session or the calories left, Notes a large New note button, Rhythm the habits done, Mind the node count, Network the number of people and the Core sheet what agents can do.
- Fix the Mind screen: a change of quality from Light to Full no longer leaves the removed 3D scene drawing for good; All nodes counts hubs apart, so a pillar shows one number everywhere; a long Treemap name wraps instead of being cut off.
- Add the Network screen: a 3D and a flat social map with you in the middle and friction links in dashed crimson, a Bloodlines filter, search and person profiles.
- Add the Mind screen: the brainfield in full 3D, light 3D and a 2D map, the pillar cluster shape, search, and the Open Loops, Treemap and Days lenses. Remove the unused "Not built yet" screen.
- Add browser tests that the launcher and Pulse ask for no 3D library, and that a logged workout raises the count on the Mind screen.
- Add the Focus screen: Projects (academic tasks with the 48-cylinder thesis matrix, Kawing & Co. with the four-task limit and `delegate_to`, Astral pointers) and Calendar (month grid and day agenda).
- Add the Body screen: Train (weekly split, lift, run and BJJ loggers, previous-session recall, pinned rest timer, heat adjust), Fuel, and 3D Body with a procedural placeholder figure and a flat fallback.
- Add the Core sheet: agent read and write switches, sample devices, storage, telemetry and audit log, sample-data reset and the update button.
- Sheets take the focus when they open and give it back when they close; with reduced motion, a theme change applies at once; a switch inside a form no longer reaches past the screen edge; Pulse's fuel link opens the Fuel tab.
- Add the browser test for a logged workout reaching Rhythm, the Body heatmap and Mind.
- Make Body's monthly shape sliders and fields follow the saved data after a sample-data reset, so old values are no longer shown or saved back.
- Keep unsent note words (typed, spoken and added thoughts) when the sheet closes or the screen changes, and show a priority's linked task in its picker after the task is parked or done, so it can be unlinked.
- Add the Pulse screen: today's top priority, a sleep gate that narrows the screen under 6.5 h (with a preview control), fuel against target, 14-day strips and open loops.
- Add the Notes screen: search and tag filter, text capture with live `#tag`, `[[link]]` and `@handle` parsing, voice recording with the words typed by hand (the audio is not stored), note detail and added thoughts.
- Add the Rhythm screen: the non-negotiables with today toggles and streaks, the 8 h sleep gate, 7 and 14-day consistency and a mental reset timer.
- Move the shell date and these screens to the new day at midnight while they stay open.
- Add the launcher foundation (Phase 0, slice S0.1): an installable React app with the seven regions, home grid, dock and sidebar, Core sheet, light and dark themes, a data layer with made-up sample data, the Neural Bus, an offline shell and security headers. Region screens are not built yet.
- Harden S0.1 before the region screens: refuse malformed or future dates and out-of-range values; tick "Fuel to target" only when the day's calories reach it; keep a priority open when its task is deleted or parked; never overwrite a saved-data backup, and back up another tab's unreadable save; reject saved data with damaged rows; keep the previous release's cache for open tabs; update the service worker when a public file changes; fit the dock on 320 px screens; refuse unknown binary files in the privacy scan.
- Add the shared surface for the region screens (Network, Mind and heat-adjust rules, `Meter`, `DayStrip`, countdown, WebGL and theme hooks, pillar colors) and document it in the specification.
- Add the `app` CI job with unit and browser tests, and checks for raw colors, personal data and first-load size.
- Set up the repository: CI checks, pull request template, workflow guide and roadmap.
- Delete merged branches automatically after each merge into `main`.
