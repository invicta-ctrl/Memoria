import { useEffect, useMemo, useRef, useState } from 'react';
import { degree, PEOPLE, type Graph } from '../data/graph';
import { Icon, PrivateSign } from './icons';

/** Notes listed at first, and how many more each press gives. */
const FIRST = 100;

/** The notes of one group, the most linked first: the way to them without pointing at the map. */
export function GroupPanel({ graph, hubs, group, onOpen, onClose }: { graph: Graph; hubs: Int32Array; group: number; onOpen: (id: string) => void; onClose: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  const [most, setMost] = useState(FIRST);
  // `hubs` is every note, most linked first
  const notes = useMemo(() => Array.from(hubs).filter((i) => graph.groupOf[i] === group), [graph, hubs, group]);
  useEffect(() => {
    const opener = document.activeElement;
    title.current?.focus({ preventScroll: true });
    return () => {
      // only when the focus went with the panel: whatever replaced it keeps its own
      if (opener instanceof HTMLElement && opener !== document.body) setTimeout(() => document.activeElement === document.body && opener.focus({ preventScroll: true }));
    };
  }, []);
  const { id, name, color } = graph.groups[group]!;
  const people = id === PEOPLE;
  return (
    <aside className="panel glass" aria-labelledby="group-title">
      <div className="panel-head">
        <p className="crumb">
          <span className="dot" style={{ background: color }} />
          {people ? 'In your notes' : 'Group'}
        </p>
        <button className="icon-button" onClick={onClose} aria-label="Close list">
          <Icon name="close" />
        </button>
      </div>
      <h2 id="group-title" ref={title} tabIndex={-1}>{name}</h2>
      <p className="meta">{notes.length.toLocaleString('en-US')} {people ? 'people, most mentioned first' : 'notes, most linked first'}</p>
      <ul className="links">
        {notes.slice(0, most).map((i) => (
          <li key={graph.notes[i]!.id}>
            <button onClick={() => onOpen(graph.notes[i]!.id)}>
              <span className="dot" style={{ background: color }} />
              <span className="name">{graph.notes[i]!.title}</span>
              {graph.notes[i]!.private && <PrivateSign />}
              <span className="count">{degree(graph, i)}</span>
            </button>
          </li>
        ))}
      </ul>
      {notes.length > most && (
        <p className="more">
          First {most} of {notes.length.toLocaleString('en-US')} shown
          <button className="retry" onClick={() => setMost((n) => n + FIRST)}>Show more</button>
        </p>
      )}
    </aside>
  );
}
