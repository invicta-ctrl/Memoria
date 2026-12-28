# Proposed change to the specification: Body becomes training and food

**Status: accepted on December 26, 2026. Steps 1 to 4, the data foundation, Today, Train, Eat and Cook, are built.** Pantry and shopping list became one screen, Kitchen, and prices are only the person's own. Reading screenshots still waits for a server. [SPEC.md](../../../SPEC.md) describes the app as built and takes each step as it lands. The layouts picked so far are in [decisions.md](decisions.md). Drawings: [body.html](body.html) and [shots/](shots/), all with made-up data.

## Goal

Open Body and see what to train and what to eat today, why, and what changed because of the last few days. Everything except reading screenshots works offline and without AI.

## Screens

Body keeps its place in the tab bar. Its tabs become **Today, Train, Eat, Progress**.

| Screen | Holds | One main action |
|---|---|---|
| Today | The day as a timeline (runs, meals and gym in time order) under food and session totals, with changes made for you, recovery and a link to What I've learned | Start |
| Train | The week (done, moved, skipped, open), the session with last time's numbers, runs, history with edit and delete | Start |
| Eat | Calories and protein left, carbs and fat, meals, water, then Cook, Pantry and Shopping list | Log |
| Cook (under Eat) | Three ideas with reason, cost and how much of it is known, what you have, what is missing | Cook this |
| Progress (not drawn yet) | 12 weeks of running and strength, sets per muscle, the recovery figure | None |
| What I've learned | Every pattern, why, a switch, "That's wrong" and "Forget" | None |

The 3D figure and its monthly shape move from their own tab into Progress. Every main screen has five states: loading, empty, error, overflowing and normal.

## Runs

A run comes from **screenshots of Runna or Strava**, or is **typed**. There is no GPX import and no GPS recorder in this version.

- One **Add run** flow. Screenshots: pick one or several of the same run.
- The fields that were read are shown to check and correct before anything is saved. A field that was not found stays blank and is never guessed.
- Each run keeps its source (Runna, Strava or typed). A likely duplicate (same day, start and distance within a small margin) is flagged with Replace or Keep both.
- Typing works offline and without AI.

### Where the screenshots are read

**Since this was written the owner has said no Cloudflare for now** ([PLAN.md](../../PLAN.md)), so reading screenshots waits and runs are typed until a server is chosen.

Memoria has no server today, so this needs one. **Recommendation: a small function on the Cloudflare Worker, using Workers AI, behind a private sign-in.** No AI key is ever in browser code.

| Way | Cost | Where the pictures go | Catch |
|---|---|---|---|
| **Worker with Workers AI** (recommended), for example `@cf/google/gemma-4-26b-a4b-it` | Free up to 10,000 neurons a day, then $0.011 per 1,000. A few screenshots a day is expected to stay free (estimate, not measured) | Cloudflare, which [says it does not keep or train on them](https://developers.cloudflare.com/workers-ai/platform/data-usage/). Memoria does not store them | Needs Memoria online. Accuracy on these screenshots is untested |
| Worker calling Claude Haiku 5.5 | $0.10 per million input tokens and $0.50 per million output, well under one US cent a screenshot (estimate) | Anthropic, through the owner's own API account | Needs an API key kept as a Worker secret, and billing |
| On the device | Free | Nowhere | Needs WebAssembly, which the security headers block, a new package and layout rules for each app |

Test the recommended model first on made-up screenshots and on real ones kept out of Git. Switch to Claude only if it reads them badly.

Until there is a server: type the run. A possible stopgap, not drawn, is to copy the text from the screenshot with the iPhone's own text recognition and paste it for Memoria to read on the device.

## Learning

Plain rules, no AI. Every change shows its reason and can be undone, and one that alters the plan waits for a tap. Numbers marked * are starting values to tune, not research findings.

| When | Then |
|---|---|
| One session missed | Offer the next free day that doesn't clash, or let it go. Never two hard sessions stacked |
| More than three missed, or a full week | Ask: repeat last week, skip ahead, or ease back in |
| 7 to 13 days off | About 10% lighter* and one set fewer* |
| 14 to 27 days off | About 20% lighter*, easy runs only for the first week* |
| 28 days or more | Restart light and rebuild |
| The same slot missed 3 of the last 4 weeks* | Suggest the day and time completed most |
| Fewer sessions than planned for 3 weeks* | Suggest a smaller plan |
| Every set at the top of its range with 2 or more reps to spare* | Add the smallest plate step |
| Below the range twice in a row* | Drop the load 5 to 10%* |
| Next long run | At most 110% of the longest in 30 days |
| Muscle worked | Recovery fills over about 72 hours, by sets and effort. The owner's correction wins |

Food learns too: which suggestions are cooked, skipped or swapped, usual meals by time of day, usual spend, and ingredients that keep running out.

- Missed training is never worded as failure. The next step is offered.
- An empty history never counts as missed sessions.
- **Food never changes because a workout was missed.**

## First use

Today asks three things: days a week, equipment, and time since the last regular training. The first week is light. Food targets are the owner's to set, per kind of day, and Memoria gives no medical or diet advice.

## Food, recipes and prices

- USDA FoodData Central (public domain), trimmed and shipped with the app, for search. Own foods for what it lacks, which includes most Filipino dishes.
- Recipes written for Memoria, 15 at first and about 40 later, with nutrition worked out from USDA.
- Prices: the owner's own receipts first, then dated estimates, then "unknown". Every cost says how many ingredients are priced and how old the oldest price is.
- A town typed in settings is enough. No GPS. Allergies and foods to avoid are a hard filter.
- Credits for USDA, Open Food Facts and the World Bank.
- **Barcode is unproven.** It needs the camera (switched off in `public/_headers`), a JavaScript reader (a new package, to be approved), and a connection to Open Food Facts that the current headers block and may need the server.

## Data

- A tested migration from saved data version 1 comes first, with backup to a file and restore. Nothing old is lost.
- With no GPS routes, IndexedDB is no longer required at the start. Move to it before the food diary grows large.
- All state still goes through `DataAdapter`. Sample data stays made up.
- No screenshot, weight, target, location or real log enters the repository.

## Order of work

1. **Foundation:** migration, backup and restore, edit and delete, exercise list.
2. **Plan, Today and Train,** including typed runs. The rules are pure functions with tests for normal, missed and long-gap weeks.
3. **Eat:** food list, diary, own foods.
4. **Cook:** 15 recipes, pantry, prices, shopping list.
5. **Progress** and the recovery figure.
6. **First server:** reading run screenshots, and barcode if it tests well. This waits for the owner's yes to go online, as does trying any of it on a real iPhone.

Changed from the first draft: typed runs moved up into step 2, and screenshot reading comes last because it needs the server. It can move earlier if the server does.

## To confirm

- "The workout app" means Memoria's Body area with its food panel.
- Daily food numbers for rest, training and heavy days.
- Food budget: per meal, day or week, and for how many people.
- Which days and times can really be trained, and with what equipment.
- Foods to avoid, and what there is to cook with.
