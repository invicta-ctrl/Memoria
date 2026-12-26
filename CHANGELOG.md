# Changelog

## Unreleased

- Give Memoria its own sign-in: a page for a username and password, a recovery code, sign-out in the Core sheet and a wait after wrong tries. A small Worker checks every request before it serves a file, and one free SQLite Durable Object holds the account. Deploys no longer get preview addresses.
- Add the first-time setup: make the account, check a prepared profile from a file (guesses marked, never in the repository or the build), pick today's one thing, save a first thought and meet the areas. The profile follows the owner to other devices.
- Redesign, shell and Home: Home is a player hub with a profile card, a current mission with Mark done and Undo, needs attention, quick actions and a board for each area with its live status and numbers; every box goes straight to its place; the tab bar and sidebar wear the selected area's color; More is a grid of tiles; new tokens per `docs/redesign/contract.md`.
- Make the repository ready for any agent to continue: `AGENTS.md` is the entry point (reading order, claiming and handing over a task, which skill for which job), `docs/PLAN.md` replaces `docs/ROADMAP.md` and holds the decisions and tasks, and `docs/CURRENT.md` gives each open branch its own section and lists the skills that were really used.
- Add the data foundation for the Body rebuild, with no screen for it yet: saved data moves to version 2 and older data is upgraded with a copy kept; backup to a file's text and restore; rules to edit and delete logged workouts and meals; and rules to add, rename and remove exercises.
- Propose the Body rebuild (training, runs from screenshots or typed, food and cooking) with drawings of Today, Train, Eat and Cook in `docs/looks/body/`. Accepted on 2026-12-26; no app change yet.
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
