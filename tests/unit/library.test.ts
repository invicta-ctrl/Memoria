import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../src/core/catalogue';
import { MUSCLE_GROUPS } from '../../src/core/types';
import { find, slips, words } from '../../src/regions/body/find';
import { choices, loadLibrary } from '../../src/regions/body/library';
import steps from '../../src/regions/body/library/steps.json';
import { apply, run, seed } from './helpers';

const library = await loadLibrary();
const first = (query: string, n = 1) => find(query, choices(EXERCISES, library)).slice(0, n).map((e) => e.name);

describe('the exercise library', () => {
  it('holds whole exercises, each once, with the first ones as they always were', () => {
    expect(library.all.length).toBeGreaterThan(700);
    expect(library.byId.size).toBe(library.all.length);
    for (const e of library.all) {
      expect(e.primary.length, e.name).toBeGreaterThan(0);
      for (const m of [...e.primary, ...e.secondary]) expect(MUSCLE_GROUPS).toContain(m);
      if (e.pic) expect(library.pictures[e.pic], e.name).toBeTruthy();
    }
    for (const own of EXERCISES.filter((e) => e.id !== 'plank')) expect(library.byId.get(own.id)).toMatchObject(own);
    for (const id of Object.keys(steps)) expect(library.byId.has(id), id).toBe(true);
  });

  it('shows one of the person’s own in place of the same one in the library', () => {
    const own = { id: 'exercise-1', name: 'Goblet Squat', primary: ['quads' as const], secondary: [] };
    const all = choices([...EXERCISES, own], library);
    expect(all.filter((e) => e.name.toLowerCase() === 'goblet squat').map((e) => e.id)).toEqual(['exercise-1']);
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    expect(choices(EXERCISES, undefined)).toHaveLength(EXERCISES.length);
  });

  it('finds short names, slips, plurals and words in any order', () => {
    expect(first('bench')).toEqual(['Bench press']);
    expect(first('ohp')).toEqual(['Overhead press']);
    expect(first('rdl')).toEqual(['Romanian deadlift']);
    expect(first('db bench')).toEqual(['Dumbbell bench press']);
    expect(first('sqaut', 3)).toContain('Back squat');
    expect(first('dedlift')).toEqual(['Deadlift']);
    expect(first('pullups')).toEqual(['Pull-up']);
    expect(first('pushup')).toEqual(['Push-up']);
    expect(first('lat puldown')).toEqual(['Lat pulldown']);
    expect(first('bulgarian')).toEqual(['Bulgarian split squat']);
    expect(first('skullcrusher', 3)).toContain('Skull crusher');
    expect(first('pec deck')).toEqual(['Butterfly (pec deck)']);
    expect(first('curl hammer')).toEqual(['Hammer curl']);
    expect(first('leg ext')).toEqual(['Leg extension']);
    expect(find('chest dumbbell', library.all).slice(0, 10).every((e) => e.primary.includes('chest') || e.name.includes('chest'))).toBe(true);
    expect(first('zzzz')).toEqual([]);
    expect(words('DB push-ups')).toEqual(['dumbbell', 'push', 'up']);
    expect(slips('sqaut', 'squat', 1)).toBe(1);
  });

  it('takes one over under its own id, once', () => {
    const goblet = library.all.find((e) => e.name === 'Goblet squat')!;
    const exercise = { id: goblet.id, name: goblet.name, primary: goblet.primary, secondary: goblet.secondary };
    expect(run(seed(), { type: 'exercise.save', exercise }).ok).toBe(false);
    const data = apply(seed(), { type: 'exercise.save', exercise, add: true });
    expect(data.body.exercises.at(-1)).toEqual(exercise);
    expect(apply(data, { type: 'exercise.save', exercise: { ...exercise, name: 'Other' }, add: true })).toEqual(data);
  });
});
