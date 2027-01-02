import { useEffect, useRef, useState } from 'react';
import { neighbors, type Graph } from '../data/graph';
import { monthName, monthOf } from '../data/months';
import type { NoteSource } from '../data/types';
import { href } from '../../../../core/router';
import { NotNow } from '../source';
import { Icon, PrivateSign } from './icons';

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const AUTHOR = { me: 'by me', ai: 'by AI', other: 'tool activity' };

type Text = { id: string; body: string } | { id: string; failed: string } | null;

/** Linked notes listed at first, and how many more each press gives. */
const LINKS = 100;

/** The text is asked for only when a note is opened. */
function NoteText({ source, id, pc }: { source: NoteSource; id: string; pc: boolean | null }) {
  const [text, setText] = useState<Text>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    source.text(id).then(
      (body) => current && setText({ id, body }),
      (error) => current && setText({ id, failed: error instanceof NotNow ? error.message : 'This note could not be read.' }),
    );
    return () => {
      current = false;
    };
    // and again when the PC comes back
  }, [source, id, attempt, pc]);
  // an answer for the note before this one is never shown under this title
  if (!text || text.id !== id) return <p className="body wait" role="status">Loading the text…</p>;
  if ('failed' in text) {
    return (
      <div role="status">
        {text.failed.split('\n\n').map((para, i) => <p key={i} className="body">{para}</p>)}
        {pc && <button className="retry" onClick={() => setAttempt((a) => a + 1)}>Try again</button>}
      </div>
    );
  }
  return text.body.split('\n\n').map((para, i) => <p key={i} className="body">{para}</p>);
}

interface Props { graph: Graph; source: NoteSource; pc: boolean | null; note: number; onOpen: (id: string) => void; /** absent when the map already shows only this */ onOnly?: () => void; onClose: () => void }

export function NotePanel({ graph, source, pc, note, onOpen, onOnly, onClose }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const n = graph.notes[note]!;
  // closing gives focus back to whatever opened the panel, so keyboard users keep their place
  useEffect(() => {
    const opener = document.activeElement;
    return () => {
      // only when the focus went with the panel: whatever replaced it keeps its own
      if (opener instanceof HTMLElement && opener !== document.body) setTimeout(() => document.activeElement === document.body && opener.focus({ preventScroll: true }));
    };
  }, []);
  useEffect(() => title.current?.focus({ preventScroll: true }), [n.id]);
  const group = graph.groups[graph.groupOf[note]!]!;
  const [list, setList] = useState({ id: '', most: LINKS });
  const all = Array.from(neighbors(graph, note));
  const people = all.filter((i) => graph.notes[i]!.person);
  const notes = people.length ? all.filter((i) => !graph.notes[i]!.person) : all;
  const linked = notes.slice(0, list.id === n.id ? list.most : LINKS);
  const total = notes.length;
  const only = n.person ? 'Show only them and their notes' : 'Show only this and its links';
  const last = monthOf(n.date);
  const row = (other: number) => (
    <li key={other}>
      <button onClick={() => onOpen(graph.notes[other]!.id)}>
        <span className="dot" style={{ background: graph.groups[graph.groupOf[other]!]!.color }} />
        {graph.notes[other]!.title}
        {graph.notes[other]!.private && <PrivateSign />}
      </button>
    </li>
  );
  return (
    <aside className="panel glass" aria-labelledby="note-title">
      <div className="panel-head">
        <p className="crumb">
          <span className="dot" style={{ background: group.color }} />
          {group.name}
        </p>
        <span className="head-buttons">
          {onOnly && (
            <button className="icon-button" onClick={onOnly} aria-label={only} title={only}>
              <Icon name="only" />
            </button>
          )}
          <button className="icon-button" onClick={onClose} aria-label="Close note">
            <Icon name="close" />
          </button>
        </span>
      </div>
      <h2 id="note-title" ref={title} tabIndex={-1}>{n.title}</h2>
      {n.person ? (
        <p className="meta">Mentioned in {total.toLocaleString('en-US')} {total === 1 ? 'note' : 'notes'}{last < 0 ? '' : `, last in ${monthName(last)}`}</p>
      ) : (
        <>
          {/* what kind of record it is, beside its title rather than in it */}
          {n.talk && (
            <ul className="pills" aria-label="About this record">
              <li>Conversation</li>
              {n.date > 0 && <li>{date.format(n.date)}</li>}
              {n.app && <li>{n.app}</li>}
            </ul>
          )}
          <p className="meta">{!n.talk && n.date > 0 ? `${date.format(n.date)} · ` : ''}{AUTHOR[n.author]}{n.private && <> · <PrivateSign worded /> private</>}</p>
          <NoteText source={source} id={n.id} pc={pc} />
          {n.id.startsWith('note:') && <p><a className="retry" href={href('notes', n.id.slice(5))}>Open in Notes</a></p>}
        </>
      )}
      {people.length > 0 && (
        <>
          <h3>People <span className="count">{people.length}</span></h3>
          <ul className="links">{people.map(row)}</ul>
        </>
      )}
      <h3>{n.person ? 'Notes that mention them' : 'Linked notes'} <span className="count">{total}</span></h3>
      <ul className="links">{linked.map(row)}</ul>
      {total > linked.length && (
        <p className="more">
          First {linked.length} of {total.toLocaleString('en-US')} shown
          <button className="retry" onClick={() => setList({ id: n.id, most: linked.length + LINKS })}>Show more</button>
        </p>
      )}
    </aside>
  );
}
