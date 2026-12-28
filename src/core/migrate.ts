// Brings saved data from an earlier schema up to the current one. The result still goes through isAppData.
import { LISTS } from './data-adapter';
import { dayKey, weekStart } from './dates';
import { withMap } from './mind-map';
import { fuelDay } from './neural-bus';
import { linkTarget } from './parse-input';
import { emptyMuscleSets, hardest, sessionLoad } from './rules';
import { noteKeys } from './topics';
import { MUSCLE_GROUPS, RELATION_KEYS } from './types';
import type { AppData, FuelDay, MuscleSets, Note, WorkoutSession } from './types';
import { linkWorkouts } from './workouts';

/** Version 1 did not keep what a session added, or which day targets were chosen by hand. */
function toVersion2(data: AppData): AppData {
  const sessions: WorkoutSession[] = data.body.sessions.map((s) => ({ ...s, ...sessionLoad(s, data.body) }));
  const fuelDays: FuelDay[] = data.body.fuelDays.map((f) => {
    const fromSessions = hardest(...sessions.filter((s) => s.date === f.date).map((s) => s.intensity));
    // A level that the day's workouts do not explain was chosen by hand.
    return f.intensity === fromSessions ? f : { ...f, hand: f.intensity };
  });
  return { ...data, body: { ...data.body, sessions, fuelDays } };
}

/** A note as versions 1 and 2 kept it. */
interface OldNote extends Omit<Note, 'blocks'> {
  own: string;
  derived?: string;
  thoughts: { id: string; at: string; text: string }[];
}

/** Version 2 told the person's words from a machine's only by where they were. Now each text says whose it is. */
function toVersion3(data: AppData): AppData {
  const notes = (data.notes as unknown as OldNote[]).map(({ own, derived, thoughts, ...note }): Note => ({
    ...note,
    blocks: [
      { id: `${note.id}-1`, kind: 'original', by: 'me', text: own, at: note.createdAt },
      ...(derived ? [{ id: `${note.id}-2`, kind: 'derived', by: 'ai', text: derived, at: note.createdAt } as const] : []),
      ...thoughts.map((t) => ({ ...t, kind: 'thought', by: 'me' }) as const),
    ],
  }));
  return { ...data, notes };
}

/** Version 4 keeps what the person decided about the training plan. */
const toVersion4 = (data: AppData): AppData => ({ ...data, body: { ...data.body, plan: [] } });

/** Version 5 keeps saved workouts. The lift days already in the weekly plan become them. */
const toVersion5 = (data: AppData): AppData => ({ ...data, body: { ...data.body, ...linkWorkouts(data.body.split, data.settings.restSeconds) } });

/** Version 6 keeps amounts and skipped days, and no history changes. */
const toVersion6 = (data: AppData): AppData => ({ ...data, rhythm: { ...data.rhythm, logs: [] } });

/** Version 7 makes a topic of every [[link]] that names nothing else, and works out the map and its pillars again. */
const toVersion7 = (data: AppData): AppData => withMap({ ...data, topics: [], noteLinks: [] });

/**
 * Version 8 lets a voice note have no words yet, with the machine's words added when they come. Nothing saved before
 * changes: the number only keeps a build from before from showing such a note as an empty one and writing over it.
 */
const toVersion8 = (data: AppData): AppData => data;

/** Version 9 keeps what is at home, what to buy and what it cost. */
const addKitchen = (data: AppData): AppData => ({ ...data, body: { ...data.body, kitchen: data.body.kitchen ?? [] } });

/** An id the app gave: a prefix, the time in base 36, and more. The sample's ids were written by hand. */
const appMade = (id: string) => /^[a-z]+-[0-9a-z]{8,}-/.test(id) || id.startsWith('session-once-');

/**
 * Version 10 starts empty: the sample that earlier versions began with leaves. A record stays when the app gave it its
 * id, when it is dated after the day the app was first opened, or when something of the person's uses it. When in
 * doubt it stays. The adapter keeps a copy of everything as it was.
 */
function toVersion10(data: AppData): AppData {
  // Only the sample ever filled these, so without them there is nothing to take out.
  if (!data.core.devices.length && !data.core.vault.length && !data.core.telemetry.length) return data;
  const opened = data.mind.nodes.find((n) => n.id === 'hub:pulse')?.createdAt;
  const openDay = opened ? dayKey(new Date(opened)) : '';
  const after = (at: string | undefined) => at !== undefined && (at.length > 10 ? dayKey(new Date(at)) : at) > openDay;
  const events = data.events.filter((e) => appMade(e.id));
  /** What the person did something with. */
  const used = new Set(events.flatMap((e) => [e.refId, e.parentId ?? '']));
  const mine = (id: string, at?: string) => appMade(id) || used.has(id) || after(at);

  // Suggested links are only ever the person's decisions.
  const linked = new Set(data.noteLinks.filter((l) => l.state === 'linked').flatMap((l) => [l.noteId, l.to.replace(/^note:/, '')]));
  const notes = data.notes.filter((n) => mine(n.id, n.date) || linked.has(n.id) || n.blocks.some((b) => mine(b.id, b.at)));
  const named = new Set([...[...noteKeys({ ...data, notes }).values()].flatMap((keys) => [...keys]), ...data.noteLinks.map((l) => l.to)]);

  const tasks = data.focus.tasks.filter((t) => mine(t.id, t.createdAt) || after(t.completedAt));
  const projects = data.focus.projects.filter((p) => appMade(p.id) || named.has(`project:${p.id}`) || tasks.some((t) => t.projectId === p.id));

  const relations = [...RELATION_KEYS, 'knows'] as const;
  const theirs = new Set(data.people.filter((p) => appMade(p.id)).flatMap((p) => relations.flatMap((k) => p[k] ?? [])).map((v) => linkTarget(v).toLowerCase()));
  for (const task of tasks) if (task.delegateTo) theirs.add(task.delegateTo.toLowerCase());
  const stays = data.people.filter((p) => p.is_self || appMade(p.id) || named.has(`person:${p.id}`) || theirs.has(p.name.toLowerCase()));
  const gone = new Set(data.people.filter((p) => !stays.includes(p)).map((p) => p.name.toLowerCase()));
  const people = stays.map((person) => {
    const next = { ...person };
    for (const key of relations) {
      const list = next[key]?.filter((v) => !gone.has(linkTarget(v).toLowerCase()));
      if (list?.length) next[key] = list;
      else delete next[key];
    }
    return next;
  });

  // A habit from the sample stays once it was ticked or counted, without the made-up days before.
  const logged = (id: string) => data.rhythm.logs.some((l) => l.habitId === id && l.date > openDay);
  const habits = data.rhythm.habits.flatMap((h) => {
    if (appMade(h.id)) return [h];
    const history = h.history.filter((d) => d >= openDay);
    return history.length || logged(h.id) ? [{ ...h, history }] : [];
  });
  const logs = data.rhythm.logs.filter((l) => habits.some((h) => h.id === l.habitId) && (appMade(l.habitId) || l.date > openDay));

  const { body } = data;
  const meals = body.meals.filter((m) => mine(m.id, m.date));
  // A food of the person's own: one they saved, ate, or gave the carbs or fat that the sample's never had.
  const usuals = body.usuals.filter((u) => appMade(u.id) || u.carbsG !== undefined || u.fatG !== undefined || meals.some((m) => m.usualId === u.id));
  const sessions = body.sessions.filter((s) => mine(s.id, s.date));
  // A plan the person had built replaced the sample's whole week.
  const built = body.plan.some((m) => m.kind === 'setup');
  const moved = new Set(body.plan.flatMap((m) => (m.kind === 'change' ? [m.splitId] : [])));
  const trained = new Set([
    ...sessions.flatMap((s) => [s.workoutId, s.splitId]),
    ...body.split.filter((s) => appMade(s.id)).map((s) => s.workoutId),
    ...body.workouts.filter((w) => appMade(w.id) || w.items.some((i) => !i.id.startsWith(`${w.id}-`))).map((w) => w.id),
  ]);
  const split = body.split.filter((s) => built || appMade(s.id) || moved.has(s.id) || trained.has(s.id) || (s.workoutId !== undefined && trained.has(s.workoutId)));
  const workouts = body.workouts.filter((w) => trained.has(w.id) || split.some((s) => s.workoutId === w.id));

  // Weekly sums and the days up to the first one are made again from the sessions that stay.
  const weeks = new Map<string, MuscleSets>();
  for (const session of sessions) {
    const start = weekStart(session.date);
    const sets = weeks.get(start) ?? emptyMuscleSets();
    for (const muscle of MUSCLE_GROUPS) sets[muscle] += session.muscles[muscle] ?? 0;
    weeks.set(start, sets);
  }
  const weekly = [...weeks].map(([start, sets]) => ({ weekStart: start, sets })).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const early = [...new Set(sessions.map((s) => s.date))].filter((date) => date <= openDay);
  const fuelDays = [
    ...early.map((date) => fuelDay(date, hardest(...sessions.filter((s) => s.date === date).map((s) => s.intensity))!)),
    ...body.fuelDays.filter((f) => after(f.date)),
  ];

  // The sample's priority was tied to one of its tasks.
  const { priority } = data;
  const keepPriority = priority && (after(priority.date) || !priority.taskId || appMade(priority.taskId));

  const topics = data.topics.filter((t) => named.has(`topic:${t.id}`) || t.also.length > 0 || after(t.createdAt));
  const there = new Set([...notes.map((n) => `note:${n.id}`), ...topics.map((t) => `topic:${t.id}`), ...people.map((p) => `person:${p.id}`), ...projects.map((p) => `project:${p.id}`)]);
  const noteLinks = data.noteLinks.filter((l) => there.has(`note:${l.noteId}`) && (l.to.startsWith('tag:') || there.has(l.to)));

  const records = new Set([...sessions.map((s) => `workout:${s.id}`), ...tasks.map((t) => `task:${t.id}`), ...people.map((p) => `person:${p.id}`)]);
  const nodes = data.mind.nodes.filter((n) => !['workout', 'task', 'person'].includes(n.kind) || records.has(n.id));
  const ids = new Set(nodes.map((n) => n.id));

  return withMap({
    ...data,
    priority: keepPriority ? priority : null,
    sleep: data.sleep.filter((s) => used.has(s.date) || after(s.date)),
    body: { ...body, split, workouts, sessions, usuals, meals, fuelDays, weekly, monthly: body.monthly.filter((m) => m.month >= openDay.slice(0, 7)) },
    rhythm: { habits, logs, resets: data.rhythm.resets.filter((r) => mine(r.id, r.at)) },
    focus: {
      projects,
      tasks,
      // The cylinders have no history of their own, so they stay with their project.
      thesisMatrix: projects.some((p) => p.id === 'rca-thesis') ? data.focus.thesisMatrix : [],
      pointers: data.focus.pointers.filter((p) => appMade(p.id)),
    },
    notes,
    topics,
    noteLinks,
    people,
    mind: { nodes, edges: data.mind.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) },
    core: { ...data.core, devices: [], vault: [], telemetry: [], audit: data.core.audit.filter((a) => appMade(a.id)) },
    events,
  });
}

/** STEPS[0] takes version 1 to version 2, and so on. */
const STEPS = [toVersion2, toVersion3, toVersion4, toVersion5, toVersion6, toVersion7, toVersion8, addKitchen, toVersion10];

export const CURRENT_VERSION = STEPS.length + 1;

/** null for a version this build does not know. Damaged data may throw. */
export function migrate(version: number, data: AppData, to = CURRENT_VERSION): AppData | null {
  if (!Number.isInteger(version) || version < 1 || version > CURRENT_VERSION) return null;
  return STEPS.slice(version - 1, to - 1).reduce((value, step) => step(value), data);
}

/**
 * Whether bringing data of `version` up to now leaves out something that was there, which only version 10 does. The
 * map is left out of the comparison: it is worked out from the rest.
 */
export function takesOut(version: number, data: AppData): boolean {
  if (version >= 10) return false;
  const was = migrate(version, data, 9)!;
  const now = migrate(version, data)!;
  const rows = (of: AppData) => LISTS.filter((path) => !path.startsWith('mind.')).flatMap((path) => (path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], of) as unknown[]).map((row) => path + JSON.stringify(row)));
  const stays = new Set(rows(now));
  return rows(was).some((row) => !stays.has(row)) || (!!was.priority && !now.priority);
}
