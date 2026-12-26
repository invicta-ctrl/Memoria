import { expect, it } from 'vitest';
import { visible } from '../../src/core/visible';
import { apply, seed } from './helpers';

it('keeps the thesis in the data and off every screen', () => {
  const data = apply(seed(), { type: 'task.complete', taskId: 'task-rca-1' });
  const shown = visible(data);
  expect(shown.focus.projects.map((p) => p.id)).not.toContain('rca-thesis');
  expect(shown.focus.tasks.some((t) => t.projectId === 'rca-thesis')).toBe(false);
  expect(shown.mind.nodes.some((n) => n.refId === 'task-rca-1')).toBe(false);
  expect(shown.mind.edges.every((e) => shown.mind.nodes.some((n) => n.id === e.source))).toBe(true);
  expect(data.focus.projects.map((p) => p.id)).toContain('rca-thesis');
  expect(shown.notes).toBe(data.notes);
  expect(visible(shown)).toBe(shown);
});
