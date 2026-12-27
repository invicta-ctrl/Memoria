import { describe, expect, it } from 'vitest';
import { blankData } from '../../src/core/blank';
import { DeviceAdapter, isAppData } from '../../src/core/data-adapter';
import { fuelMet, hasTargets } from '../../src/core/rules';
import { apply, MemoryStore, NOW, TODAY } from './helpers';

/** What a new app already has. Every other list is empty, and a list added later has to be too. */
const TOOLS = ['body.exercises', 'body.usuals', 'people', 'mind.nodes'];

function lists(value: object, path = ''): [string, unknown[]][] {
  return Object.entries(value).flatMap(([key, child]): [string, unknown[]][] =>
    Array.isArray(child) ? [[path + key, child]] : child && typeof child === 'object' ? lists(child, `${path}${key}.`) : []);
}

describe('a new Memoria', () => {
  const data = blankData(NOW);

  it('holds no record of anyone, only the tools', () => {
    expect(isAppData(data)).toBe(true);
    expect(lists(data).filter(([path, list]) => !TOOLS.includes(path) && list.length).map(([path]) => path)).toEqual([]);
    expect(data.priority).toBeNull();
    expect(data.people).toEqual([{ id: 'me', type: 'person', tags: ['person'], name: 'Me', groups: [], is_self: true, private: true, ring: 'self', facts: [] }]);
    expect(data.mind.nodes.every((n) => n.kind === 'hub')).toBe(true);
    expect(data.mind.edges).toEqual([]);
    expect(data.body.exercises.length).toBeGreaterThan(0);
    expect(data.body.usuals.length).toBeGreaterThan(0);
  });

  it('is what an empty device opens with, and keeps what is then written', async () => {
    const store = new MemoryStore();
    const open = () => new DeviceAdapter({ store, seed: blankData, small: null, now: () => NOW });
    expect((await open().load()).status).toEqual({ state: 'ok' });
    await open().dispatch({ type: 'note.capture', text: 'First thought', source: 'text' });
    expect((await open().load()).data.notes).toHaveLength(1);
  });

  it('has no food targets until they are set, so a meal meets none', () => {
    expect(hasTargets(data.settings)).toBe(false);
    const fed = apply(data, { type: 'meal.log', name: 'Feast', kcal: 5000, proteinG: 200 });
    expect(fuelMet(fed, TODAY)).toBe(false);
    const set = apply(fed, { type: 'settings.update', patch: { kcalTargets: { rest: 2100, moderate: 2300, heavy: 2500 }, proteinTargetG: 120 } });
    expect(fuelMet(set, TODAY)).toBe(true);
    expect(() => apply(data, { type: 'settings.update', patch: { kcalTargets: { rest: 20, moderate: 2300, heavy: 2500 } } })).toThrow();
  });
});
