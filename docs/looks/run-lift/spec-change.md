# Change to the specification: your own workouts, set by set

**Status: accepted on 2026-12-26, then narrowed by Earl the same day.** Earl first said "Build as drawn", then: "I dont need the prebuilt workout plan now, i can kust manually customize each and list which workout and how reps and sets i should do and set my rest time and it calculates my total workout time for that session." So part 1 is built now, and part 2 is parked. It builds on the accepted [Body change](../body/spec-change.md) and `feat/body-today-train`. Everything in the drawings is made up. What was studied is in [research.md](research.md).

# Part 1: build now

## Goal

Write a workout once: exercises in order, sets, reps, weight and rest. See how long it takes while writing it. Then do it set by set.

## Screens

| Screen | Holds | One main action | Drawing |
|---|---|---|---|
| Train | Saved workouts, each with its time and days, a Start and an Edit; then runs and what was done | New workout | Follows Body's lists |
| Workout builder | Name, total time, one rest for all, exercises, days of the week | Save workout | [dark](shots/builder-dark.png), [light](shots/builder-light.png) |
| Lift | One exercise at a time, last time's sets, weight and reps, rest, what is next | Done, rest | [dark](shots/lift-dark.png), [light](shots/lift-light.png) |
| Finish | The week as a ring, weeks in a row, how hard it was, what is next | Finish | [dark](shots/finish-dark.png), [light](shots/finish-light.png) |
| Today | The week as a strip, today's workouts with Start first, then the day in time order | Start | [dark](shots/today-dark.png), [light](shots/today-light.png), without the race and readiness boxes |

The tabs stay Today, Train, Eat, Progress. Today's first design, a timeline under three totals, gives way to this one ([side by side](shots/today-before-after.png)).

## The builder

- **Exercises:** pick from the list or type a new name. Move up, move down, copy or remove. One is open at a time; the others show one line, such as "3 × 10 · 45 kg · rest 1:30".
- **For each:** sets, reps or seconds, weight (may be empty), rest. Every number can be typed or stepped. Rest starts as the workout's rest and can differ for one exercise.
- **Total time** changes with every edit.
- **Days:** none, one or several, each week. A workout with no day can still be started any day.
- **Saved workouts** can be started, changed, copied and deleted. Deleting one keeps every session already done with it.
- An unfinished workout is kept on the device until it is saved or discarded.

## Total time

An estimate, always shown as "About 25 min". The assumptions, kept in one place in the code:

| Part | Counted as |
|---|---|
| A set with reps | 4 seconds for each rep |
| A set by time | Its seconds |
| Between sets | The rest of that exercise. None after its last set |
| Between exercises | The rest of the exercise just done, and at least 1 minute to change over |
| Warm-up | Not counted |

It is rounded to the nearest minute, and never under 1 when there is a set. Example: 4 exercises of 3 × 10 with 1:30 rest is 4 × (3 × 40 s + 2 × 90 s) + 3 × 90 s = 1,470 s, about 25 min.

## Doing it

- The weights and reps are exactly what was written. Memoria changes none of them by itself. It shows last time's sets beside them.
- Done starts that exercise's rest. The clock counts from the time of day, so it is right again after the phone was locked. Rest can be skipped, or changed for this session.
- A set can be skipped, and an exercise further down can be opened first.
- Nothing is lost on a reload, a tab switch or a locked phone, until it is finished or discarded.
- Finish saves what was marked done, with the real minutes and how hard it was.
- **Weeks in a row:** a week counts when every workout set for it but one was done. Rest days never break it. It shows only when workouts have days.

## Runs

As accepted before: added by hand with a distance and a time.

## Data

`body.workouts` holds the saved workouts: a name, a rest, and items with an exercise, sets, reps or seconds, a weight and a rest of its own. Setting a day writes the weekly split, which points back to its workout, so Home, the calendar and the week keep working. Saved data goes up one version, with an upgrade that turns lift days already in the weekly plan into saved workouts. An unfinished workout and an unfinished session are drafts.

## Taken off the screens for now

The three first-use questions and the week they made, "Changed for you", "Waiting for your tap", the question on how to pick up after a break, and "What I've learned". Their rules stay in the code, with their tests, for part 2.

## Order of work

One pull request each, merged when its checks are green. Code by Sonnet 5.6 at high effort, as Earl asked.

1. The builder, its total time and Train.
2. Lift and Finish.
3. Today.

# Part 2: parked, not to be built until Earl asks

Everything below was proposed and drawn on 2026-12-26 and is kept for later. Where it differs from part 1, part 1 wins.

### Goal

Pick how many runs and lifts a week, and get one week where they do not fight. Open Body and start today's session in one tap. With a race date, the weeks lead up to it.

Eat and Cook are not part of this.

### Screens

| Screen | Holds | One main action | Drawing |
|---|---|---|---|
| Today | The week as a strip, today's sessions, how ready you are, days to the race, then the day in time order | Start | [dark](shots/today-dark.png), [light](shots/today-light.png) |
| Design your week | A live picture of the week, three ready-made weeks, steppers for runs, lifts and BJJ, rest days, the long-run day | Use this week | [dark](shots/design-dark.png), [light](shots/design-light.png) |
| Plan | Weeks to the race by phase, then this week's list | None; a row opens its session | [dark](shots/plan-dark.png), [light](shots/plan-light.png) |
| Run, before | Effort drawn over time, the steps in words, a heat line | Start | [dark](shots/run-before-dark.png), [light](shots/run-before-light.png) |
| Run, during | One big countdown, the effort in words, what is next | Pause | [dark](shots/run-live-dark.png), [light](shots/run-live-light.png) |
| Lift | One exercise, last time's sets, weight and reps, rest, swap, what is next | Done, rest | [dark](shots/lift-dark.png), [light](shots/lift-light.png) |
| Finish | The week as a ring, weeks in a row, how hard it was, what is next | Finish | [dark](shots/finish-dark.png), [light](shots/finish-light.png) |

**Look:** Memoria's own tokens and pieces. A run is blue (`--accent-focus`) with a round mark, a lift is Body's green with a square mark, so color is never the only sign. Loading, empty, error and overflowing states follow the same pattern as Body's other screens and are drawn during the build.

### What it replaces

| Decided before | Now |
|---|---|
| Today is "Day as a timeline" | Today's sessions come first, and the timeline moves under them as "Your day". [Side by side](shots/today-before-after.png) |
| Three totals on top of Today: calories left, protein left, sessions | Sessions stay, as "0 of 2 done" and in the strip. The food numbers move to Eat |
| Tabs Today, Train, Eat, Progress | Train becomes Plan. Everything on it stays: moving, letting go, history and Add a run move below the week's list |
| Recovery bars on Today | One word for legs in the readiness box, which opens the bars and the person's own correction |
| Runs are a log, typed or read from screenshots, no GPS recorder | Unchanged. A guided run is only a timer with steps. The distance is typed at the end, or left out |

### Planning rules

Plain rules, no AI. Each change says why and can be undone. Numbers marked * are starting values to tune, not findings.

#### Building the week, in this order

1. Rest days stay empty. There is always at least one.
2. The long run goes on its day.
3. The hard run goes at least 2 days from the long run, on both sides.
4. Heavy legs go at least 48 hours before the hard run and the long run.
5. BJJ is a hard day that the person places. It counts like a hard run for rules 3 and 4.
6. Upper body goes next to, or on the same day as, an easy run. Never two hard sessions in one day, and never more than two sessions.
7. If it cannot all fit, it says which rule bends and what to drop. It never bends one silently.

What the numbers mean:

| Runs | Kinds | Lifts | Kinds |
|---|---|---|---|
| 1 | Easy | 1 | Full body |
| 2 | Easy, long | 2 | Full body with heavy legs, upper |
| 3 or 4 | One hard, one long, the rest easy | 3 | Upper, legs, upper |
| 5 or more | Up to two hard, one long, the rest easy | 4 | Upper, legs, upper, light legs |

No hard run in the first 4 weeks* of running, or after 4 weeks* off. That run is easy instead.

Ready-made weeks, with the long run on Sunday:

| | Mon | Tue | Wed | Thu | Fri | Sat | Sun |
|---|---|---|---|---|---|---|---|
| 2 runs, 2 lifts | Rest | Full body | Rest | Easy run | Upper | Rest | Long run |
| 3 runs, 2 lifts | Upper | Hard run | Rest | Full body | Rest | Easy run | Long run |
| 3 runs, 3 lifts | Upper | Hard run | Rest | Legs | Rest | Easy run, upper | Long run |

#### Changing the week halfway

What is done stays. Only the days ahead are planned again, with the same rules. If fewer sessions fit, easy ones go first.

#### A missed session

Keep the long run, then the hard run, then legs. Drop easy runs and extra upper work first. A session moves only to a day that breaks no rule. If there is none, it is let go, in neutral words. After a full week off, the accepted break rules apply.

#### Weeks to a race

Distances: 5 km, 10 km, half marathon, marathon, or no race.

| Phase | Length | What changes |
|---|---|---|
| Base | What is left, about a third* | Mostly easy. The long run grows. Lifts at normal effort |
| Build | About a third* | One hard run a week. Lifts heavy |
| Race pace | 2 to 3 weeks* | Parts of the long run at the planned race effort. Lifts hold, no new weights |
| Taper | 1 week for 5 and 10 km, 2 for longer | Distance comes down step by step to about half. The number of runs and some fast running stay. Lifts keep the weight with about half the sets. No heavy legs in the last 5 days* |

- Weekly distance grows about 10%*, and every fourth week is about a quarter lighter*.
- No run is more than 10% longer than the longest of the last 30 days. This beats every other number.
- Too little time (under 4 weeks for 5 km, 6 for 10 km, 8 for a half, 12 for a marathon*): it says so, and offers a later date or a plan to finish comfortably. No finish time is ever predicted.
- With no race, weeks go in fours: three that grow a little and one lighter.

#### Readiness

Three facts it has, or that box is left out: last night's sleep if logged, legs from the recovery estimate, and this week's sessions against the last 4 weeks. The result is words:

| Words | When |
|---|---|
| Ready to go | Nothing speaks against it |
| Take it easier | Sleep under Memoria's 6.5-hour mark, or legs still recovering. A hard session offers an easy one instead, with one tap |
| Go easy or rest | Both, or the person says their legs feel heavy |

It never changes a session by itself. No heart rate, no score. With nothing logged there is no card.

#### Weeks in a row

A week counts when every planned session but one was done. Moving one is fine. A rest day never breaks it. One week a month may be set aside for illness or travel. This is a new rule and needs Earl's yes, because the app has no streak for training today.

#### Staying safe

- In high heat a run goes by effort, not pace, with a line to stop on feeling faint or weak.
- Sharp pain, or pain that changes how you run or lift: stop, and see someone if it lasts. It shows once in setup and on a session ended for pain.
- New to an exercise: it starts light, with no jump until two sessions are logged.

### Data

All additions, through `DataAdapter`. Names are proposals.

| New | Holds |
|---|---|
| A `design` plan mark | Runs, lifts and BJJ a week, rest days, long-run day |
| A `race` plan mark | Name, date, distance |
| `run.steps` on a planned session | Minutes, effort and words for each step |
| A `pause` plan mark | A week set aside |
| An unfinished session, kept as a draft | So a reload or a locked phone loses nothing |

The weekly split stays where it is. "Use this week" writes it, after showing what changes and with Undo. Sessions already logged are never touched. Steps, phases, readiness and weeks in a row are worked out, not stored. Whether the saved-data version goes up is settled at step 1, against device storage on `main`.

### Limits to know

- An iPhone web app stops its timer sounds when the phone locks. The screen has to stay on during a guided run, and an installed web app can keep it on by itself [since iOS 18.4](https://bugs.webkit.org/show_bug.cgi?id=254545). The timer counts from the clock, so it is right again after a lock. All of this needs a try on Earl's iPhone before step 6 is called done.
- No live distance or pace, no Apple Watch and no Garmin.

### Order of work, after the look is approved

One pull request each, merged when its checks are green. Written by Sonnet 5.6 at high effort, as Earl asked.

1. **Rules and data:** pure functions with tests for every row above, including weeks that cannot fit.
2. **Design your week.**
3. **Plan,** with the race.
4. **Today.**
5. **Lift.**
6. **Guided run.**
7. **Finish** and weeks in a row.

### Still to come

- The inside slides of the Instagram posts, from Earl. Each new rule gets a row in [research.md](research.md) first, and only what holds up changes the rules here.

### For Earl to confirm

- The new Today, with the timeline lower down.
- Counting weeks in a row, not days.
- Real numbers when setting it up: runs and lifts a week, rest days, and whether there is a race. The app asks; nothing real is written here.
