// What stays on the PC, as light cards: an imported conversation, a heavy file or a long note. They are only read here.
import { useState } from 'react';
import { Button, buttonVariants, EmptyState, GroupedList, GroupedRow, Pill, TextField } from '../../components';
import { DesktopIcon, LockIcon } from '../../components/icons';
import { cardLine, cardSize, cardsOf, searchCards } from '../../core/card-view';
import { useCards } from '../../core/card-store';
import type { Card } from '../../core/cards';
import { useAppData } from '../../core/data-context';
import { noteTitle } from '../../core/notes';
import { fold } from '../../core/recall';
import { href } from '../../core/router';
import { subject } from '../../core/topics';
import { PAGE, subjectHref } from './logic';
import { BackToNotes } from './parts';

export const cardHref = (id: string): string => href('notes', 'card', id);

export function CardRow({ card }: { card: Card }) {
  return <GroupedRow href={cardHref(card.id)} leading={<DesktopIcon size={20} />} title={<span className="notes-clamp">{card.title}</span>} subtitle={<span className="num">{cardLine(card)}</span>} />;
}

/** The way in from the list, where there is anything to see. */
export function OnYourPc() {
  const cards = useCards();
  return cards.length ? <a className={buttonVariants({ variant: 'secondary', className: 'notes-loose' })} href={href('notes', 'pc')}><DesktopIcon size={18} />On your PC <span className="num">{cards.length}</span></a> : null;
}

/** The cards that name a note, a topic or a tag. */
export function LinkedCards({ to }: { to: string }) {
  const cards = cardsOf(useCards(), to);
  const [limit, setLimit] = useState(5);
  if (!cards.length) return null;
  return (
    <>
      <GroupedList header={<>On your PC <span className="num">{cards.length}</span></>}>{cards.slice(0, limit).map((card) => <CardRow key={card.id} card={card} />)}</GroupedList>
      {cards.length > limit && <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
    </>
  );
}

export function CardList() {
  const cards = useCards();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const shown = query.trim() ? searchCards(cards, query, new Date()) : cards;
  return (
    <div className="notes-detail">
      <BackToNotes />
      <h2 className="notes-subject-title">On your PC</h2>
      {cards.length ? (
        <>
          <p className="notes-muted">Only the title, tags and a few words are here. The full text stays on your PC.</p>
          <TextField label="Search what is on your PC" type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} />
          <p role="status" className="visually-hidden">{query.trim() ? `${shown.length} of ${cards.length} shown` : ''}</p>
          {shown.length ? <GroupedList>{shown.slice(0, limit).map((card) => <CardRow key={card.id} card={card} />)}</GroupedList> : <EmptyState title="Nothing matches" description="Try fewer words." />}
          {shown.length > limit && <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
        </>
      ) : <EmptyState icon={DesktopIcon} title="Nothing from your PC yet" description="Long notes, files and imported conversations show here once your PC sends their titles." />}
    </div>
  );
}

export function CardPage({ id }: { id: string }) {
  const { data } = useAppData();
  const cards = useCards();
  const card = cards.find((one) => one.id === id);
  if (!card) {
    return (
      <>
        <BackToNotes />
        <EmptyState icon={DesktopIcon} title="Not here" description="It may have been removed on your PC, or has not reached this device yet." />
      </>
    );
  }
  const linked = card.links.flatMap((key) => {
    if (key.startsWith('note:')) {
      const note = data?.notes.find((n) => `note:${n.id}` === key);
      return note ? [{ key, label: noteTitle(note), href: href('notes', note.id) }] : [];
    }
    if (key.startsWith('card:')) {
      const other = cards.find((one) => `card:${one.id}` === key);
      return other ? [{ key, label: other.title, href: cardHref(other.id) }] : [];
    }
    const topic = data && subject(data, key);
    return topic ? [{ key, label: topic.title, href: subjectHref(key) }] : [];
  });
  // A tag of a note opens its page, however either is written.
  const known = new Map(data?.notes.flatMap((n) => n.tags).map((tag) => [fold(tag), tag]));
  const tags = [...new Set(card.tags)];
  return (
    <div className="notes-detail">
      <BackToNotes />
      <div className="notes-subject">
        <div>
          <h2 className="notes-subject-title">{card.title}</h2>
          <p className="notes-muted num">{cardLine(card)}{card.author === 'ai' && ' · Written by an AI'}</p>
        </div>
        {card.private && <Pill tone="accent"><LockIcon size={14} />Private</Pill>}
      </div>
      {card.snippet && <section className="card notes-entry notes-words" aria-label="First words"><p className="notes-text">{card.snippet}</p></section>}
      <p className="notes-muted"><DesktopIcon size={16} /> Full text on your PC{cardSize(card.bytes) && <span className="num">, {cardSize(card.bytes)}</span>}</p>
      {tags.length + linked.length > 0 && (
        <ul className="notes-meta" aria-label="Tags and links">
          {linked.map((one) => <li key={one.key}><a className={buttonVariants({ variant: 'secondary' })} href={one.href}>{one.label}</a></li>)}
          {tags.map((tag) => <li key={tag}>{known.has(fold(tag)) ? <a className={buttonVariants({ variant: 'secondary' })} href={subjectHref(`tag:${known.get(fold(tag))}`)}>#{tag}</a> : <Pill tone="accent">#{tag}</Pill>}</li>)}
        </ul>
      )}
      <LinkedCards to={`card:${card.id}`} />
    </div>
  );
}
