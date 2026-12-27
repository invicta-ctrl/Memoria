# Sync, step 1: rules, server class and data layer

Not started. Written as a brief for one code writer; the lead reviews, commits and pushes. The accepted behavior is SPEC.md, "Sync"; this is how to build it. No network code and no screen in this step. Keep edits to existing files small, because other branches change screens, commands and types. If a rule here is wrong or impossible, choose the safe side (nothing of the person's is lost) and say so.

READ FIRST: src/core/{data-adapter,device-store,rows,commands,neural-bus,migrate,seed-data,types,workouts}.ts, worker/{index,owner}.ts, tests/unit/{helpers,data-adapter.test,owner.test}.ts.

THE IDEA
A device's database holds the current data. A synced device also knows the BASE (the shared copy as it last saw it) and the OUTBOX (commands run since, in order). Current = base + outbox + this device's local-only rows. To send: rows that differ between base and current, with the number `since` it has seen. If the server is further, the device applies the missed rows to its base, runs the outbox again on top, and tries again. Like git rebase. The server never merges.

A. src/core/shared.ts (small; used by app and Worker, imports types only)
- `isLocal(c: string, v: unknown): boolean`: true for list `people`; for `mind.nodes` rows of kind `person`; for `mind.edges` rows whose source or target starts with `person:`. A comment says that this is the one place to change it.
- Wire types and limits. Rows travel as `{ c, p, v }` with `v` already a JSON string, `null` for a removed row, so the server never parses or builds the values.
  SyncRequest: `{ device, epoch: string|null, since: number, version: number, push?: { seq: number, rows: WireRow[], part?: { id: string, index: number, last: boolean } } }`
  SyncAnswer: `{ state: 'newer' } | { state: 'full' } | { state: 'ok', epoch, head, version, applied: boolean, fresh: boolean, seen: number, rows: (WireRow & { at: number })[], cursor: number, more: boolean }`.

B. worker/sync.ts: `class Shared`, over a tiny interface so that it is tested in Node with `node:sqlite` (Node 22 has it without a flag):
  `interface Sql { all(query: string, ...values: (string|number|null)[]): Record<string, unknown>[]; atomic<T>(work: () => T): T }`. Part 2 maps it to `ctx.storage.sql` and `ctx.storage.transactionSync`.
- Tables made on construction with IF NOT EXISTS: `shared(c TEXT, p REAL, v TEXT, at INTEGER, n INTEGER, PRIMARY KEY(c, p)) WITHOUT ROWID` with an index on n; `shared_staged(id TEXT, i INTEGER, c, p, v)`; `shared_devices(id TEXT PRIMARY KEY, seq INTEGER)`; `shared_state(key TEXT PRIMARY KEY, value TEXT)` for epoch (random UUID passed in or made once), version, head, and the day's write count.
- `exchange(request, now): SyncAnswer`. Every row written gets the next n; head is the highest n. A removed row stays with v NULL.
  - request.version < saved version (and there is data): `{ state: 'newer' }`, nothing read or written.
  - epoch differs from a non-null request.epoch, or since > head: answer from the start (`since` counts as 0) with `fresh: true`, take nothing.
  - push is taken only when since === head and the epoch matches (a null epoch only when head is 0). Then rows are written, the device's seq saved, version = request.version, all atomic. `applied: true`, and `rows` empty, head new.
  - otherwise rows with n > since in order of n, at most 500 rows and about 512 KB a page, `cursor` = n of the last row sent (or head), `more` when there are others. Following pages ask with since = cursor and no push.
  - `seen` = the highest seq taken from that device, 0 for none.
  - a push in parts: parts 0.. are put in shared_staged after dropping older staged rows of other ids by the same device (put the device in the id's prefix or a column); a part that is not the last answers applied false with no rows. The last part checks since/epoch as above and then moves everything in SQL in one step, giving numbers with ROW_NUMBER or a rowid order; if the check fails the staged rows are dropped. Count parts, so a missing part is refused.
  - the day's count (UTC day) of rows written, staged rows counting too, over MAX_DAY = 60_000 answers `{ state: 'full' }` and writes nothing. Index and staging make every row cost about 2 to 5 real writes and the free limit is 100,000 a day, so count honestly: 2 for a direct row, 5 for a staged one.
- `readRequest(value: unknown): SyncRequest | null` validates everything: device `[A-Za-z0-9-]{8,64}`, c matches `^[a-z][A-Za-z.]{0,40}$`, p finite, v a string up to 1.5 MB or null, at most 1000 rows in a push, numbers non-negative safe integers. A row for which isLocal is true by its list (`people`), or a mind row whose v names a person node, is refused; for the mind lists parse only those values.

C. src/core/commands.ts, only these: `CommandContext.replay?: boolean`, true when a command runs again on data other devices changed. With it:
  - task.add at the Kawing limit adds the task as `parked`; task.update to active at the limit keeps the rest of the patch and leaves the status.
  - note.addThought on a note that is gone captures the text as a note.
  - note.undoCapture does not ask that the note is still the first one (untouched and the two minutes still count).
  - exercise.save accepts a name already taken.
  And `habit.toggle` gets an optional `done?: boolean`: sets that state instead of flipping. Everything else stays as is. Existing tests must not change.

D. src/core/sync.ts (loaded lazily, so data-adapter.ts imports it only with import() or as types): pure functions.
- `sharedRows(layout)`: Map from "c|p" to row, without local rows. `outgoing(base: Layout, now: Layout): WireRow[]`: puts where the value object differs from the base's (compare by reference first, then by JSON, so nothing equal is sent), v null where a base key is gone or now holds a local row.
- `advance(base: Layout, rows: WireRow[]): Layout`: the base with the server's rows applied; no local rows in it.
- `withLocal(shared: Layout, mine: AppData)`: the shared data plus this device's local rows (`people` whole; person nodes and edges after the others), as AppData, with a Layout whose positions for shared rows are exactly the server's and where no local row takes a position that a shared row has.
- `mention(data, notes)`: for each of these notes (new or changed from the server) adds the missing `person:` nodes and edges in Mind for people on this device, by the same rule as addToMind. Factor that rule out of neural-bus.ts instead of copying it.
- `pin(command, data)`: what is put in the outbox. habit.toggle gets its `done`.
- `rebase({ was, base, changes, mine, outbox, apply })`, giving `{ data, outbox, lost }`: starts from base (already advanced) with local rows, runs each waiting command with replay true and the ids and time it had, and returns the outbox without the ones that lost. Rules for a command that changes an existing record:
  - target and fields: task.update (its patch keys), settings.update (patch keys), agents.setAccess (its keys), priority.set (whole), sleep.log (by date), meal.edit, workout.edit, exercise.save with id, routine.save with id, body.saveSnapshot (by month), matrix.update, plan.slot, fuel.setIntensity (by date), person.save is local and never waits.
  - if those fields differ between `was` (the base before) and the new base, both changed it: the later one wins, comparing the row's `at` from the server with the command's time. If the server's is later the command is skipped and goes to `lost`; if the command is later it runs, and what it replaced goes to `lost` too.
  - priority.set also loses, whatever the times, when the shared priority is for a later day. priority.toggle is skipped when the priority's title or date is no longer the one it was for.
  - before a workout.complete, workout.edit, routine.save or plan.start whose exercises are missing from the new base but were in `was` or in `mine`, those exercises are put back.
  - a command that is refused goes to `lost`. Nothing throws.
  `lost` items hold the command, its time, the reason, and the record it met.
- `join({ shared, mine, sampleOf })`, giving AppData: a device that has no base meets a shared copy that has data. `sampleOf(data)` rebuilds the sample a device started from: createSeed at the `createdAt` of its Mind node `hub:pulse` (null when there is none, then use an empty comparison that treats ids made by the app, `<prefix>-<8 or more base36 characters>-<...>`, as real and everything else as sample). Let A = mine's sample, B = shared's sample.
  - Lists with ids: a row of mine that is not in shared: added when it is not in A, or differs from A's. In both: field by field, mine's value is taken where mine differs from A and shared does not differ from B; if both differ, shared stays. Notes: blocks are united by id (order by `at`), and tags, links and handles united.
  - Rows by day, week or month (sleep, fuelDays, weekly, monthly), settings and core.access fields, and priority: the same test per row or field. Weekly sums: only the muscles of sessions that are being added go on top of shared's week, so joining twice changes nothing. fuelDays: the harder level, with the level chosen by hand kept. Priority: a made-up one never replaces a real one; of two real ones the later day, else shared's.
  - Habits: days in mine that are not in A are added to shared's history, sorted.
  - core.devices, core.vault, core.telemetry: shared's. events: united by id, by time, capped with EVENT_CAP. Notes stay newest first, sessions in order of date and completedAt.
  - After it, active Kawing tasks over the limit are parked, newest first, only among those that came from mine.
  - Nothing of shared is ever removed. Doing it again with its own result changes nothing.

E. src/core/device-store.ts: `read()` also returns `sync: SyncRecord | null`, and `Save` takes `sync?: SyncRecord | null` (null removes it, left out leaves it). It is one more key, 'sync', in the existing `meta` store: do NOT raise the database version and add no store, because an older release must still open this database. 
  SyncRecord: `{ device: string; epoch: string; since: number; rev: number; seq: number; outbox: Waiting[]; undo: { c, p, v? }[] }`. `rev` is the Meta.rev it was saved with: if the two differ, an older release wrote in between, the base is not known, and the device counts as not joined. `undo` holds, for each shared row that differs from the base, the base's value (no v when the base has no such row), so the base is the saved rows with undo laid over them. Waiting: `{ seq, command, now (ISO), ids }`.

F. src/core/data-adapter.ts: 
  - On opening and reloading, a joined device rebuilds `base` from rows and undo. After a data upgrade (migrate) the outbox stays but the base is unknown: keep the record with `since: 0, undo: []` and a flag `stale: true`, so the next sync takes everything from the start, upgrades it and replays the outbox. Do not lose the outbox.
  - Every successful write of a joined device puts the commands in the outbox (all of `unsaved` and the new one, pinned, each with the next seq; person.save is left out) and saves undo and outbox in the same save as the rows. A device that is not joined records nothing.
  - replace() for reset and restore removes the sync record in the same save.
  - `sync`: a small object with what part 2's connection needs, everything inside the adapter's queue, with no network call inside the queue:
    `peek()`: null while volatile, else `{ data, layout, base, record, rev }`;
    `confirm({ seq, epoch, since, layout })`: a push of what `peek` gave was taken. Drops outbox entries up to seq, makes that layout the base. Works also when commands were added meanwhile, here or in another tab;
    `take({ rev, data, base, epoch, since, outbox, aside? })`: puts a rebased or joined result in place if nothing changed since `rev`, else false; tells the listeners;
  - `round(exchange: (request) => Promise<SyncAnswer>)` in src/core/sync.ts drives one full sync with those three until everything is sent and seen: snapshot, exchange with pages, drop outbox entries up to `seen` before any replay (a lost answer must never double an entry), rebase or join, take, push again; at most 10 turns. A join is pushed first and saved on the device only when the server took it, with the copy of the device's own data (`aside`, reason 'conflict' is taken, so add reason 'joined') in the same save; doing it again after a cut must change nothing. Lost changes are saved aside with reason 'conflict'. Pushes over 300 rows or 400 KB go in parts. Data from the server is upgraded with migrate() when its version is older and must pass isAppData before it is taken. Result: `{ ok: true, waiting: number, lost: number } | { ok: false, reason: 'newer' | 'full' | 'damaged' | 'later' | 'volatile' }`; an exchange that throws passes on.
  Types: DataAdapter (the interface) gets `sync` too, so fakes in tests may need it; make it optional if that keeps other files untouched.

TESTS (tests/unit/sync.test.ts, tests/unit/shared.test.ts). Real DeviceAdapters over MemoryStore (extend it in helpers.ts for `sync`), a real Shared over node:sqlite, an exchange function that JSON-copies both ways and can be told to fail before or after the server took the request. After each scenario every device has the same shared rows as the server and passes isAppData. At least:
  first device fills an empty server; a second fresh one gets it, sample once; both have real notes, tasks, sleep, workouts, ticks before joining, nothing lost or doubled, weekly sums right, seeds made on different days; joining twice; edits offline on both, same record different fields, same field with the later winning in both orders of syncing; delete against edit in both orders; undo of a capture; thought on a note taken back; fifth Kawing task parked; same habit ticked on both stays ticked; exercise removed here and used there; two devices adding an exercise of the same name and logging it; answer lost after the server took it, for a normal push, a push in parts and a join; the app closed (new adapter on the same store) with changes waiting; two adapters on one store (two tabs) syncing at once; a change made while a round is under way; reset and restore leave the server and the others untouched, and rejoining after a restore brings the restored notes to everyone; an older release writing to the store in between; an old version refused and its changes kept until updated; a newer version upgrading the shared copy with an old outbox waiting (fake a lower version); server emptied (new epoch); day limit; people and person rows never in any request, also refused by the server; a note from another device mentioning a person here gets its line in Mind; 10,000 notes. A random test: 3 devices, 300 random commands with random offline stretches, lost answers and clock differences of minutes, from a fixed seed over 20 seeds; at the end all are equal, every captured note's own words exist exactly once unless undone, and never more than four active Kawing tasks.

CHECKS: npm run typecheck, npm run check:tokens, npm test, npm run build, npm run check:budget (the first load may grow by at most about 1.5 kB), node scripts/check-repo.mjs. Do not edit SPEC.md, CHANGELOG.md or docs. If a rule here is wrong or impossible, choose the safe side (nothing of the person's is lost) and say so.

Finish with a short report: what was built, files changed, each check with its numbers, anything not done, decisions the spec left open, and the skills line.

## Since the plan was written

Added 2026-12-27, after merging `main` up to pull request 31 (saved data version 8). Where this section and the text above differ, this section wins.

**Mind's map is made on each device.** `src/core/mind-map.ts` rebuilds the nodes and edges of notes, thoughts, tags, topics, projects and people from the saved records, and a note's pillar depends on the people a device knows. Sharing them would make two devices overwrite each other without end, and would tell the server who a person is. So:
- `isLocal` is true for `mind.nodes` rows whose kind is not `hub`, `workout` or `task`, and for `mind.edges` rows unless the source starts with `workout:` or `task:` and the target with `hub:`. It is also true for `noteLinks` rows whose `to` starts with `person:`.
- `mention()` in section D is not needed. After shared rows are taken, joined or replayed, `withMap` makes the local part again.

**A topic with the name of a person here** is folded into that person by `person.save` (names into `also`, `noteLinks` pointed at the person). That stays on this device:
- `withLocal` does the same folding for the topics that arrive. Factor it out of `person.save`, do not copy it.
- `outgoing` never sends that folding: a base topic missing here only because a person here has one of its names, and the base's `noteLinks` to it, count as unchanged.
- "Every device has the same shared rows" in the tests is meant with that folding undone.

**Clash rules for the commands added since:**

| Command | Rule |
|---|---|
| `me.save` | One field, `settings.me`: the later one wins |
| `task.update` with `target`, `unit`, `step` | The three are one field |
| `task.progress`, `habit.add` | `by` adds up on whatever is there. `task.progress` with `amount` is a field: the later one wins |
| `habit.set`, `habit.skip` | By habit and day: the later one wins |
| `habit.toggle` | `pin` gives it `done`. On a habit with a target, `done: true` keeps an amount that already reaches it |
| `habit.save` with an id, `habit.archive` | Its own fields: the later one wins. A new habit with a name already taken is accepted in a replay |
| `topic.rename` | The name: the later one wins, and both old names stay as other names |
| `topic.addName`, `topic.removeName`, `topic.merge` | Run again; one that is refused goes to `lost` |
| `link.accept`, `link.dismiss` | By link id: the later one wins. `link.undo` of a link that is gone is dropped without a trace. A link to `person:` never waits in the outbox |
| `note.addWords` | By `me`, on a note that is gone: kept as a note of its own, as a thought is. By `ai`, refused because words are there or the note is gone: dropped without a trace |
| `workout.complete` with a `key` | `sentAgain` already joins the two |
| `routine.delete` | A deletion: wins |

**Lists added since,** for `join`: `topics` by id (the ids come from the name, so the same topic made twice is one; `also` is united), `noteLinks` by id, `rhythm.logs` by id (habit and day), `body.workouts` and `body.plan` by id. The sound of recordings stays on the device that made it (`src/core/recordings.ts`); only the note and its words are shared.

**`AI` allowances** live in the same object under other keys, and `POST /api/transcribe` already uses the object's `fetch`: step 2 must route by path there, not replace it.
