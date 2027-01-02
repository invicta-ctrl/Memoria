const PATHS = {
  galaxies: 'M2.5 8a5.5 2.4-25 1 0 11 0a5.5 2.4-25 1 0-11 0M8 8h.01',
  brain: 'M8 3v10M8 4.5C6 2 2.8 3.6 3.4 6.3C1.8 7.4 2.4 10 4 10.4C4 13 7 13.8 8 12M8 4.5C10 2 13.2 3.6 12.6 6.3C14.2 7.4 13.6 10 12 10.4C12 13 9 13.8 8 12',
  arrange: 'M2 3h3v3H2zM2 10h3v3H2zM8 3.5h6M8 5.5h4M8 10.5h6M8 12.5h3',
  shapes: 'M3 3h4v4H3zM11 2.6a2.3 2.3 0 1 0 .01 0M5 9l2.3 4H2.7zM9 9h4v4H9z',
  search: 'M7 2.5a4.5 4.5 0 1 0 .01 0M10.3 10.3L13.8 13.8',
  menu: 'M2.5 4.5h11M2.5 8h11M2.5 11.5h11',
  reset: 'M3 8a5 5 0 1 0 1.6-3.7M3 2.5v2.4h2.4',
  pause: 'M5.5 3.5v9M10.5 3.5v9',
  play: 'M5 3.5l7 4.5-7 4.5z',
  close: 'M4 4l8 8M12 4l-8 8',
  only: 'M8 5.6a2.4 2.4 0 1 0 .01 0M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3',
  view: 'M2.5 4.5h6M11.5 4.5h2M10 3v3M2.5 8h2M7.5 8h6M6 6.5v3M2.5 11.5h5M10.5 11.5h3M9 10v3',
  people: 'M6 3a2.2 2.2 0 1 0 .01 0M2 13c0-3 1.6-4.6 4-4.6S10 10 10 13M10.6 3.4a2 2 0 0 1 0 4M11.6 8.8c1.6.5 2.4 2 2.4 4.2',
  active: 'M1.5 8h3l2-5 3 10 2-5h3',
  folder: 'M2 4.5v8h12v-6.5H8L6.5 4.5z',
  file: 'M4 2.5h5l3 3v8H4zM9 2.5v3h3',
  back: 'M9.5 3.5L5 8l4.5 4.5',
  lock: 'M4 7.5h8v5.5H4zM5.6 7.5V5.6a2.4 2.4 0 0 1 4.8 0v1.9',
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A small quiet mark for a note its owner keeps private. */
export function PrivateSign({ worded = false }: { worded?: boolean }) {
  return (
    <span className="private-sign" title="Private">
      <Icon name="lock" />
      {/* where the word stands beside it, the picture says nothing of its own */}
      {!worded && <span className="visually-hidden">private</span>}
    </span>
  );
}
