/** Every number the drawing is tuned with. Sources and measurements: docs/LOOK.md. Pixel values are CSS px at 890 px high. */
export const LOOK = {
  note: {
    sprite: 19, // quad size; the glow ends inside it
    core: 1.95, // gaussian radius of the white-hot centre
    halo: 3.9, // gaussian radius of the coloured glow
    haloStrength: 0.17,
    size: [0.56, 0.75, 0.3] as const, // smallest, extra at random (mostly little), extra for the most linked
    brightness: [0.22, 1.05, 0.95] as const, // dimmest, extra at random (mostly little), extra for the most linked
    whiten: 0.9, // how far the centre goes toward white
    crowd: 2000, // above this many notes, points get smaller
    minSize: 0.3,
    crowdLight: 6000, // above this many, they also get dimmer, so clumps do not burn out
    minLight: 0.3,
  },
  dust: {
    count: 120_000,
    size: [1.3, 2.9] as const,
    alpha: [0.08, 0.4] as const,
    coreWhiten: 0.72, // core dust, where a shape has cores: how white
    coreBoost: 2.4, // and how much stronger
    thinFrom: 10_000, // past this many notes the notes themselves fill the shape, so dust is thinned
    thinMin: 0.3,
  },
  haze: { sample: 3000, size: 34, alpha: 0.0048 }, // drawn from core dust only, so it hugs each galaxy
  thread: { alpha: 0.075, referenceLinks: 3400, pulse: 0.5, max: 15_000, faintMax: 10_000 },
  bloom: { strength: 0.3, radius: 0.1, threshold: 0.0 },
  tone: { toe: 0.075, exposure: 1.6, whiteFrom: 2.2, whiteTo: 9, white: 0.55, background: [0.0012, 0.0013, 0.002] as const },
  // where the light of a whole neighbourhood adds up past `knee`, the exposure there is held down by `strength`, so
  // that a crowded middle keeps its dots and colours instead of burning white. `copy`: which of the glow's blurred
  // copies says how bright a neighbourhood is (2 is an eighth of the frame's size)
  hold: { knee: 0.1, strength: 4.5, copy: 2 },
  flow: { ms: 820, stagger: 0.18, swirl: 0.1 },
  // faint: how much of their light points have while still packed together at the start
  burst: { ms: 1300, scale: 0.06, faint: 0.25 },
  drift: { swayRad: 0.085, swayPeriod: 46, wobble: 0.35 },
  focusDim: 0.14,
  periodDim: 0.1, // notes and dust from outside the chosen months
  selectDim: 0.42,
} as const;

/**
 * Per shape. Strength of threads, dust, haze, notes and bloom; size of note points; colour depth; and how
 * much it has cores (white, strong centres), depth (far side darker), a rim, and long threads faded.
 */
// a chart is read, not admired: no threads, little dust and glow
const CHART = { thread: 0, dust: 0.3, haze: 0, note: 1, size: 0.9, bloom: 0.3, sat: 1.1, core: 0, depth: 0, rim: 0, long: 0 } as const;
export const SHAPE_LOOK = {
  timeline: CHART,
  areas: { ...CHART, dust: 0.5 },
  branches: { ...CHART, dust: 0.6 },
  'clusters-month': CHART,
  'clusters-group': CHART,
  'clusters-author': CHART,
  galaxies: { thread: 0.05, dust: 1.15, haze: 1.1, note: 1.2, size: 1.04, bloom: 1, sat: 1, core: 1, depth: 0, rim: 0, long: 0 },
  brain: { thread: 0.66, dust: 0.48, haze: 0.3, note: 0.95, size: 0.7, bloom: 0.42, sat: 1.4, core: 0, depth: 0.85, rim: 0, long: 1 },
  planet: { thread: 0.04, dust: 0.6, haze: 0, note: 0.66, size: 0.7, bloom: 1.2, sat: 1.7, core: 0, depth: 0.35, rim: 1, long: 0 },
  spiral: { thread: 0.03, dust: 0.45, haze: 0, note: 0.56, size: 0.64, bloom: 1.2, sat: 1.35, core: 0, depth: 0.4, rim: 0, long: 0 },
  tree: { thread: 0.03, dust: 0.55, haze: 0, note: 0.66, size: 0.72, bloom: 1.3, sat: 1.25, core: 0, depth: 0.3, rim: 0, long: 0 },
} as const;

/** The colours of the groups, from the tokens: of the groups in their order, then of what is in none and of people. */
export function groupColors(root: Element = document.documentElement): { groups: string[]; unsorted: string; people: string } {
  const style = getComputedStyle(root);
  const token = (name: string) => style.getPropertyValue(`--astral-${name}`).trim();
  return { groups: token('groups').split(/\s+/), unsorted: token('unsorted'), people: token('people') };
}
