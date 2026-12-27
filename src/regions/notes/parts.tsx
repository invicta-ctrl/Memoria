import { useEffect, useState } from 'react';
import { Pill } from '../../components';
import { parseInput } from '../../core/parse-input';
import type { Recording } from '../../core/recordings';
import type { Person } from '../../core/types';

/** The text as typed, with its #tags, [[links]] and @handles picked out. */
export function Highlighted({ text }: { text: string }) {
  return <>{parseInput(text).tokens.map((t) => (t.type === 'text' ? t.raw : <span key={t.start} className="notes-token">{t.raw}</span>))}</>;
}

/** What the parser finds, shown while typing. */
export function Found({ text, people }: { text: string; people: Person[] }) {
  const { tags, links, handles } = parseInput(text);
  const named = (handle: string) => people.find((p) => p.handle === handle)?.name;
  const groups = [
    { label: 'Tags', items: tags.map((t) => `#${t}`) },
    { label: 'Links', items: links },
    { label: 'People', items: handles.map((h) => (named(h) ? `@${h} (${named(h)})` : `@${h}`)) },
  ].filter((g) => g.items.length);
  return (
    <div className="notes-found" aria-live="polite">
      {groups.map((group) => (
        <div key={group.label} className="notes-found-row">
          <span className="notes-found-label">{group.label}</span>
          <ul aria-label={group.label}>
            {group.items.map((item) => <li key={item}><Pill tone="accent">{item}</Pill></li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** A recording, played from memory. */
export function Playback({ recording }: { recording: Recording }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const made = URL.createObjectURL(new Blob([recording.sound], { type: recording.type }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [recording]);
  return url ? <audio className="notes-player" controls src={url} aria-label="Your recording" /> : null;
}
