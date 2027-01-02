# The exercise library

766 exercises with the muscles they work and what they are done on, 242 of them with a drawing of the start and the end, and 258 with steps. Made by `scripts/exercises/build_library.py`, and never edited by hand: change the tables in the script and run it again.

| File | What | From | Licence |
|---|---|---|---|
| `library.json` | Names, muscles, equipment, other names for the search | [Free Exercise DB](https://github.com/yuhonas/free-exercise-db), commit `a304abf2`, read 2027-01-02 | [Unlicense](https://github.com/yuhonas/free-exercise-db/blob/main/UNLICENSE) (public domain) |
| `pictures/*.webp`, `steps.json` | Drawings and steps | [Everkinetic](https://github.com/everkinetic/data), commit `446bb9a3`, read 2027-01-02 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

**The drawings and the steps stay under CC BY-SA 4.0,** apart from the licence of Memoria's own code: whoever passes them on names Everkinetic, links the licence, says what was changed, and keeps the same licence. The app names both sources where they show.

## What was changed

- **Names:** brought into one style, and a few into the name people use ("Pushups" is "Push-up"). The same exercise is there once; stretches and cardio are left out.
- **Muscles:** put into Memoria's 11 groups. Adductors count as quads, abductors as glutes, and traps, lats, lower back and neck as back.
- **The exercises Memoria always had** (`src/core/catalogue.ts`) keep their ids and names, so nothing logged before loses its exercise. The rest are `lib-` and the name.
- **Drawings:** the two frames set side by side, 520 by 260 px, black on white, as WebP. The dark look turns them around with CSS.
- **Which drawing and which steps belong to which exercise** was matched by hand, in `SAME` and `ONLY` in the script. An exercise without a sure match shows the body with its muscles lit instead.

## What was not used

- **The photographs and the texts of Free Exercise DB.** They go back to [exercises.json](https://github.com/wrkout/exercises.json), which does not say where they are from, so the public-domain mark on them cannot be relied on.
- **wger and the exercemus collection:** the licence differs from entry to entry.

## How it is used

`../library.ts` loads the names the first time a screen needs them, never with the app's first load. The service worker keeps them from then on, and each drawing once it has been seen. Picking an exercise copies only its id, name and muscles into the person's own list (`exercise.save` with `add`), so what was logged never depends on this folder.
