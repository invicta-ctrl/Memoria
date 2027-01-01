// One list of notes, wherever each is kept: those saved here, the light cards, and what the PC reads out while it is on.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState, GroupedList, GroupedRow } from '../../components';
import { CommentIcon, LockIcon, NotePencilIcon } from '../../components/icons';
import { useCards } from '../../core/card-store';
import { cardLine } from '../../core/card-view';
import type { Card } from '../../core/cards';
import { useAppData } from '../../core/data-context';
import { heldHere, many } from '../../core/one-mind';
import type { PcNote, PcText, PcTopic } from '../../core/pc-map';
import { pcNotes, pcText, reason, usePcOn } from '../../core/pc-store';
import { href } from '../../core/router';
import type { Note } from '../../core/types';
import { PAGE } from './logic';
import { NoteRow } from './parts';

export const cardHref = (id: string): string => href('notes', 'card', id);
const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
/** Said where only the light part of something is here. */
export const LATER = 'The full text opens when your PC is back.';

export function CardRow({ card }: { card: Card }) {
  const Icon = card.kind === 'chat' ? CommentIcon : NotePencilIcon;
  return <GroupedRow href={cardHref(card.id)} leading={<Icon size={20} />} title={<span className="notes-clamp">{card.title}</span>} subtitle={<span className="num">{cardLine(card)}</span>} />;
}

/** Where a note that the PC read out opens: as what is here of it, if anything is. */
export function usePlace(): (note: Pick<PcNote, 'id' | 'memoria'>) => { here: string | null; to: string } {
  const { data } = useAppData();
  const cards = useCards();
  return (note) => {
    const here = data && heldHere(note, data, cards);
    return { here: here ?? null, to: !here ? href('mind', 'note', note.id) : here.startsWith('card:') ? cardHref(here.slice(5)) : href('notes', here.slice(5)) };
  };
}

export const pcLine = (note: PcNote) => [note.project || note.space, note.at && !Number.isNaN(Date.parse(note.at)) && DAY.format(new Date(note.at)), note.by === 'ai' && 'AI'].filter(Boolean).join(' · ');
/** The names of what was read out while the app is open, so that one that cannot be opened now still says what it is. */
export const heads = new Map<string, PcNote>();
export function PcNoteRow({ note }: { note: PcNote }) {
  heads.set(note.id, note);
  return (
    <GroupedRow
      href={usePlace()(note).to}
      leading={<NotePencilIcon size={20} />}
      title={<span className="notes-clamp">{note.title}</span>}
      subtitle={<><span className="num">{pcLine(note)}</span>{note.snippet && <span className="notes-clamp">{note.snippet}</span>}</>}
      trailing={note.private ? <LockIcon size={16} aria-label="Private" /> : undefined}
    />
  );
}

/** What the PC has of a topic ("" for everything), page by page, while it is on. */
function usePages(topic: string | null) {
  const { on, look } = usePcOn(topic !== null);
  const [notes, setNotes] = useState<PcNote[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [next, setNext] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const turn = useRef(0);
  const more = async () => {
    if (topic === null) return;
    const mine = (turn.current += 1);
    setBusy(true);
    setProblem('');
    try {
      const page = await pcNotes(topic, next);
      if (mine !== turn.current) return;
      setNotes((was) => [...was, ...page.notes.filter((n) => !was.some((w) => w.id === n.id))]);
      setTotal(page.total);
      setNext(next + Math.max(1, page.notes.length));
    } catch (error) {
      if (mine !== turn.current) return;
      setProblem(reason(error));
      look();
    }
    setBusy(false);
  };
  useEffect(() => {
    if (on && total === null) void more();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- asked once for each topic and each time the PC comes on
  }, [on, topic]);
  useEffect(() => () => void (turn.current += 1), []);
  return { on, notes, total, busy, problem, more, rest: total !== null && next < total };
}

/**
 * The notes of one thing, the newest first. `topic` is its name on the map of topics, where it has one: the PC then
 * adds what is not here. Each note is there once.
 */
export function AllNotes({ saved, cards, topic, count }: { saved: Note[]; cards: Card[]; topic?: PcTopic['id'] | ''; count?: number }) {
  const pages = usePages(topic ?? null);
  const place = usePlace();
  const [limit, setLimit] = useState(PAGE);
  const here = useMemo(() => [
    ...saved.map((note) => ({ key: `note:${note.id}`, at: note.createdAt, row: <NoteRow key={note.id} note={note} /> })),
    ...cards.map((card) => ({ key: `card:${card.id}`, at: `${card.date}T12:00:00.000Z`, row: <CardRow key={card.id} card={card} /> })),
  ], [saved, cards]);
  const listed = new Set(here.map((one) => one.key));
  const read = pages.notes.flatMap((note) => {
    const held = place(note).here;
    return held && listed.has(held) ? [] : [{ key: note.id, at: note.at, row: <PcNoteRow key={note.id} note={note} /> }];
  });
  const all = [...here, ...read].sort((a, b) => b.at.localeCompare(a.at));
  // What is older than the last page waits for the next one, so that nothing lands above what was read already.
  const oldest = pages.rest && pages.notes.length ? pages.notes[pages.notes.length - 1]!.at : '';
  const ready = oldest ? all.filter((one) => one.at >= oldest) : all;
  const shown = ready.slice(0, limit);
  const waiting = topic !== undefined && pages.on !== true && !pages.notes.length ? Math.max(0, (count ?? 0) - here.length) : 0;
  const total = pages.total === null ? all.length : Math.max(pages.total, all.length);
  const more = shown.length < ready.length || pages.rest;
  return (
    <>
      {shown.length > 0 && <GroupedList header={<span className="num">{many(total, 'note')}</span>}>{shown.map((one) => one.row)}</GroupedList>}
      {pages.busy && <p className="notes-muted" role="status">Loading more notes.</p>}
      {pages.problem && <p className="notes-muted" role="alert">{pages.problem}</p>}
      {more && !pages.busy && (pages.problem || shown.length >= ready.length
        ? <Button block onClick={() => { setLimit(limit + PAGE); void pages.more(); }}>{pages.problem ? 'Try again' : 'Show more'}</Button>
        : <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>)}
      {waiting > 0 && <p className="notes-muted num">{shown.length ? `${waiting.toLocaleString('en-US')} more open when your PC is back.` : waiting === 1 ? '1 note opens when your PC is back.' : `${waiting.toLocaleString('en-US')} notes open when your PC is back.`}</p>}
      {!all.length && !waiting && !pages.busy && !pages.problem && <EmptyState icon={NotePencilIcon} title="No notes here yet" />}
    </>
  );
}

/** The whole text of a card or a note, read from the PC and kept nowhere. `say` is the one line where it is not here. */
export function useFullText(id: string): { text: PcText | null; say: string } {
  const { on, look } = usePcOn();
  const [text, setText] = useState<PcText | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!on || text) return;
    let open = true;
    setProblem('');
    void pcText(id).then((found) => { if (open) setText(found); }, (error) => {
      if (!open) return;
      setProblem(reason(error));
      look();
    });
    return () => { open = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, when the PC is on
  }, [id, on]);
  return { text, say: text ? '' : on !== true ? LATER : problem || 'Opening the full text.' };
}
