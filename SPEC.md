# Memoria Phase 0 specification

Phase 0 is the launcher: a complete, installable frontend with no backend. All state goes through one asynchronous `DataAdapter`, backed by the browser's storage and made-up sample data. Phase 1 adds a Cloudflare backend under the same screens.

## Scope

In Phase 0: the shell, seven regions and the Core sheet, a PWA that opens offline, and static hosting config for Cloudflare Workers.

Not in Phase 0: a server, accounts, sync, an offline outbox, real AI or transcription, real devices or vault access, and deployment. Nothing in this repository deploys itself.

## Slices

| Slice | Content | State |
|---|---|---|
| S0.1 | Shell, design tokens, contracts, data layer, Neural Bus, PWA, checks | Built |
| S0.2 | Pulse, Notes, Rhythm, Focus | Not built |
| S0.3 | Body: Train, Fuel, 3D Body | Not built |
| S0.4 | Network, Mind, the full Core sheet | Not built |

A region that is not built says so and shows no data.

## Regions

`src/core/regions.manifest.ts` is the only registry. Each region has a bold action name over a quiet biological name.

| Id | Name | Subtitle | What it will hold |
|---|---|---|---|
| `pulse` | Pulse | Executive Cortex | Today: top priority, sleep gate that narrows the screen under 6.5 h, fuel target, 14-day strips, open loops. A full grid on wide screens |
| `mind` | Mind | Connectome | 3D brainfield in three quality tiers with a 2D canvas fallback, pillar cluster view, sticky search box, Open Loops, Treemap and Days lenses |
| `notes` | Notes | Hippocampus | Text and voice capture, live `#tag`, `[[link]]` and `@handle` parsing, own and derived transcript, added thoughts |
| `body` | Body | Motor Cortex | Train (split, previous-session recall, pinned rest timer, heat adjust), Fuel (1,500, 1,750 or 2,000 kcal, protein, one-tap usuals), 3D Body (muscle heatmap, week scrubber, neglected alerts, monthly morph, muscle XP) |
| `rhythm` | Rhythm | Basal Ganglia | Ten non-negotiables, 8 h sleep gate, streaks, 7 and 14-day consistency, mental reset timer |
| `focus` | Focus | Prefrontal | Projects (academic, Kawing & Co. with at most four active tasks and delegation, Astral pointers) and Calendar (month grid and day agenda) |
| `network` | Network | Fusiform Gyrus | 3D social web centered on you, a flat 2D view, bloodlines filter, search, person profile with own and derived facts and a private badge |

The Core sheet (Brainstem, the pill at the top right) will hold device heartbeats, vault, inbox and drive metadata, telemetry, the agent audit log and the agent read and write switches. Today it holds the appearance setting only.

## Contracts for region work

A slice works inside its own folders under `src/regions/` and needs no change to shared files. Put region styles in a CSS file in that folder and import it from the region.

### Region component

`src/regions/<id>/index.tsx` default-exports a component that receives `RegionProps`: `{ path: string[] }`, the route after the region. `src/regions/core-hub/index.tsx` default-exports the sheet and receives `{ open, onOpenChange }`. Every region loads lazily. `src/regions/NotBuilt.tsx` is the stub and goes when the last region is built.

Links: `href('focus', 'calendar')` and `navigate()` from `src/core/router.ts`. Every screen has a hash address, so the back button and deep links work.

### Data

```ts
const { data, status, dispatch } = useAppData(); // src/core/data-context.tsx
const result = await dispatch({ type: 'task.add', projectId: 'kawing', title }); // show result.error.message
```

- Types for every region: `src/core/types.ts`. `data` is `null` until the first load.
- Every change is a `Command` (`src/core/commands.ts`). Regions never write storage.
- Derived values (streaks, consistency, open loops, calendar items, fuel totals, heat levels, neglected muscles, muscle XP, previous session, Kawing count) come from `src/core/rules.ts`.
- `useMemoryEvents(handler)` reports new events for live effects.
- Live `#tag`, `[[link]]` and `@handle` highlighting: `parseInput(text).tokens` from `src/core/parse-input.ts`.

### Neural Bus

A command that records something emits a `MemoryEvent`, and `applyMemoryEvent` (`src/core/neural-bus.ts`) updates the other regions in one step.

| Event | Mind | Rhythm habit ticked | Also |
|---|---|---|---|
| Workout completed | Node and edge to Body | Train | Week's muscle sets and the day's fuel target |
| Note captured or thought added | Node and edge, plus tags and mentioned people | Capture one note | |
| Task completed | Node and edge to Focus | One deep work block | Marks a matching priority done |
| Meal logged | | Fuel to target | |
| Sleep logged | | Sleep 8 hours, from 8 h only | |
| Mental reset | | Mental reset | |

### Components

Import from `src/components`. Colors come from tokens only.

| Component | Props |
|---|---|
| `Button` | `variant` (`primary`, `secondary`, `plain`, `destructive`), `icon`, `block`, and button attributes |
| `Pill` | `tone` (`neutral`, `accent`, `success`, `warning`, `danger`), children |
| `GroupedList` | `header`, `footer`, rows as children |
| `GroupedRow` | `title`, `subtitle`, `leading`, `trailing`, `href` or `onClick`, `disabled`. A row with its own control takes neither `href` nor `onClick` |
| `SegmentedControl` | `label`, `options` (`value`, `label`), `value`, `onChange`. For filters and view toggles |
| `SegmentedTabs` | `label`, `tabs` (`value`, `label`, `content`), `value`, `onChange`. Only the chosen panel is mounted |
| `TextField`, `TextArea`, `SelectField` | `label`, `hint`, `error`, and the control's attributes |
| `Switch` | `label`, `description`, `checked`, `onCheckedChange`, `disabled` |
| `Sheet` | `open`, `onOpenChange`, `title`, `description`, children |
| `ScreenHeader` | `title`, `subtitle`, `actions` |
| `EmptyState` | `icon`, `title`, `description`, `action` |

Wrap a region in `<div className="screen">`. Numbers and timers take `className="num"`. Icons are Lucide at `strokeWidth={1.5}`.

### Design floor

- `src/styles/theme.css` holds every color, surface, border, radius, space and motion token. No raw color anywhere else in `src/` (`npm run check:tokens`). Three.js colors come from `tokenRgb()`, canvas colors from `readToken()` (`src/core/theme.ts`).
- Dark by default, light by choice, or follow the device. One neutral hue.
- Targets at least 44 by 44 px, visible focus, reduced motion honored, never `transition: all`, no `100vw`, no horizontal overflow.
- No cards inside cards, no emoji as icons, no decorative status dots, no purple-to-blue gradients.
- Dock below 768 px, sidebar from 768 px.
- `three`, `react-force-graph-3d` and `three-spritetext` are loaded with `import()` only by the screen that draws with them (`npm run check:budget`).

## Sample data

`src/core/seed-data.ts` builds everything from today's date, and all of it is made up. It is loaded on first run and after a reset.

## Decisions

1. **Commands, not per-screen methods.** One `dispatch` keeps rules in one place and maps to one server endpoint later.
2. **Kawing limit in core.** Adding, or reactivating, a fifth active task is refused by `applyCommand`, so no screen can bypass it.
3. **Hash router.** Deep links and back work with no server rules and no dependency.
4. **Storage.** One versioned JSON value. Unreadable or newer data is copied to `memoria:data:backup` before the sample replaces it. A full or blocked store keeps the app running in memory and says so.
5. **Offline outbox deferred.** IndexedDB and a sync queue come in Phase 1, when there is a server to sync to.
6. **Service worker.** The shell and small chunks are saved on install, large lazy chunks on first use. `/api/*` and `/mcp` are never intercepted. Every other navigation gets the saved page, so Phase 1 must add its sign-in and discovery routes to `isLiveOnly` in `src/core/sw-routes.ts`. A new version waits until the person presses Update.
7. **Security headers.** `public/_headers` allows scripts from this site only. `style-src` also allows `'unsafe-inline'` because the sheet and scroll-lock libraries add style elements at run time. A later need such as a WebAssembly model decoder must be added there on purpose.
8. **Dependencies.** The libraries the later slices need are installed now so that parallel slices do not edit `package.json`.

## Assumptions to confirm

These were not specified and are placeholders:

- The ten non-negotiables in the sample data.
- Which days the runs and lifts fall on, and the exercises in each.
- The thesis matrix as 4 mixes by 3 curing ages (7, 14 and 28 days) by 4 specimens.
- Primus is a PC and Omnitrix a phone.
- The six Mind pillars: academic, kawing, astral, body, mind, people.
- A week is neglected for a muscle below 4 weighted sets.

## Phase 1

The same `DataAdapter` gets a Worker implementation: D1, R2 and Drive lifecycle, owner sign-in, transcription, event-sourced merging, linking, remote MCP, push reminders and PC sync. Each needs its own accepted specification.

## Verification

`node --test scripts/*.test.mjs`, `node scripts/check-repo.mjs`, `node scripts/privacy-scan.mjs`, then `npm run typecheck`, `check:tokens`, `test`, `build`, `check:budget` and `test:e2e`. The browser tests run the built app on the local Workers asset server at 390x844, 768x1024 and 1440x900 and check overflow, console errors, WCAG 2.2 AA, target sizes, routing, offline use and updating.

Still owed by later slices: a browser test that logging a workout updates Rhythm, the Body heatmap and the Mind node count. The unit tests cover that rule today.
