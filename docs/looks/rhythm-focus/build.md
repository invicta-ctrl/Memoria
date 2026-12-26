# How to build Rhythm and Focus exactly as drawn

For the session that builds task 13. The rules are in [spec-change.md](spec-change.md), the look in [studio/direction.md](../studio/direction.md). This file holds Earl's words, the measurements and the steps. Nothing of it is built yet.

## What Earl asked for, in Earl's words (2026-12-26)

| Time | Words | About |
|---|---|---|
| 14:36 | "More formal and modern", "I want palantir/anduril design langiage mixed with Apple HIG" | The whole app |
| 15:35 | "Use this as reference for the focus and rhythm region" | Five pictures of the habit app Grit, in [refs](refs/) |
| 15:42 | "Build it exactly like that" | The seven drawings in [shots](shots/), with the RCA Thesis row counting finished tasks instead of cylinders |
| 15:46 | "As sample data or real? If sample yes for real no" | Whether the thesis comes back into Focus |
| 15:50 | "I aant you to build exactly waht you showed me on the regions based on my requirements. Especially the screenshot i sent now" | The handoff |
| 13:49 | "also merge to main when each functionalities are finished. Make sure to use sonnet 5.6 high reasoning writer instead of opus" | How to work |

The refs are another app's screens, cut to the app so that no person shows. They are there for structure and behaviour only: never copy that app's artwork, name or colours into Memoria, and never ship them.

## What each reference shows

- [Today, filling](refs/grit-today-filling.jpg) and [one habit](refs/grit-habit-sheet.jpg): a row fills as progress grows, with a ring and a plus; the sheet has the big ring, minus and plus, skip, undo and one button that finishes the rest.
- [Today, all done](refs/grit-today-all-done.jpg): finished days are solid circles joined by a line; each finished row is full, with a check.
- [Statistics, month](refs/grit-statistics-month.jpg) and [week](refs/grit-statistics-week.jpg): a ring for each day, joined streaks, four numbers for the last 30 days, a grid of habits by day, and the year below.

## Measurements

Drawn at 390 px wide; the drawings are 2x, light on the left and dark on the right. The exact source is [source/screens.mjs](source/screens.mjs) and the colours [source/lib.mjs](source/lib.mjs). The drawings use Inter; the app uses the system font at the same sizes.

| Part | Size |
|---|---|
| Page | 16 px at the sides, 16 px between blocks, 8 px between rows; content 358 px wide |
| Round header buttons | 44 px, icon 21; card colour, 1 px line in dark |
| Heading | Two lines of 34 px, line height 1.12, spacing -0.8 px: the first regular in `--title-soft` (light drawings use `--text-2`), the second bold; 15 px line under it, 6 px below |
| Week | 86 px high, seven equal columns. Label 12 px, 10 px from the top; 7 px under it a 36 px circle with a 15 px semibold number. Ring line 4 px. Joining line 4 px thick, centred on the circles. Today: a pill the width of its column less 2 px, radius 18, filled `--accent`, words and ring in `--on-accent` |
| Row | 72 px high, radius 20. Icon 26 px, 16 px from the left; 14 px gap; name 17 px semibold, line under it 14 px, 2 px apart; side text 13 px medium; round button 44 px, 12 px from the right, ring line 4 px, mark 16 px |
| Row fill | From the left to the share, square edge, amber to orange (`--accent-2` to `--accent`); words and icon over it in `--on-accent`, the line under the name at 86% of it |
| Row done | Whole row in `--surface-3`, icon filled, round button filled with `--text` and a 20 px check in the page colour |
| Grey for done days | `--text` at 74% over `--bg` in light, 80% in dark. Number on it in `--surface-1` in light, `--bg` in dark. Ring track: `--text` at 11% over the card in light, 17% in dark |
| Cards | Radius 22, 16 px inside, 1 px line in dark only |
| Sheet | Radius 28 at the top; handle 38 by 5; round buttons 44; name 28 px bold; ring 210 px with an 18 px round-ended line; number 64 px semibold; unit 17 px; minus and plus 56 px; Skip, Move and Undo 50 px with a 12 px label; main button 56 px high, 17 px bold, filled as a row |
| Month | Cells 44 px high, circles 34 px, title 20 px bold, weekday letters 12 px. Today is orange. In Focus a day ahead with something due has a 1.5 px ring |
| Four numbers | Two by two in one card split by 1 px lines; number 28 px bold, unit 15 px, label 14 px, icon 20 px in `--text-3` at the top right |
| Week grid | Rows 40 px, circles 22 px, columns 30 px. Focus uses 24 px squares, radius 8, with the count inside, darker for more |
| Year | Rhythm: two columns of 8 px squares for each month, 2.4 px apart, stronger for more done, today orange. Focus: one bar for each month, 16 px wide, radius 4, its number above, this month orange |
| Dark page | A warm light from the top right corner (`--glow`) |

Colour rule: orange is today and what is still filling, grey is done, red text is overdue. Habits and projects are told apart by icon and name.

## Before starting

1. The look needs the studio tokens of `feat/design-tokens` (`--accent-2`, `--accent-fill`, `--title-soft`, `--card`, `--glow`). Merge them into this branch before the screens. Merging Rhythm to `main` before them would put it live in the old colours.
2. `feat/device-sync` changes the same files in `src/core`: keep edits there short, and merge `main` in often. Whoever merges second takes the next saved-data version.
3. `src/styles/**` and `src/components/**` belong to `feat/design-tokens` until it is merged.

## Step 1: Rhythm's data

1. `src/core/types.ts`: extend `Habit` with optional `icon`, `target`, `unit`, `step`, `days`, `startedOn`, `archivedOn`; add `HabitLog { id; habitId; date; amount?; skipped? }`; `RhythmState.logs: HabitLog[]`. Put the fixed icon names in core as a const list `HABIT_ICONS` with type `HabitIcon`: moon, barbell, fork-knife, note, focus, wind, study, drop, book, list, run, heart, sun, pill, leaf, music, pencil, phone, bed, star. Old saved habits without an icon must draw fine (the screen falls back to star).
2. New file `src/core/habits.ts` for all rules, pure and small (another branch, feat/device-sync, is changing data-adapter.ts, rows and commands at the same time, so keep every edit in those files short and separate):
   - `habitDay(data, habit, day)`: `{ planned, done, skipped, amount?, target?, unit?, share }`. For a habit whose autoTick includes 'sleep.logged', amount is that day's logged hours, target SLEEP_GATE_HOURS, unit 'h'. A done day with a target but no log amount counts as the full target. `share` is 0 to 1, 1 when done.
   - `habitStart(data, habit)`: startedOn, else the earliest day in its history or logs, else undefined (never started: count it from today).
   - `plannedOn(data, day)`: the habits that count that day (rules in the change: started, not archived, weekday, not skipped; done anyway counts). A past day before a habit's start does not count. Archived on day X: not counted from X on.
   - `shownOn(data, day)`: what the day's list shows: planned plus skipped ones, in saved order.
   - `habitStreak(data, habit, today)`, `habitBest(data, habit, today)`, `fullDay(data, day)`, `fullDayStreak(data, today)`, `fullDayBest(data, today)`, `successRate(data, today, days | null, habitId?)` giving `{ done, planned, percent }`, null days meaning everything.
   Work out years of history without being slow: build Sets once, do not scan arrays inside day loops.
3. Commands in `src/core/commands.ts`, exactly as the change's table: habit.toggle (extended), habit.add, habit.set, habit.skip, habit.save, habit.archive. Amounts are rounded to 2 decimals. Put the logic in `src/core/habits.ts` as pure functions and keep the switch cases to a line or two. `target` over 0 and up to 100000, `step` over 0 and up to target, `unit` 1 to 12 characters after trimming, `label` 1 to 60 characters. Error messages are written for the person, in the tone of the others. habit.save keeps history, logs and autoTick on an edit; removing the target keeps history. A new habit gets startedOn today. Raising or lowering a target later must not rewrite past days; re-evaluate only today's amount.
   Auto-ticking in neural-bus.ts keeps working: ticking a skipped day takes the skip back. Commands must run again on newer data with the same result (sync replays them), so nothing may depend on what the screen showed.
4. Migration: one version up in migrate.ts. Add `logs: []`. A sample habit is upgraded only while its id and old label are still the sample's: habit-water 'Drink 3 liters' becomes 'Drink water', target 3, unit 'L', step 0.25; habit-read 'Read 20 minutes' becomes 'Read', target 20, unit 'min', step 5; habit-study target 5, unit 'problems', step 1, days Monday to Saturday; habit-deepwork days Monday to Friday; all ten get their icon. No history changes. Add 'rhythm.logs' to ROWS in data-adapter.ts.
5. `src/core/seed-data.ts`: the same shape for a fresh start, history as today, plus a few made-up logs so the sample shows it: today water 1.75, reading 5, study 4; one skipped day of water and a few partly done days in the last weeks. Today must not already be all done. Keep it deterministic.
6. Everything that counts habits uses the new rules, so a day with a habit not planned is counted right: `consistency` and `habitsDoneOn` in rules.ts (total is the planned count), the manifest badge, Pulse's logic and index, and Home.tsx (smallest possible edit, another branch is rebuilding Home). The current Rhythm screen must keep working until the next step replaces it: show planned habits, and streaks from habitStreak.
7. Tests in `tests/unit/habits.test.ts`: every rule and refusal in the change; streaks over skipped and unplanned days, over month and year ends; target reached and lost again; two devices adding amounts (run the two commands in both orders); toggle, skip and undo; archive and bring back; migration from version 5 with real history kept, and a renamed or changed habit left alone; sleep's derived amount. Fix the existing tests that name the old labels or a fixed version number, without weakening them.
8. Update SPEC.md (commands table, derived values, a line in the regions table, saved-data version where it is named) and CHANGELOG.md's Unreleased with one entry.

## Step 2: Rhythm's screens

Use src/core/habits.ts and the habit commands of step 1; put no rule in a screen. Change only src/regions/rhythm/**, tests/unit/rhythm*, tests/e2e/rhythm*. Do not edit src/styles/** or src/components/**: another branch owns them. If something shared is missing, make it inside the region and list it in your report. Use token names only (--accent, --accent-2, --accent-fill, --on-accent, --tint, --title-soft, --card, --card-line, --surface-3, --fill, --text, --text-2, --text-3, --tab, --radius-*, --text-*). If a grey for "done" circles is needed, mix from --text and --bg with color-mix.

1. **Files:** index.tsx (route: today, or `#/rhythm/statistics`), Today, Week, HabitRow, HabitSheet, HabitForm, EditHabits, Statistics, Month, WeekGrid, Year, Ring, icons (Phosphor through the same `?raw` way as src/components/icons.tsx; outline when idle, filled when some or all is done). Remove what they replace. Keep ResetTimer and the sleep form's behaviour, restyled: the reset timer is the card at the bottom of the drawing, and shows its ring and clock only while running; the sleep form lives in the sleep habit's sheet.
2. **Week and rows, to share with Focus later:** `Week` takes days with `{ day, share | null, due? }`, today and the selected day; `FillRow` takes icon, title, subtitle, side text, share, done, an action and an onOpen. Put both, Ring, Month and the statistics tiles in src/regions/rhythm/parts/ with no habit words in them, so Focus can import them.
3. **FillRow:** 72 px high, radius 20. The fill is a layer from the left with the row's share, `--accent-fill`; the words are drawn once for real and once more, aria-hidden, inside the fill in --on-accent, clipped at the same edge, so every letter is readable on both sides. Do it with clip-path or an overflow layer, not by measuring in script. Done is a full --surface-3 row with a round check in --text. The fill moves with a transform or clip-path transition over --dur-slow, none under reduced motion.
   The whole row opens the habit (one real button whose ::after covers the row); the round 44 px button beside it is a sibling with its own name: "Add 0.25 L to Drink water", "Mark Plan tomorrow done", "Drink water: done, open". Never nest buttons. The row's name is the habit alone; the state and streak are its description, as today.
4. **Round button:** amount: adds one step, never over the target in one tap (the last step is what is left). Just done: toggles. Ticks itself: a check when done (opens the sheet), else an arrow that goes to where the tick comes from: sleep opens its sheet, Train goes to Body, Fuel to Body's Eat, note to Notes, deep work to Focus, reset starts the timer below and brings it into view.
5. **Heading:** two lines, "Rhythm" light (--title-soft) and "6 left today" bold, then "3 of 9 habits done". When all is done: "All done" and "for Saturday", then "9 of 9 habits, three full days in a row". The h1 keeps the word Rhythm for screen readers, and the change is announced once in a polite live region. With another day picked: "Rhythm" and "Wednesday, 23 December", then how many were done. No habits planned: one line and New habit.
6. **Week:** Monday to Sunday of this week. Rings by share, full days solid and joined by a line, today (or the picked day) as the orange pill, today marked by a thin ring when another day is picked. Past days are buttons with names like "Tuesday 22, 9 of 9 done"; days to come are plain text.
7. **Habit sheet** (shared `Sheet`): as drawn, with Statistics and Edit beside the title if the shared header allows, else as the first row of the body. Ring 210 px, number at --text-hero, tap it to type (an input with the right inputMode, saved on Enter or blur, refusals shown). Minus, plus, Skip or "Don't skip", Undo (undoes step by step what was changed since the sheet opened; disabled when there is nothing), one orange button "+1.25 L to finish", or "Mark done", or "Done" as a quiet state when done. Last 7 days ending on the shown day. Undo sends the opposite commands; it never writes state itself.
8. **New, edit, archive:** as in the change. Icons are a radio group of 44 px buttons with names. Days are seven toggles, with Every day as the start. A form with unsaved words keeps them until saved or closed. Archive asks nothing, says what it does, and offers Undo.
9. **Statistics:** as drawn: a picker for all habits or one (native select dressed as the row), the month with earlier and later (no later than this month), the period select on the right of the heading (Last 30 days, Last 90 days, Everything), four tiles, the week grid with earlier and later weeks, the year in days as one SVG with a text summary for screen readers. For one habit: its own ring share per day, streak, best, days done, success rate. A table's meaning must not depend on colour: cells have a text for each state. "Empty is before you started" stays honest: nothing before habitStart.
10. **Sizes:** 390 as drawn; 320 with no sideways scroll and no cut words (side text may drop under the subtitle); from 1100 px two columns: the rows on the left, and the week's grid and four tiles on the right.
11. **Tests:** rewrite tests/e2e/rhythm.spec.ts for the new screens, keeping what the old ones protected (reload, sleep rule, reset timer following the clock, axe, targets, overflow, light and dark, reduced motion), and add: add steps to done and undo back; type an amount; skip keeps the streak; a past day corrected; new habit with amount and days; edit; archive and bring back; statistics for all and one; keyboard only through one habit. Unit tests for new logic in the region.
12. Update SPEC.md (Rhythm's row in the regions table, routes), CHANGELOG.md, and nothing else in docs.

Then take real screenshots at 390 px in light and dark of today, all done, the water sheet, statistics and new habit, and of today at 320 and 1440, with the clock at Saturday 26 December 2026, 14:00. Hold each beside its drawing and fix what differs in size, gap, weight, colour or line. Only then open the pull request, with the pictures and what still differs. Merge when every CI job passes on its latest commit, then show Earl the real screens.

## Step 3: Focus's data, on its own branch from `main`

1. `Task` gets optional `target`, `unit`, `step` and `amount`. `task.add` and `task.update` take the first three, all or none, null to take them away, with the same limits as a habit's. `task.progress` takes `by` (adds or takes away, down to 0) or `amount`.
2. An amount at its target finishes the task through the same path as `task.complete`, so the Mind node, the deep work tick and a linked priority still follow. Undo opens it again, as Home's undo does.
3. Rules in `src/core/focus.ts`, tested: a day's share (tasks due that day and finished by the end of it, out of all due that day); a project's share (finished out of all but parked); finished, on time, days in a row with something finished, overdue, tasks finished per project and day, and per month. A task's last saved due date is the one that counts.
4. **The thesis, sample only.** `src/core/visible.ts` keeps hiding project `rca-thesis` everywhere. Focus alone gets a row from the sample tasks `task-rca-1` and `task-rca-2` while each still has the sample's title, no one it was handed to, and the sample's distance between `createdAt` and `due`. New tasks get ids with a time in them, so they never match. If either was renamed, moved or handed over, or any other task sits in that project, leave the whole row out. The row counts finished tasks, never cylinders, and opens nothing that can edit it. The sample has no finished thesis task yet: add made-up finished ones to the seed, so the row fills as drawn on a fresh start, and say in the pull request what a device with older sample data shows.

## Step 4: Focus's screens

Use the parts of step 2 (`Week`, `FillRow`, `Ring`, `Month`, the four numbers) without changing them.

1. **Today** (`#/focus`): Statistics on the left, New task on the right; "Focus" and "1 left due today"; "1 of 2 done, and 1 overdue"; the week; tabs Today, Projects, Calendar; rows with overdue first (its line in `--danger`), today, what comes next, then what was finished today; the Kawing & Co. card with four places, "3 of 4 active" and what is left before the limit; Projects with See all.
2. **Rows:** icon of the project; "STEELDES, Monday, 3 of 8", or "With" and the name when it was handed over. With an amount the button adds a step; without one it finishes the task. A project row opens the project, with its next due day at the side.
3. **One task:** as the habit sheet, with Move for the due day in place of Skip, and Due and With below. Without an amount: no ring, "Mark finished", and "Add an amount". Editing keeps every field of today's form.
4. **Statistics** (`#/focus/statistics`) as drawn, for all projects or one.
5. Projects and Calendar keep what they do now, in the new rows. `#/focus/new`, `#/focus/task/<id>` and `#/focus/calendar` keep working, and so do the four-task limit, handing over, Astral pointers and the notes that name the next deadline.
6. Tests and pictures as in step 2, against focus-today, task-sheet and focus-statistics.

## Checks for every step

`npm run typecheck`, `check:tokens`, `test`, `build`, `check:budget`, `test:e2e`, and the three document checks in AGENTS.md. Made-up data only. On the laptop, app code is written by Claude Code with `claude-sonnet-5-6` at high effort, never Opus, and at most three writers run at once.
