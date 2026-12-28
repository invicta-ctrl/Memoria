# The studio look: where Earl wants the whole app to go

**2026-12-28: [the glass look](../glass/direction.md) builds on this page and wins where they differ:** the page is a photograph, cards are see-through, numbers are thin.

From Earl, 2026-12-26, with six pictures. It replaces the warm paper look and the game-style Home and profile ([looks/player](../player/direction.md)), and wins over [the redesign contract](../../redesign/contract.md) where they differ. What that direction says about content still holds: few words, no thesis on Home or the profile, real data or an honest empty state, the life bar.

## Earl's words

> Use a more photorealistic anatomy natural and realistic. More formal and modern.
>
> I want it to be exactly like this.
>
> I want palantir/anduril design langiage mixed with Apple HIG
>
> Run impeccable and hallmark to fix design tokens now

> For the workout app and the launcher theme i want this exact look and feel of UI/UX

## The pictures

Six pictures of fitness app designs by other designers, sent in the chat. They are not kept here. We match the feel, the light, the figure's style and the way the cards are laid out. We do not copy their images, names, slogans or exact screens, and we show no photos of real people.

| Part | Light | Dark |
|---|---|---|
| Page | Cool off-white | Near black, with a soft warm glow from one corner |
| Cards | White, large corners, almost no shadow | Dark and slightly see-through, with a thin line |
| Text | Black. Large two-line headings: the first line light, the second bold | White. The second half of a large heading fades to grey |
| Accent | Amber to orange, for the one main action and the current choice | One solid orange |
| Figure | Matte grey, no face, soft studio light, black shorts | The same, lit from behind in warm light |
| Working muscle | Orange, with visible fibres | The same |

Shared pieces: pill filters, a workout card with the figure on one side and the name, tag and time on the other, a detail screen with the figure on top and a frosted sheet below, three large numbers in a row split by thin lines, thin lines from a muscle to a small label, a floating bar of round buttons, and a week as tall pills.

## Rules

1. **Neutral first.** Greys carry the page. Orange marks the one main action, the current choice and a working muscle, nothing else.
2. **Exact.** Every size, gap, corner and line comes from a token. Numbers use tabular figures. Lines are thin and straight.
3. **Apple's part.** System type and its text sizes, 44 px targets, sheets, light and dark, reduced motion, higher contrast on request.
4. **Contrast wins over the picture.** Text on orange is near black, because white on that orange is only about 2.7 to 1. Orange used as text is darker in light and lighter in dark.
5. **Only what Memoria knows.** No heart rate, blood pressure, calories burned, ratings or claims about AI.
6. **Area colours only where they tell things apart:** the Mind graph, the Network rings, the calendar. Not on cards, icons or page backgrounds.
7. **No toys.** No floating objects, confetti, bounce or purple.
8. **One design.** Home, Body and every other area use the same tokens and shared components.

## The figure

Our own, made for Memoria. The body starts from the MakeHuman base mesh, which is in the public domain (CC0 1.0), as shipped in the `anny` Python package 0.6.2 (`data/mpfb2/LICENSE.md`). The plain head, the muscles, the fibres, the shorts, the poses, the light and the pictures are made for this project with Blender 5.3 as a Python package.

- **Muscle groups:** the eleven the app already counts, each its own layer, so any mix can be lit from real training data.
- **Pictures, not 3D, on Home, the profile and cards.** They look better than a live 3D body can on a phone, and they keep three.js out of those screens.
- **Not a medical drawing.** The groups follow anatomy closely enough to show what a set trains.

## The tokens

Values for `src/styles/theme.css`, in OKLCH. Contrast was computed on 2026-12-26.

| Token | Light | Dark | Contrast that matters |
|---|---|---|---|
| `--bg` | 0.955 0.002 265 | 0.145 0.004 55 | |
| `--surface-1` | 1 0 0 | 0.21 0.006 50 | |
| `--surface-2` | 0.975 0.002 265 | 0.25 0.007 50 | |
| `--surface-3` | 0.925 0.003 265 | 0.31 0.008 50 | |
| `--text` | 0.19 0.004 265 | 0.97 0.002 60 | 14.8 or more on every surface; 12.1 in dark |
| `--text-2` | 0.42 0.006 265 | 0.80 0.006 60 | 6.8; 7.1 |
| `--text-3` | 0.50 0.008 265 | 0.71 0.008 60 | 4.8; 5.1 |
| `--accent` | 0.755 0.165 57 | 0.735 0.18 47 | |
| `--accent-2`, the lighter end of an orange fill | 0.835 0.125 72 | 0.78 0.16 60 | |
| `--on-accent` | 0.20 0.03 50 | 0.19 0.035 45 | 8.0 on orange; 7.4 |
| `--tint`, orange as text | 0.525 0.135 47 | 0.785 0.15 55 | 4.6; 6.4 |
| `--success` | 0.50 0.115 155 | 0.79 0.15 155 | 4.5; 7.2 |
| `--warning` | 0.50 0.11 70 | 0.84 0.14 82 | 4.9; 8.0 |
| `--danger` | 0.52 0.19 27 | 0.73 0.17 25 | 4.9; 5.1 |

- **Type:** Apple's text sizes: 11, 13, 15, 17, 20, 22, 28, 34 px, and 40 and 64 for the large headings and numbers. One system family; numbers use tabular figures, not a rounded face.
- **Corners:** 8, 12, 16, 22 and 28 px, and full for pills and round buttons. Cards take 22 on a phone and 28 when they hold a figure.
- **Lines:** 1 px at low strength. Cards in light have no outline.
- **Shadows:** one wide, faint shadow in light; none in dark, where the line does the work.
- **Motion:** 120, 220 and 360 ms, one curve, no bounce.
