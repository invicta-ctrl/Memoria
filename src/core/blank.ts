// What a new Memoria starts with: nobody's records. Only a tool (the exercise catalogue), the settings and the card
// that is you. Loaded when a database is empty.
import { EXERCISES } from './catalogue';
import { emptyMind } from './neural-bus';
import type { AppData } from './types';

export function blankData(now: Date): AppData {
  return {
    // A protein target of 0 says that no food targets are set: none is made up for anyone.
    settings: { theme: 'system', heatAdjust: false, heatIndexC: 34, restSeconds: 90, proteinTargetG: 0 },
    priority: null,
    sleep: [],
    body: { exercises: EXERCISES, split: [], workouts: [], plan: [], sessions: [], usuals: [], kitchen: [], meals: [], fuelDays: [], weekly: [], monthly: [] },
    rhythm: { habits: [], resets: [], logs: [] },
    focus: { projects: [], tasks: [], thesisMatrix: [], pointers: [] },
    notes: [],
    topics: [],
    noteLinks: [],
    people: [{ id: 'me', type: 'person', tags: ['person'], name: 'Me', groups: [], is_self: true, private: true, ring: 'self', facts: [] }],
    mind: emptyMind(now.toISOString()),
    core: { devices: [], vault: [], telemetry: [], audit: [], access: { read: true, write: false } },
    events: [],
  };
}
