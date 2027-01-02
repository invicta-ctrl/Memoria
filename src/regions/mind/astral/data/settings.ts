// How the map is shown, as the person left it. Kept by the browser on this computer; nothing about any note is in it.
export interface ViewSettings {
  names: boolean; // groups and subjects named on the map
  links: boolean; // threads between linked notes
  preview: boolean; // a note's title when pointing at it
  turn: boolean; // slow turning or swaying
  speed: number;
  glow: number;
  dust: number;
}

export const USUAL: ViewSettings = { names: true, links: true, preview: true, turn: true, speed: 1, glow: 1, dust: 1 };
export const LIMITS = { speed: [0.1, 3], glow: [0, 1.6], dust: [0.1, 1] } as const;
const KEY = 'astral-brain:view';
type Place = Pick<Storage, 'getItem' | 'setItem'>;

export function loadSettings(place: Place = localStorage): ViewSettings {
  const settings = { ...USUAL };
  try {
    const kept = Object(JSON.parse(place.getItem(KEY) ?? '{}')) as Record<string, unknown>;
    for (const key of ['names', 'links', 'preview', 'turn'] as const) if (typeof kept[key] === 'boolean') settings[key] = kept[key];
    for (const key of ['speed', 'glow', 'dust'] as const) {
      const [least, most] = LIMITS[key];
      if (typeof kept[key] === 'number') settings[key] = Math.min(most, Math.max(least, kept[key]));
    }
  } catch {
    // nothing kept, or nothing that can be read: the usual view
  }
  return settings;
}

export function saveSettings(settings: ViewSettings, place: Place = localStorage) {
  try {
    place.setItem(KEY, JSON.stringify(settings));
  } catch {
    // no room or no permission: the view still works, it is only not kept
  }
}
