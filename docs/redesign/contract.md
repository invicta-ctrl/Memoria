# Redesign contract: shell and components

For the two threads redesigning Memoria phone first, from `main` at `38e9e10`. **Shell** owns navigation, tokens and Home. **Components** owns shared components and the areas. The approved [decisions](../looks/home-pulse/decisions.md) and the design floor in [SPEC.md](../../SPEC.md) still hold.

## Look

Since 2026-12-26 Earl's [studio look](../looks/studio/direction.md) wins over this section and over any color, shape or motion below: neutral greys, one orange, cards without area color.

For Home and the profile, Earl's later [direction](../looks/player/direction.md) wins: a dark, glowing dashboard with an avatar and floating 3D pieces.

Earl: "a video game dashboard but a blend of professionalism". Home is a player hub; the tools stay calm.

- From games: a profile card on top, large area tiles with their own color, icon and live status, progress bars and rings, one current mission, quick press feedback and a short transition into each place.
- From professional tools: solid warm surfaces, one type system (numbers in `--font-num`), clear spacing, real numbers, status in words.
- Never: fantasy frames, neon, invented XP, levels or scores, copied game art, logos or characters.
- Readable and usable one-handed at 390, in light and dark, with reduced motion honored. The [SPEC.md](../../SPEC.md) design floor still applies.

## Tokens

`src/styles/theme.css` is the only place for values and raw colors. Light is `:root`, dark is `:root[data-theme="dark"]`. A token that nothing reads is removed. If a rename is ever needed, the old name stays as `--old: var(--new)` while anything reads it.

| Kind | Exists today |
|---|---|
| Surfaces | `--bg`, `--surface-1` to `-3`, `--raised`, `--card`, `--card-line`, `--fill`, `--fill-strong`, `--scrim`, `--glow` |
| Text, lines | `--text`, `--text-2`, `--text-3`, `--hairline`, `--hairline-width`, `--line-strong`, `--border` |
| Accent, status | `--accent`, `--accent-2`, `--accent-fill`, `--accent-soft`, `--on-accent`, `--tint`, `--current`, `--on-current`, `--current-edge`, `--secondary`, `--focus`, `--success`, `--warning`, `--danger` |
| Area color | `--accent-<region>`, for the calendar and Mind pillars only |
| Data | `--pillar-<pillar>`, `--heat-0` to `-4`, `--ring-<ring>` |
| Radius | `--radius-sm`, `-md`, `-lg`, `-xl`, `-sheet`, `-pill` |
| Space | `--space-1` to `-6`, `-8`, `-10` |
| Type | `--font`, `--font-display`, `--font-num`, `--text-xs` to `--text-4xl`, `--text-title`, `--text-hero`, `--leading`, `--title-soft` |
| Shadow, material | `--shadow-1`, `--shadow-2`; `--glass`, `--glass-sheet`, `--glass-edge`, `--blur` (bars, sheets, add button only) |
| Motion | `--ease-spring`, `--dur-fast`, `--dur-base`, `--dur-slow` |
| Layout | `--tap` (44px), `--tab` (48px), `--control-main` (50px), `--dock-height`, `--header-height`, `--sidebar-width`, `--content-max`, `--column-max`, `--vv-keyboard-offset` |

Added by this redesign, all aliases or plain sizes, so dark needs no second value:

| Token | Value |
|---|---|
| `--safe-top`, `--safe-right`, `--safe-bottom`, `--safe-left` | `env(safe-area-inset-<side>, 0px)` |
| `--box-bg`, `--box-radius`, `--box-pad`, `--box-gap` | `var(--card)`, `var(--radius-xl)`, `var(--space-4)`, `var(--space-3)` |
| `--box-shadow` | `0 0 0 1px var(--card-line), var(--shadow-1)` |
| `--text-4xl` | `2.5rem` (a board's big number) |
| `--box-press` | `var(--surface-2)`, a pressed box's background |
| `--press-scale` | `0.98`; `1` under reduced motion |
| `--enter-shift` | `8px`; `0px` under reduced motion |
| `--dur-press`, `--dur-enter` | `var(--dur-fast)`, `var(--dur-base)` |

Reduced motion, reduced transparency and more contrast are already handled in `theme.css`; do not override them.

Area colors exist in light and dark as `--accent-<region>`: mind violet, notes ochre, body green, rhythm teal, focus blue, network pink. They tell things apart in the calendar and among Mind pillars; meters, rails and boards are neutral.

Motion: press in over `--dur-press`, release over `--dur-base` with `--ease-spring`. A new place rises by `--enter-shift` over `--dur-enter` with `--ease-spring` (Shell, in the app frame; areas add nothing). Text never fades in: it would be below AA contrast on the way. Nothing loops.

## Card contract: the pressable board

One component, `Board`, in `src/components/Board.tsx`, styled in `components.css`, exported from `src/components`. **Components owns it** and builds it first, as one commit holding only the board; Shell merges that commit before building Home boards.

```tsx
interface BoardProps {
  href: string;            // where the whole box goes, from href() in core/router
  title: string;           // visible heading and the link's accessible name
  area?: RegionId;         // sets data-area; colors nothing
  icon?: IconType;
  level?: 2 | 3;           // heading level, default 3
  status?: string;         // live status in a few words, e.g. "Low sleep"
  state?: 'attention' | 'done' | 'empty';  // sets data-state; status says it in words too
  mission?: boolean;       // the current mission treatment, Home only
  actions?: ReactNode;     // secondary controls, e.g. Mark done
  className?: string;      // placement only
  children?: ReactNode;    // text and graphics only: no links, buttons or fields
}
```

```html
<article class="board" data-area="pulse">
  <h3><a class="board-link" href="#/pulse">Pulse</a></h3>
  <div class="board-body" id="…">content</div>
  <div class="board-actions"><button>Mark done</button></div>
</article>
```

- The whole box navigates: `.board-link::after` covers it. No "Open in X" button, and no `onClick` on the box.
- Actions are siblings of the link, never inside it, and sit above the overlay (`position: relative; z-index: 1`).
- The link itself is at least `--tap` by `--tap` (the tests measure the element, not its overlay). So is every action.
- The link's name is the title; `aria-describedby` points at the status, or at the body when there is no status. An action's name says what it acts on: "Mark done: <item>".
- Focus on the link rings the whole box (`.board:has(.board-link:focus-visible)`); each action keeps its own ring.
- Pressing the box scales it by `--press-scale` and shows `--box-press`; pressing an action does neither.
- Every board has the area icon, title and status at the top, one big number or line, then its progress. `attention` edges it in `--warning`, `done` in `--success`, `empty` says what to do first. Never color alone.
- Progress is `Meter` inside the body. `ring` draws it as a ring: same `role="meter"` and text, drawn round in `--text` over `--fill`. No ring without a real target.
- A box with nowhere to go is not a board: use `.card`.
- In areas: `<Board area="body" title="Fuel" href={href('body', 'fuel')}>…</Board>`. Do not restyle it.
- A list row that needs both a target and an action follows the same rules. `GroupedRow` takes it as `action`; a control in `trailing` of a linked row would be nested inside the link.

## File ownership

| Files | Owner |
|---|---|
| `src/shell/**`, `src/styles/**`, `src/App.tsx`, `tests/e2e/shell*.spec.ts`, this contract | Shell |
| `src/components/**`, `src/regions/**` (with `core-hub`), `tests/unit/<id>*`, `tests/e2e/<id>*.spec.ts` | Components. Body last: its Today layout is not picked |
| `src/core/**`, `src/lib/**`, `src/main.tsx`, `package*.json`, tool configs, `public/`, `tests/e2e/support.ts`, `tests/e2e/neural-bus.spec.ts`, `tests/unit/helpers.ts`, `SPEC.md`, `CHANGELOG.md`, `docs/CURRENT.md` | Shared |

- Do not edit the other thread's files. Ask for the change; for a token, give the name and the light and dark values.
- A shared file changes in a small additive commit, announced to the other thread. In `CHANGELOG.md`, `SPEC.md` and `docs/CURRENT.md`, add only your own lines and keep both sides in a conflict.
- No new dependency without the owner's yes.
- Global classes stay where they are and keep their names: `.accent-<region>`, `.row-tile`, `.screen` (Shell); `.card`, `.head`, `.hero*`, `.check`, `data-area` (Components).
- Tailwind scans only `src/components`. Shell and areas write plain CSS; utilities there produce nothing.
- Run browser tests from your own worktree after `npm ci`, with your own port: Shell `E2E_PORT=8790`, Components `E2E_PORT=8791`. Port 8788 serves the preview of the main checkout; leave it and that checkout's `dist/` alone.

## Sizes

1. **390 first.** Base CSS is the phone: one column, two for small boards, floating tab bar. Still fits at 320.
2. **768 and 1024.** From `min-width: 768px` a sidebar replaces the tab bar. 1024 uses that layout; check it by hand, as the tests do not cover it.
3. **1440.** From `min-width: 1100px` Home has two columns.

No new breakpoints without a reason. No sideways scrolling at any size.

## Home

In order:

1. **Profile card:** the greeting (`h1`, still nameless) and date, then a card for the `is_self` person: initials (there is no picture field), name, groups, opening `#/network/person/<id>`. Its key stats are sleep, due by tomorrow and habits, each its own sibling target. It is a card of its own that follows the board's rules, because `Board` has no place for initials. The repo holds only made-up data (the sample person is "Me"); real details stay on the device, never committed, logged or screenshotted.
2. **Current mission:** today's priority as a `mission` board, a card with a large title whose main button carries the orange, labelled "Current mission", opening Pulse, with "Mark done" as a sibling. Done: it says so and offers undo. None today: an `empty` board that opens Pulse to pick one.
3. **Needs attention:** each item is one box or row opening its place, with "Mark done" and "Log" as siblings. "Open in Pulse" goes away: the box itself goes there.
4. Quick actions.
5. **Area tiles,** one board each, all opening the area (table below). Core is not an area; it stays behind its button.

## Numbers the data really has

| Area | Status and number | Progress |
|---|---|---|
| Pulse | Low sleep, full day or not logged | Sleep hours, the 6.5 h gate marked (8 h ticks the habit) |
| Body | Today's session or rest | Week's sessions; calories and protein against their targets |
| Rhythm | Habits left | Done of 10; current streak per habit; 7 and 14-day consistency |
| Focus | Days to the next deadline | Kawing slots used of 4 (a limit, not progress); thesis cylinders tested of 48 |
| Notes, Mind, Network | Newest note, node count, people | None: counts have no target, so no bar or ring |

Streaks exist only per habit (`streak()` in `core/rules.ts`); Home may show the best current one. "Muscle XP" exists (10 per weighted set, `muscleXp()`) and stays on Body. There is no player level, total XP, score or achievement anywhere in the data.

## Open, with the default used until answered

| Question | Default |
|---|---|
| Nothing can edit a person yet, so how do real profile details get in? | Home only shows the profile. Editing is a later Components task in Network |
| Who builds `Board`? | Components, first |
| A player level, total XP or an all-habits streak? | None. Each needs a rule Earl approves |
| A profile picture? | Initials. A picture needs a new field in `src/core` |
