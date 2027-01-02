# The workout app's look

From Earl, 2027-01-02, with a picture of another designer's fitness app: "Apply this". It builds on [the glass look](../glass/direction.md) and wins over it inside Body where they differ. The picture is another designer's work and is not kept here: we take its layout and feel, and none of its pictures, words or colours.

## Rules

1. **Plain and near black.** One quiet colour behind everything and plain cards a shade lighter, instead of glass on the mountain. In light: warm white, with white cards.
2. **Memoria's orange takes the place of the picture's bronze,** for today, Start, a tick, the goal ring and the screen that is open.
3. **Today opens like the front page of an app:** a greeting by name, the week as tiles, the next session as one large picture with its name on it and a round Start, how much of the week is done as a ring, the two ways to start, then food and sleep.
4. **The large picture is Memoria's own 3D body,** lit from above on black, with the muscles of that workout in orange. No photographs of people.
5. **Every exercise has a small square picture:** its drawing, or the body cut to the muscle it works.
6. **A workout is a list of exercises and one wide Start** that stays in reach of the thumb.

## Why the lift is a table

- Each set is a row with last time's numbers, the weight, the reps and a tick. Last time stays in view, so nothing has to be remembered ([recognition over recall](https://www.nngroup.com/articles/recognition-and-recall/)).
- The tick is 48 px and a row 52 px: people who walk miss small targets more, and targets 20 to 40% larger make up for it ([Schildbach and Rukzio, MobileHCI 2010](https://doi.org/10.1145/1851600.1851619)).
- The search forgives slips and knows short names, and what was done lately stands first ([Baymard on misspelled searches](https://baymard.com/blog/offer-autocomplete-suggestions-for-misspellings)).

## The tokens

`:root:has(.app[data-area="body"])` in `src/styles/theme.css` sets them for Body and its sheets, in light and in dark. `--hero` and `--hero-shade` are the light behind the body and the shade under its words; `--drawing` turns the black drawings white in the dark.
