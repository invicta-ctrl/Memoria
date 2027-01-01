// The page of a light card: an imported conversation, a heavy file or a long note. Its title, topics, tags and links are
// always here, and its whole text while the PC is on. It is only read here.
import { useState } from 'react';
import { Button, buttonVariants, EmptyState, GroupedList, Pill } from '../../components';
import { LockIcon, NotePencilIcon } from '../../components/icons';
import { cardLine, cardSize, cardsOf } from '../../core/card-view';
import { useCards } from '../../core/card-store';
import { useAppData } from '../../core/data-context';
import { noteTitle } from '../../core/notes';
import { cardIn, topicHref } from '../../core/one-mind';
import { usePcMap } from '../../core/pc-store';
import { fold } from '../../core/recall';
import { href } from '../../core/router';
import { subject } from '../../core/topics';
import { PAGE, subjectHref } from './logic';
import { CardRow, cardHref, useFullText } from './all';
import { BackToNotes } from './parts';

/** The cards that name a note or a card. */
export function LinkedCards({ to }: { to: string }) {
  const cards = cardsOf(useCards(), to);
  const [limit, setLimit] = useState(5);
  if (!cards.length) return null;
  return (
    <>
      <GroupedList header={<>Linked notes <span className="num">{cards.length}</span></>}>{cards.slice(0, limit).map((card) => <CardRow key={card.id} card={card} />)}</GroupedList>
      {cards.length > limit && <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
    </>
  );
}

export function CardPage({ id }: { id: string }) {
  const { data } = useAppData();
  const cards = useCards();
  const map = usePcMap();
  const { text, say } = useFullText(id);
  const card = cards.find((one) => one.id === id);
  if (!card) {
    return (
      <>
        <BackToNotes />
        <EmptyState icon={NotePencilIcon} title="Not here" description="It may have been removed, or has not reached this device yet." />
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
  const topics = map?.topics ?? [];
  /** Where a tag opens: as a tag of a saved note, else as a topic or a tag of the map. */
  const tagHref = (tag: string): string | null => {
    if (known.has(fold(tag))) return subjectHref(`tag:${known.get(fold(tag))}`);
    const named = topics.filter((t) => fold(t.name) === fold(tag) && cardIn(card, t));
    const topic = named.find((t) => t.kind === 'project') ?? named[0];
    return topic ? topicHref(topic.id) : null;
  };
  const area = topics.find((t) => t.kind === 'area' && cardIn(card, t));
  const tags = [...new Set(card.tags)].map((tag) => ({ tag, to: tagHref(tag) }));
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
      {text ? <section className="card notes-entry notes-words" aria-label="Text"><p className="notes-text">{text.text || 'This note has no words.'}</p></section> : card.snippet && <section className="card notes-entry notes-words" aria-label="First words"><p className="notes-text">{card.snippet}</p></section>}
      {say && <p className="notes-muted" role="status">{say}{cardSize(card.bytes) && <span className="num"> It is {cardSize(card.bytes)}.</span>}</p>}
      {text?.cut && <p className="notes-muted">The rest is too long to show here. Astral Brain has all of it.</p>}
      {tags.length + linked.length + (area ? 1 : 0) > 0 && (
        <ul className="notes-meta" aria-label="Topics, tags and links">
          {linked.map((one) => <li key={one.key}><a className={buttonVariants({ variant: 'secondary' })} href={one.href}>{one.label}</a></li>)}
          {area && <li><a className={buttonVariants({ variant: 'secondary' })} href={topicHref(area.id)}>{area.name}</a></li>}
          {tags.map(({ tag, to }) => <li key={tag}>{to ? <a className={buttonVariants({ variant: 'secondary' })} href={to}>#{tag}</a> : <Pill tone="accent">#{tag}</Pill>}</li>)}
        </ul>
      )}
      <LinkedCards to={`card:${card.id}`} />
    </div>
  );
}
