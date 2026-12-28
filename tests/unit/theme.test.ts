import { expect, it, vi } from 'vitest';
import { applyTheme } from '../../src/core/theme';

it('a chosen theme holds when the device changes, also after the app opened on System', () => {
  const listeners = new Set<() => void>();
  const media = { matches: true, addEventListener: (_: string, l: () => void) => listeners.add(l), removeEventListener: (_: string, l: () => void) => listeners.delete(l) };
  const root = { dataset: {} as Record<string, string> };
  vi.stubGlobal('window', { matchMedia: () => media });
  vi.stubGlobal('document', { documentElement: root, querySelectorAll: () => [] });
  const device = (light: boolean) => { media.matches = light; for (const l of [...listeners]) l(); };

  applyTheme('system');
  const leave = applyTheme('system');
  device(false);
  expect(root.dataset.theme).toBe('dark');
  leave();
  applyTheme('light');
  device(true);
  device(false);
  expect(root.dataset.theme).toBe('light');
  expect(listeners.size).toBe(0);
  vi.unstubAllGlobals();
});
