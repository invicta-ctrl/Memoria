import { useEffect, useRef, useState } from 'react';
import type { Graph } from '../data/graph';
import type { NoteSource } from '../data/types';
import { Icon, PrivateSign } from './icons';

/** Results shown at first, and how many more each press gives. */
const FIRST = 8;
const MORE = 20;
/** The most one search gives. */
const MOST_HITS = 100;

export function SearchDialog({ graph, source, pc, first, onPick, onClose }: { graph: Graph; source: NoteSource; /** whether the PC can look through the texts */ pc: boolean | null; first: string; onPick: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState(first);
  const [active, setActive] = useState(0);
  const [most, setMost] = useState(FIRST);
  const [remote, setRemote] = useState<{ query: string; hits: number[]; words?: Map<number, string>; failed?: boolean; cut?: boolean }>({ query: '', hits: [] });
  // asked shortly after typing stops, and a late answer is never shown
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      source.search!(query, MOST_HITS).then(
        // only notes that are on the map can be flown to
        ({ ids, cut, words }) => current && setRemote({
          query, cut,
          hits: ids.flatMap((id) => graph.index.get(id) ?? []),
          words: new Map(ids.flatMap((id, i) => (graph.index.has(id) && words?.[i] ? [[graph.index.get(id)!, words[i]!] as const] : []))),
        }),
        () => current && setRemote({ query, hits: [], failed: true }),
      );
    }, 150);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [source, query, graph, pc]);
  const found = remote.query === query ? remote.hits : [];
  const hits = found.slice(0, most);
  const more = found.length > hits.length;
  const full = found.length >= MOST_HITS; // there may be more than one search gives
  const waiting = remote.query !== query;
  // a native modal dialog traps focus, closes on Esc and gives focus back
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const choose = (note: number) => {
    dialog.current?.close();
    onPick(graph.notes[note]!.id);
    // the dialog's close event arrives later; say so now, or a quick Esc is ignored
    onClose();
  };
  return (
    <dialog ref={dialog} className="search glass" aria-label="Search notes" onCancel={onClose} onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}>
      <div className="search-box">
        <Icon name="search" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-label="Search titles and text"
          aria-expanded={hits.length > 0}
          aria-controls="search-hits"
          aria-activedescendant={hits.length ? `hit-${active}` : undefined}
          placeholder="Search titles and text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setMost(FIRST);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              if (hits.length) setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length);
            } else if (e.key === 'Enter' && hits[active] !== undefined) {
              e.preventDefault();
              choose(hits[active]!);
            }
          }}
        />
      </div>
      <ul id="search-hits" role="listbox" aria-label="Results">
        {hits.map((note, i) => (
          <li key={note} id={`hit-${i}`} role="option" aria-selected={i === active} onPointerMove={() => setActive(i)} onClick={() => choose(note)}>
            <span className="dot" style={{ background: graph.groups[graph.groupOf[note]!]!.color }} />
            <span className="name">
              {graph.notes[note]!.title}
              {remote.words?.get(note) && <small>{remote.words.get(note)}</small>}
            </span>
            {graph.notes[note]!.private && <PrivateSign />}
            <span className="count">{graph.groups[graph.groupOf[note]!]!.name}</span>
          </li>
        ))}
      </ul>
      {more && <button className="retry more" onClick={() => setMost((n) => n + MORE)}>Show more</button>}
      <p className="hint" role="status">{!query ? 'Type words from a title or from the text.' : waiting ? 'Searching…' : remote.failed ? 'That search did not work. Try again.' : !hits.length ? 'Nothing matches.' : more ? `First ${hits.length} shown.` : full ? `First ${hits.length} shown. Add a word to narrow it.` : `${hits.length} shown`}
        {/* said once, where there is more to look through */}
        {pc !== true && ' The texts on your PC are searched too when it is back.'}</p>
    </dialog>
  );
}
