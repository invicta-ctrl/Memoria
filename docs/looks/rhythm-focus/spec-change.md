# Change to the specification: Rhythm and Focus as rows that fill

**Status: accepted on 2026-12-26.** Earl sent five screenshots of a video about the habit app Grit: "Use this as reference for the focus and rhythm region". Seven drawings followed, in the [studio look](../studio/direction.md), and Earl answered: "Build it exactly like that". We take the structure and the way it is used, never the other app's artwork, name or colours. Everything in the drawings is made up.

Rhythm is built first, then Focus, one pull request each.

## The look

- **Orange is now:** today, and what is still filling. **Grey is done.** Nothing else is coloured. Habits are told apart by icon, name and place, not by a colour each.
- **A row fills** from the left with its share. Text stays readable on both sides of the edge: `--on-accent` over the orange, `--text` over the rest.
- **When all is done** the heading says so, the day's circle fills and its line joins the days before it. No confetti.
- Only tokens from `theme.css`, system type, 44 px targets, light and dark, reduced motion.

| Screen | Drawing |
|---|---|
| Rhythm, today | [rhythm-today](shots/rhythm-today.png), [all done](shots/rhythm-all-done.png) |
| One habit | [habit-sheet](shots/habit-sheet.png) |
| Rhythm, statistics | [rhythm-statistics](shots/rhythm-statistics.png) |
| Focus, today | [focus-today](shots/focus-today.png) |
| One task | [task-sheet](shots/task-sheet.png) |
| Focus, statistics | [focus-statistics](shots/focus-statistics.png) |

# Rhythm

## What a habit holds

| Field | Meaning |
|---|---|
| `label`, `detail`, `icon` | Its name, a few words, and one of a fixed set of icons |
| `target`, `unit`, `step` | Optional and together: 3, "L", 0.25. Without them it is done or not done |
| `days` | Weekdays, 0 is Sunday. Absent means every day |
| `startedOn`, `archivedOn` | Days before the first and from the second on are not counted |
| `autoTick`, `history` | As before. `history` stays the one record of done days, and no day in it is ever dropped by this change |

`rhythm.logs` holds one record for each habit and day that has an amount or was skipped: `id` (`<habit>:<day>`), `habitId`, `date`, `amount?`, `skipped?`. They are records of their own, so two devices can bring theirs together.

## Rules

- **Done:** an amount at or over the target puts the day in `history`; an amount under it takes the day out. An older done day without an amount counts as the full target.
- **Planned:** a habit counts on a day when it had started, was not archived, the weekday is one of its days, and it was not skipped. A day done anyway counts too.
- **A full day:** at least one habit planned, and all of them done.
- **Streaks** pass over days that were not planned or were skipped: these neither break nor add. Today does not break one while it is open. The same holds for full days in a row.
- **Success rate:** habits done out of habits planned, over the chosen days, never before the first one started.
- **Skip** is for a habit not done yet. Adding an amount or marking it done takes the skip back.
- **Habits that tick themselves** keep doing so and take no target. Sleep shows the hours from the sleep log against its 8 hours, and fills with them. The others show where their tick comes from, and their button goes there.
- **Archiving** keeps every record, and the habit can be brought back. Nothing deletes a habit.

| Command | Fields | Refused when |
|---|---|---|
| `habit.toggle` | `habitId`, `date?` | Unknown habit. With a target, done sets the amount to the target and undone clears it |
| `habit.add` | `habitId`, `by`, `date?` | No target, or `by` is 0 or not a number. It adds, or takes away down to 0, so that amounts from two devices add up |
| `habit.set` | `habitId`, `amount`, `date?` | No target, or an amount outside 0 to 100,000 |
| `habit.skip` | `habitId`, `skipped`, `date?` | It is done that day, or not planned for it |
| `habit.save` | `habit` (with `id` to edit) | No name, a name twice, an unknown icon, target, unit and step not all there or out of range, days empty, twice or not 0 to 6, a target on one that ticks itself |
| `habit.archive` | `habitId`, `archived` | Unknown habit |

Saved data moves up one version: `rhythm.logs` starts empty, and the ten sample habits, when they are still the sample ones, get their icons, amounts and days. No history changes.

## Screens

- **Today** (`#/rhythm`): Statistics on the left, Edit habits and New habit on the right; the heading; the week from Monday; one row for each habit planned that day; the mental reset timer. A past day of the week can be picked to look at it and correct it; days to come cannot.
- **A row** opens the habit. Its round button does the one next thing: adds a step, marks it done, starts the reset, or goes where the tick comes from. The number of days is the streak.
- **One habit:** the ring with the amount, which can be typed; minus and plus; Skip; Undo, for what was changed since it was opened; one button that finishes the rest; the last 7 days. Sleep has its hours and quality form here.
- **New and edit:** name, icon, "Just done" or an amount with unit and step, days, and Archive when editing. Edit habits lists all of them, with the archived ones to bring back.
- **Statistics** (`#/rhythm/statistics`): all habits or one; the month with a ring for each day; four numbers for the last 30 days, 90 days or everything; the week as a grid; the year in days.

# Focus

- **Rows:** overdue first, then today, then what comes next, and what was finished today. A task fills only when it has an amount Earl gave it, such as 3 of 8 problems. Without one it is finished or not. An amount that reaches its target finishes the task.
- **Projects** fill by tasks finished out of all their tasks. Parked tasks are not counted.
- **The week and the month:** a day is full when everything due that day was finished by then. Days ahead with something due have a thin ring.
- **Statistics:** finished, finished on time, days in a row with something finished, overdue now; tasks finished for each project and day of the week; and each month of the year.
- **Stays:** at most four active Kawing tasks, shown as four places; delegation; the Projects and Calendar tabs; next deadlines; notes that name the next deadline.
- **RCA Thesis** shows only from the sample records that nobody changed, and fills by tasks finished, not by cylinders. Earl, 2026-12-26: "If sample yes for real no". A thesis task that was added, renamed, moved or handed over stays hidden and saved, and nowhere else in the app shows the thesis ([PLAN.md](../../PLAN.md)).

| Command | Fields | Refused when |
|---|---|---|
| `task.add`, `task.update` | Also `target`, `unit`, `step`; null takes them away | Not all three, or out of range |
| `task.progress` | `taskId`, and `by` or `amount` | No target, or a task that is not active |
