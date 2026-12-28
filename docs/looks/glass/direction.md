# The glass look: every screen on one mountain

From Earl, 2026-12-28. It builds on [the studio look](../studio/direction.md) and wins over it where they differ. What the studio look says about the figure, the orange, contrast, targets and showing only what Memoria knows still holds.

## Earl's words

With a seven second recording of another designer's fitness dashboard: "I like this design", then "Keep Memoria's orange". On our drawing of Body made from it:

> this type of design should be embedded to the theme token css, i love this kind of design i want this to be applied to the entire memoria

> i want you to use real assets as much as possible, like a real mountain in the backgrond

The recording is another designer's work and is not kept here. We take its feel: a photograph behind everything, glass on top of it, talking headlines, thin numbers, and charts that draw themselves. None of its pictures, words, colours or screens.

## Rules

1. **One photograph for the whole app.** It stays still while the page moves, has a light and a dark version, and is never repeated inside a card. Where it comes from: [public/icons/look](../../../public/icons/look/README.md).
2. **Cards are glass.** See-through, with a thin line around and the photograph blurred behind. Never glass on glass: what sits inside a card is a tint (`--well`), and a card inside a sheet is `--pane`.
3. **Long or many lists use `--row`:** the same glass, thicker, with no blur, so a phone does not draw twenty of them.
4. **The headline talks.** A light line that names the place and a bold line that says what is true now: "Body", "One session left". The bold line comes from real data. With nothing to say it is left out.
5. **Numbers are large and thin,** weight 300, tabular. Their unit is small beside them.
6. **Marks are black or white** (`--mark`). Orange is for the one main action, the current choice, a working muscle and the newest thing in a chart.
7. **Motion once, on arrival.** Cards rise a few pixels one after the other, the headline sharpens, bars and lines grow from nothing. A card never fades in, because a card that is fading has no glass. Nothing loops except the running figure and the slow turn of the body, and both have a button that stops them.
8. **Little text stands on the bare photograph:** headlines, group titles and one-line notes. What does is measured against the photograph behind it, at least 4.5 to 1.
9. **Reduced motion, reduced transparency, higher contrast and the "solid" switch in Core** turn off the movement, or the photograph and the glass, and change nothing else.
10. **The photograph and the 3D body are never part of the first load** that `npm run check:budget` counts.

## The tokens

`src/styles/theme.css` holds them all; a screen names a token and has no value of its own.

| Token | What it is |
|---|---|
| `--scene`, `--veil` | The photograph, tall or wide by the shape of the window, and the shade that keeps text at the top readable |
| `--card`, `--card-line`, `--blur` | The glass of a card, its line, and the blur behind it |
| `--row`, `--well`, `--pane` | Thicker glass for lists; a tint inside a card; a card inside a sheet |
| `--mark`, `--mark-soft` | What charts, bars and meters are drawn in |
| `--quiet`, `--quiet-shadow` | The chosen part of a control that is not the page's main choice |
| `--text-headline`, `--weight-light`, `--weight-num`, `--track-tight` | The headline and the thin numbers |
| `--ease-out`, `--dur-arrive`, `--dur-grow`, `--arrive-*` | The arrival |
| `--figure-*` | The skin, shorts and light of the 3D body |

## Body

Body follows the approved drawing: Today, Train with Strength and Runs, Eat, and Progress. The moving body is one 3D file and one drawing surface, loaded after the page: the still pictures of the figure stand there first and stay when there is no 3D.
