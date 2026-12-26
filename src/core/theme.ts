import { useSyncExternalStore } from 'react';
import type { ThemePreference } from './types';

const watchTheme = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
};

/** The theme on screen. A canvas or Three.js scene lists it as a dependency, to read its colors again. */
export const useThemeName = (): 'dark' | 'light' => useSyncExternalStore(watchTheme, () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));

const light = () => window.matchMedia('(prefers-color-scheme: light)');

/** Sets data-theme on the page. Returns a cleanup for the "system" listener. */
export function applyTheme(preference: ThemePreference): () => void {
  const media = light();
  const apply = () => {
    const theme = preference === 'system' ? (media.matches ? 'light' : 'dark') : preference;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', readToken('--bg'));
  };
  apply();
  if (preference !== 'system') return () => undefined;
  media.addEventListener('change', apply);
  return () => media.removeEventListener('change', apply);
}

/** A token's current value, such as "--heat-2". Usable directly as a 2D canvas fillStyle. */
export const readToken = (name: `--${string}`): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** A token as sRGB channels from 0 to 1, for Three.js, which cannot parse OKLCH: color.setRGB(r, g, b, SRGBColorSpace). */
export function tokenRgb(name: `--${string}`): { r: number; g: number; b: number; a: number } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return { r: 0.5, g: 0.5, b: 0.5, a: 1 };
  context.fillStyle = readToken(name);
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
  return { r: r / 255, g: g / 255, b: b / 255, a: a / 255 };
}

/**
 * Home and the profile are a dark stage in both themes. With the Core sheet open they show the chosen theme, so the
 * switch there can be seen working.
 */
export function applyScreenTheme(stage: boolean, preference: ThemePreference): () => void {
  document.documentElement.toggleAttribute('data-stage', stage);
  return applyTheme(stage ? 'dark' : preference);
}
