# Redesign contract: shell and components

For the two threads redesigning Memoria phone first, from `main` at `38e9e10`. **Shell** owns navigation, tokens and Home. **Components** owns shared components and the areas. The approved [decisions](../looks/home-pulse/decisions.md) and the design floor in [SPEC.md](../../SPEC.md) still hold. "Planned" means not in the code yet.

## Tokens

`src/styles/theme.css` is the only place for values and raw colors. Light is `:root`, dark is `:root[data-theme="dark"]`. **Nothing is renamed or removed.** If a rename is ever needed, the old name stays as `--old: var(--new)`.

| Kind | Exists today |
|---|---|
| Surfaces | `--bg`, `--surface-1` to `-3`, `--raised`, `--side`, `--fill`, `--fill-strong`, `--scrim` |
| Text, lines | `--text`, `--text-2`, `--text-3`, `--hairline`, `--hairline-width`, `--line-strong`, `--border` |
| Accent, status | `--accent`, `--on-accent`, `--tint`, `--hero`, `--hero-2`, `--on-hero`, `--focus`, `--success`, `--warning`, `--danger` |
| Area color | `--accent-<region>`, `--area` (set by `data-area`), `--wash`, `--tile` |
| Data | `--pillar-<pillar>`, `--heat-0` to `-4`, `--ring-<ring>` |
| Radius | `--radius-sm`, `-md`, `-lg`, `-xl`, `-sheet`, `-pill` |
| Space | `--space-1` to `-6`, `-8`, `-10` |
| Type | `--font`, `--font-display`, `--font-num`, `--text-xs` to `--text-3xl`, `--text-hero`, `--leading` |
| Shadow, material | `--shadow-1`, `--shadow-2`; `--glass`, `--glass-sheet`, `--glass-edge`, `--blur` (bars, sheets, add button only) |
| Motion | `--ease-spring`, `--ease-bounce`, `--dur-fast`, `--dur-base`, `--dur-slow` |
| Layout | `--tap` (44px), `--dock-height`, `--header-height`, `--sidebar-width`, `--content-max`, `--column-max`, `--vv-keyboard-offset` |

Planned additions, all aliases or plain sizes, so dark needs no second value:

| Token | Value |
|---|---|
| `--safe-top`, `--safe-right`, `--safe-bottom`, `--safe-left` | `env(safe-area-inset-<side>, 0px)` |
| `--gutter` | `var(--space-4)`; `var(--space-8)` from 768px |
| `--box-bg`, `--box-radius`, `--box-pad`, `--box-gap` | `var(--surface-1)`, `var(--radius-xl)`, `var(--space-4)`, `var(--space-3)` |
| `--box-shadow` | `0 0 0 var(--hairline-width) var(--hairline), var(--shadow-1)` |
| `--press-scale` | `0.98` |
| `--text-4xl` | `2.25rem` (a board's big number) |

Until Shell lands them, use the value in the right column. Reduced motion, reduced transparency and more contrast are already handled in `theme.css`; do not override them.

## Card contract: the pressable board

One component, `Board`, in `src/components/Board.tsx`, styled in `components.css`, exported from `src/components`. **Components owns it** and builds it first, as one commit holding only the board; Shell merges that commit before building Home boards.

```tsx
interface BoardProps {
  href: string;            // where the whole box goes, from href() in core/router
  title: string;           // visible heading and the link's accessible name
  area?: RegionId;         // sets data-area, so --area colors it
  icon?: IconType;
  level?: 2 | 3;           // heading level, default 3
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
- The link's name is the title; `aria-describedby` points at the body. An action's name says what it acts on: "Mark done: <item>".
- Focus on the link rings the whole box (`.board:has(.board-link:focus-visible)`); each action keeps its own ring.
- Pressing the box scales it by `--press-scale`; pressing an action does not.
- A box with nowhere to go is not a board: use `.card`.
- In areas: `<Board area="body" title="Fuel" href={href('body', 'fuel')}>…</Board>`. Do not restyle it.
- A list row that needs both a target and an action follows the same rules. `GroupedRow` cannot do that today: a control in `trailing` of a linked row is nested inside the link.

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
- `feat/quieter-brain` is unmerged and edits `src/shell/AddSheet.tsx`, `src/core` and the Focus, Mind and Notes areas. Do not edit those files until it is merged or its owner agrees.
- Run browser tests from your own worktree after `npm ci`, with your own port: Shell `E2E_PORT=8790`, Components `E2E_PORT=8791`. Port 8788 serves the preview of the main checkout; leave it and that checkout's `dist/` alone.

## Sizes

1. **390 first.** Base CSS is the phone: one column, two for small boards, floating tab bar. Still fits at 320.
2. **768 and 1024.** From `min-width: 768px` a sidebar replaces the tab bar. 1024 uses that layout; check it by hand, as the tests do not cover it.
3. **1440.** From `min-width: 1100px` Home has two columns.

No new breakpoints without a reason. No sideways scrolling at any size.

## Home

In order, keeping what was approved:

1. Greeting and date.
2. **Profile board:** the `is_self` person (name, groups, own facts), opening `#/network/person/<id>`. The greeting stays nameless. The repo holds only made-up data (the sample person is "Me"); real details are typed on the device and saved there, never committed, logged or screenshotted.
3. Today in numbers: sleep, due by tomorrow, habits. Each number is a target.
4. **Needs attention:** each item is one box or row opening its place. "Mark done" is a sibling. "Open in Pulse" and "Log" go away: the box itself goes there.
5. Quick actions.
6. **Area boards,** one each, all opening the area: Pulse (sleep against 6.5 h), Body (today's session, week), Rhythm (habits left), Focus (Kawing slots, next dates), Notes (newest note), Mind (node count, pillars), Network (people, closest). Core is not an area; it stays behind its button.

## Open, with the default used until answered

| Question | Default |
|---|---|
| Nothing can edit a person yet, so how do real profile details get in? | Home only shows the profile. Editing is a later Components task in Network |
| Who builds `Board`? | Components, first |
