/** Steps the drawing walks down when the machine cannot hold 60 frames a second. */
export const QUALITY = [
  { dpr: 1.5, dust: 1, haze: 1, bloomScale: 1, bloom: true },
  { dpr: 1.25, dust: 1, haze: 1, bloomScale: 0.75, bloom: true },
  { dpr: 1, dust: 0.75, haze: 0.8, bloomScale: 0.75, bloom: true },
  { dpr: 1, dust: 0.5, haze: 0.6, bloomScale: 0.5, bloom: true },
  { dpr: 0.85, dust: 0.3, haze: 0.4, bloomScale: 0.5, bloom: false },
] as const;

/** shortcut: only steps down (vsync hides spare headroom); a reload starts again at full. */
export const nextLevel = (level: number, averageMs: number) => (averageMs > 18.6 ? Math.min(level + 1, QUALITY.length - 1) : level);
