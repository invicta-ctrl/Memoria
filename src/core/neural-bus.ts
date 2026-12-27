// One event in, every affected region updated: Mind gets a node and an edge, Rhythm ticks, Body's
// heatmap and fuel target move, and Pulse sees the activity. Pure: it returns new data.
import { weekStart } from './dates';
import { tickDay } from './habits';
import { hubId, withMap } from './mind-map';
import { emptyMuscleSets, FUEL_TARGETS, fuelMet, hardest, SLEEP_GATE_HOURS } from './rules';
import { noteKeys } from './topics';
import { MUSCLE_GROUPS, REGION_IDS } from './types';
import type { AppData, BodyState, DayIntensity, DayKey, FuelDay, Habit, MemoryEvent, MemoryEventKind, MindNodeKind, MindState, MuscleSets, Note, RegionId, RhythmState, WorkoutSession } from './types';

export { hubId, personNode } from './mind-map';
export const EVENT_CAP = 200;
const HUB_LABEL: Record<RegionId, string> = { pulse: 'Pulse', mind: 'Mind', notes: 'Notes', body: 'Body', rhythm: 'Rhythm', focus: 'Focus', network: 'Network' };

export function emptyMind(at: string): MindState {
  return { nodes: REGION_IDS.map((region) => ({ id: hubId(region), kind: 'hub', label: HUB_LABEL[region], region, pillar: region === 'network' ? 'people' : region === 'body' ? 'body' : 'mind', createdAt: at })), edges: [] };
}

const EVENT_NODE: Partial<Record<MemoryEvent['kind'], MindNodeKind>> = { 'workout.completed': 'workout', 'task.completed': 'task' };

/** Adds the node of a finished workout or task. Notes are mapped from the saved records, in mind-map.ts. */
export function addToMind(mind: MindState, event: MemoryEvent): MindState {
  const kind = EVENT_NODE[event.kind];
  const id = `${kind}:${event.refId}`;
  if (!kind || mind.nodes.some((n) => n.id === id)) return mind;
  const hub = hubId(event.region);
  return {
    nodes: [...mind.nodes, { id, kind, label: event.title, region: event.region, pillar: event.pillar, createdAt: event.at, refId: event.refId }],
    edges: [...mind.edges, { id: `${id}>${hub}`, source: id, target: hub, kind: 'belongs' }],
  };
}

/** Takes back the tick on the habits that this kind of event had ticked for a day. */
export const untickHabits = (habits: Habit[], kind: MemoryEventKind, day: DayKey): Habit[] =>
  habits.map((h) => (h.autoTick.includes(kind) ? { ...h, history: h.history.filter((d) => d !== day) } : h));

/** `data` already holds what the event records. */
function tickHabits(data: AppData, event: MemoryEvent): RhythmState {
  if (event.kind === 'sleep.logged' && (event.hours ?? 0) < SLEEP_GATE_HOURS) return data.rhythm;
  // shortcut: a target lowered later does not tick by itself; the next meal or a manual tick does.
  if (event.kind === 'meal.logged' && !fuelMet(data, event.day)) return data.rhythm;
  return tickDay(data.rhythm, event.kind, event.day);
}

function updateBody(body: BodyState, event: MemoryEvent): BodyState {
  if (event.kind !== 'workout.completed') return body;
  let { weekly, fuelDays } = body;

  if (event.muscles) {
    const start = weekStart(event.day);
    const current = weekly.find((w) => w.weekStart === start)?.sets ?? emptyMuscleSets();
    const sets = { ...current };
    for (const muscle of MUSCLE_GROUPS) sets[muscle] += event.muscles[muscle] ?? 0;
    weekly = [...weekly.filter((w) => w.weekStart !== start), { weekStart: start, sets }].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  }

  // A second, lighter session never lowers the day's target.
  const before = fuelDays.find((f) => f.date === event.day);
  const intensity = hardest(before?.intensity ?? 'rest', event.intensity ?? 'moderate') ?? 'moderate';
  fuelDays = [...fuelDays.filter((f) => f.date !== event.day), fuelDay(event.day, intensity, before?.hand)];
  return { ...body, weekly, fuelDays };
}

export const fuelDay = (date: DayKey, intensity: DayIntensity, hand?: DayIntensity): FuelDay => ({ date, intensity, targetKcal: FUEL_TARGETS[intensity], ...(hand ? { hand } : {}) });

/** The reverse of logging a workout: the data as if this session had never been saved. */
export function withoutWorkout(data: AppData, session: WorkoutSession): AppData {
  const sessions = data.body.sessions.filter((s) => s.id !== session.id);
  const sameDay = sessions.filter((s) => s.date === session.date);

  const start = weekStart(session.date);
  const weekly = data.body.weekly.map((week) => {
    if (week.weekStart !== start) return week;
    const sets = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, Math.max(0, week.sets[m] - (session.muscles[m] ?? 0))])) as MuscleSets;
    return { ...week, sets };
  });

  let { fuelDays } = data.body;
  const fuel = fuelDays.find((f) => f.date === session.date);
  // A level that is already the one chosen by hand stays as it is.
  if (fuel && fuel.intensity !== fuel.hand) {
    const level = hardest(fuel.hand, ...sameDay.map((s) => s.intensity));
    fuelDays = [...fuelDays.filter((f) => f !== fuel), ...(level ? [fuelDay(session.date, level, fuel.hand)] : [])];
  }

  const node = `workout:${session.id}`;
  return {
    ...data,
    body: { ...data.body, sessions, weekly, fuelDays },
    mind: { nodes: data.mind.nodes.filter((n) => n.id !== node), edges: data.mind.edges.filter((e) => e.source !== node && e.target !== node) },
    rhythm: sameDay.length ? data.rhythm : { ...data.rhythm, habits: untickHabits(data.rhythm.habits, 'workout.completed', session.date) },
    events: data.events.filter((e) => !(e.kind === 'workout.completed' && e.refId === session.id)),
  };
}

/** The reverse of capturing a note: the data as if it had never been saved. */
export function withoutNote(data: AppData, note: Note): AppData {
  const notes = data.notes.filter((n) => n.id !== note.id);
  const noteLinks = data.noteLinks.filter((l) => l.noteId !== note.id && l.to !== `note:${note.id}`);
  const next = { ...data, notes, noteLinks };
  // A topic that this note brought in leaves with it, unless something else uses it or it was changed since.
  const used = new Set([...noteKeys(next).values()].flatMap((keys) => [...keys]));
  return withMap({
    ...next,
    topics: data.topics.filter((t) => t.createdAt !== note.createdAt || t.also.length > 0 || used.has(`topic:${t.id}`)),
    rhythm: notes.some((n) => n.date === note.date) ? data.rhythm : { ...data.rhythm, habits: untickHabits(data.rhythm.habits, 'note.captured', note.date) },
    events: data.events.filter((e) => !(e.kind === 'note.captured' && e.refId === note.id)),
  });
}

/** Applying the same event twice changes nothing. */
export function applyMemoryEvent(data: AppData, event: MemoryEvent): AppData {
  if (data.events.some((e) => e.id === event.id)) return data;
  const priority = event.kind === 'task.completed' && data.priority?.taskId === event.refId ? { ...data.priority, done: true } : data.priority;
  const next = {
    ...data,
    priority,
    mind: addToMind(data.mind, event),
    rhythm: tickHabits(data, event),
    body: updateBody(data.body, event),
    events: [...data.events, event].slice(-EVENT_CAP),
  };
  return event.kind.startsWith('note.') ? withMap(next) : next;
}
