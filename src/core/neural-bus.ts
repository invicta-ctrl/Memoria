// One event in, every affected region updated: Mind gets a node and an edge, Rhythm ticks, Body's
// heatmap and fuel target move, and Pulse sees the activity. Pure: it returns new data.
import { weekStart } from './dates';
import { emptyMuscleSets, FUEL_TARGETS, fuelMet, SLEEP_GATE_HOURS } from './rules';
import { MUSCLE_GROUPS } from './types';
import type { AppData, BodyState, DayIntensity, DayKey, Habit, MemoryEvent, MemoryEventKind, MindEdge, MindNode, MindNodeKind, MindState, Person, RegionId } from './types';

export const EVENT_CAP = 200;
export const REGION_IDS: RegionId[] = ['pulse', 'mind', 'notes', 'body', 'rhythm', 'focus', 'network'];
const HUB_LABEL: Record<RegionId, string> = { pulse: 'Pulse', mind: 'Mind', notes: 'Notes', body: 'Body', rhythm: 'Rhythm', focus: 'Focus', network: 'Network' };
const INTENSITY_ORDER: DayIntensity[] = ['rest', 'moderate', 'heavy'];

export const hubId = (region: RegionId) => `hub:${region}`;

export function emptyMind(at: string): MindState {
  return { nodes: REGION_IDS.map((region) => ({ id: hubId(region), kind: 'hub', label: HUB_LABEL[region], region, pillar: region === 'network' ? 'people' : region === 'body' ? 'body' : 'mind', createdAt: at })), edges: [] };
}

const EVENT_NODE: Partial<Record<MemoryEvent['kind'], MindNodeKind>> = { 'workout.completed': 'workout', 'note.captured': 'note', 'note.thought_added': 'thought', 'task.completed': 'task' };

/** Adds the event's node and edges. Events that are not memories (meals, sleep, resets) add nothing. */
export function addToMind(mind: MindState, event: MemoryEvent, people: Person[] = []): MindState {
  const kind = EVENT_NODE[event.kind];
  if (!kind) return mind;
  const nodes = new Map(mind.nodes.map((n) => [n.id, n]));
  const edges = new Map(mind.edges.map((e) => [e.id, e]));
  const node = (n: MindNode) => { if (!nodes.has(n.id)) nodes.set(n.id, n); };
  const edge = (source: string, target: string, edgeKind: MindEdge['kind']) => {
    const id = `${source}>${target}`;
    if (source !== target && !edges.has(id)) edges.set(id, { id, source, target, kind: edgeKind });
  };

  const id = `${kind}:${event.refId}`;
  node({ id, kind, label: event.title, region: event.region, pillar: event.pillar, createdAt: event.at, refId: event.refId });
  if (kind === 'thought' && event.parentId && nodes.has(`note:${event.parentId}`)) edge(id, `note:${event.parentId}`, 'adds');
  else edge(id, hubId(event.region), 'belongs');

  for (const tag of event.tags ?? []) {
    node({ id: `tag:${tag}`, kind: 'tag', label: `#${tag}`, region: 'mind', pillar: event.pillar, createdAt: event.at });
    edge(id, `tag:${tag}`, 'tagged');
  }
  for (const person of people) {
    const mentioned = (person.handle !== undefined && (event.handles ?? []).includes(person.handle.toLowerCase())) || (event.links ?? []).some((l) => l.toLowerCase() === person.name.toLowerCase());
    if (!mentioned) continue;
    node(personNode(person, event.at));
    edge(id, `person:${person.id}`, 'mentions');
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

export const personNode = (person: Person, at: string): MindNode => ({ id: `person:${person.id}`, kind: 'person', label: person.name, region: 'network', pillar: 'people', createdAt: at, refId: person.id, private: person.private });

/** Takes back the tick on the habits that this kind of event had ticked for a day. */
export const untickHabits = (habits: Habit[], kind: MemoryEventKind, day: DayKey): Habit[] =>
  habits.map((h) => (h.autoTick.includes(kind) ? { ...h, history: h.history.filter((d) => d !== day) } : h));

/** `data` already holds what the event records. */
function tickHabits(data: AppData, event: MemoryEvent): Habit[] {
  const { habits } = data.rhythm;
  if (event.kind === 'sleep.logged' && (event.hours ?? 0) < SLEEP_GATE_HOURS) return habits;
  // shortcut: a target lowered later does not tick by itself; the next meal or a manual tick does.
  if (event.kind === 'meal.logged' && !fuelMet(data, event.day)) return habits;
  return habits.map((h) => (h.autoTick.includes(event.kind) && !h.history.includes(event.day) ? { ...h, history: [...h.history, event.day].sort() } : h));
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
  const before = fuelDays.find((f) => f.date === event.day)?.intensity ?? 'rest';
  const wanted = event.intensity ?? 'moderate';
  const intensity = INTENSITY_ORDER.indexOf(wanted) > INTENSITY_ORDER.indexOf(before) ? wanted : before;
  fuelDays = [...fuelDays.filter((f) => f.date !== event.day), { date: event.day, intensity, targetKcal: FUEL_TARGETS[intensity] }];
  return { ...body, weekly, fuelDays };
}

/** Applying the same event twice changes nothing. */
export function applyMemoryEvent(data: AppData, event: MemoryEvent): AppData {
  if (data.events.some((e) => e.id === event.id)) return data;
  const priority = event.kind === 'task.completed' && data.priority?.taskId === event.refId ? { ...data.priority, done: true } : data.priority;
  return {
    ...data,
    priority,
    mind: addToMind(data.mind, event, data.people),
    rhythm: { ...data.rhythm, habits: tickHabits(data, event) },
    body: updateBody(data.body, event),
    events: [...data.events, event].slice(-EVENT_CAP),
  };
}
