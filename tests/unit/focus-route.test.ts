import { expect, it } from 'vitest';
import { askedFor } from '../../src/regions/focus/FocusSheet';
import { seed } from './helpers';

it('reads #/focus/new and #/focus/task/<id>, and nothing for an unknown id', () => {
  const { tasks } = seed().focus;
  expect(askedFor(['new'], tasks)).toBe('new');
  expect(askedFor(['task', 'task-kawing-1'], tasks)).toMatchObject({ id: 'task-kawing-1' });
  for (const path of [['task', 'gone'], ['task'], ['calendar'], []]) expect(askedFor(path, tasks)).toBeUndefined();
});
