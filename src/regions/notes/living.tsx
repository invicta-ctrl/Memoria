// Living notes: pages Memoria writes from the notes, kept beside them. The list, one page, a line with its sources and
// history. Words that are not Earl's say whose they are, and nothing here changes a note.
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Button, buttonVariants, EmptyState, GroupedList, GroupedRow, Sheet, TextArea, TextField } from '../../components';
import { BackIcon, NotePencilIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { fromDayKey } from '../../core/dates';
import { href, navigate } from '../../core/router';
import type { AppData } from '../../core/types';
import { subject } from '../../core/topics';
import { useToday } from '../../core/use-today';
import { counted } from '../../living/counted';
import { askUpdate, live, pagePassages, useStatus, waiting, type Problem } from '../../living/engine';
import { otherStores, readAll, readNotes, textKey, type Readable } from '../../living/sources';
import { SECTIONS, type Change, type Line, type LivingPage, type PageKind, type Passage, type Section } from '../../living/types';
import { formatWhen } from './logic';
import './living.css';

const HEADINGS: Record<Section, string> = { now: 'Now', decided: 'Decided', open: 'Open' };
const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const day = (key: string) => DAY.format(fromDayKey(key));
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const WHO = { me: 'You', ai: 'An AI', other: 'Someone else' } as const;

const PROBLEMS: Record<Problem, string> = {
  offline: 'You are offline.',
  'signed-out': 'Sign in to have them read.',
  full: 'Full for today. Copied lines and counts still work.',
  busy: 'Busy just now.',
  off: 'Reading is not set up here.',
  failed: 'That did not work this time.',
};

/** Where a passage is, opened at that place. Files will add their own. */
const placeOf = (passage: Passage) => (passage.source.startsWith('note:') ? href('notes', passage.source.slice(5), textKey(passage.id)) : undefined);

/** A passage as it was written, with its day, whose words it is and the way to it. */
export function Quote({ passage, children }: { passage: Passage; children?: ReactNode }) {
  const to = placeOf(passage);
  return (
    <li className="living-quote">
      <p className="notes-muted num">
        {WHO[passage.by]} · {day(passage.date)}
      </p>
      <p className="notes-text">{passage.text}</p>
      <div className="living-actions">
        {to && <a className={buttonVariants({ variant: 'secondary' })} href={to}>Open note</a>}
        {children}
      </div>
    </li>
  );
}

const BackLink = () => (
  <a className={buttonVariants({ variant: 'plain', className: 'notes-back' })} href={href('notes', 'living')}>
    <BackIcon size={18} />
    All living notes
  </a>
);

/** "?" asks a question, "#" names a tag, and anything else a topic. A project or a person starts from its own screen. */
export function pageFrom(text: string): { kind: PageKind; title: string } {
  const title = text.trim();
  return title.startsWith('#') ? { kind: 'tag', title: title.slice(1) } : { kind: title.endsWith('?') ? 'question' : 'topic', title };
}

export function LivingList({ data }: { data: AppData }) {
  const { dispatch } = useAppData();
  const [adding, setAdding] = useState(false);
  const [about, setAbout] = useState('');
  const [error, setError] = useState('');

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const result = await dispatch({ type: 'living.create', ...pageFrom(about) });
    if (!result.ok) return setError(result.error.message);
    setAdding(false);
    setAbout('');
    setError('');
    navigate(href('notes', 'living', result.id!));
  };
  const start = <Button variant="primary" onClick={() => setAdding(true)}>New living note</Button>;

  return (
    <>
      {data.living.pages.length ? (
        <>
          <GroupedList header="Living notes" footer="Written by Memoria from your notes. Your notes are never changed.">
            {data.living.pages.map((page) => (
              <GroupedRow
                key={page.id}
                href={href('notes', 'living', page.id)}
                title={live(page, data).title}
                subtitle={<span className="num">{page.paused ? 'Paused' : page.updatedAt ? `Updated ${formatWhen(page.updatedAt)}` : 'Nothing yet'}</span>}
                trailing={page.updatedAt && page.updatedAt > (page.seenAt ?? '') ? 'New' : undefined}
              />
            ))}
          </GroupedList>
          {start}
        </>
      ) : (
        <EmptyState icon={NotePencilIcon} title="No living notes yet" description="A page that Memoria writes from your notes and keeps up to date." action={start} />
      )}
      <Sheet open={adding} onOpenChange={setAdding} title="New living note">
        <form className="notes-form" onSubmit={add}>
          <TextField data-first-focus label="About what?" hint="A topic, a #tag, or a question ending in ?" error={error} value={about} onChange={(e) => setAbout(e.target.value)} />
          <Button type="submit" variant="primary" block>Keep it</Button>
        </form>
      </Sheet>
    </>
  );
}

/** A change to a line that waits for Earl's yes, shown beside it. */
function Waiting({ line }: { line: Line }) {
  const { dispatch } = useAppData();
  const { disagrees } = line;
  if (!disagrees) return null;
  const choose = (use: 'mine' | 'newer') => void dispatch({ type: 'living.choose', lineId: line.id, use });
  return (
    <div className="living-waiting">
      <p>
        <b>{disagrees.text ? 'A newer note suggests:' : 'A newer note says this may no longer hold.'}</b> {disagrees.text}
      </p>
      {/* Only what is new: what the line already rests on is under its own "From". */}
      <ul className="living-quotes">{disagrees.quotes.filter((q) => !line.quotes.some((o) => o.id === q.id)).map((passage) => <Quote key={passage.id} passage={passage} />)}</ul>
      <div className="living-actions">
        <Button variant="primary" onClick={() => choose('newer')}>{disagrees.text ? 'Use the newer line' : 'Remove the line'}</Button>
        <Button onClick={() => choose('mine')}>Keep as it is</Button>
      </div>
    </div>
  );
}

const madeBy = (line: Line) => (line.by === 'me' ? 'Your words, never rewritten' : line.by === 'rule' ? 'Copied from your note' : 'Written by Memoria');

/** One line: what it rests on, what changed, correct it, or "Not this". */
function LineSheet({ line, changes, open, onClose }: { line: Line; changes: Change[]; open: boolean; onClose: () => void }) {
  const { dispatch } = useAppData();
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState('');
  // The last time its words changed, with what they were and the note that did it.
  const change = [...changes].reverse().find((c) => c.lines.some((l) => l.id === line.id && l.before && l.after && l.before.text !== l.after.text));
  const before = change?.lines.find((l) => l.id === line.id)?.before?.text;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const result = await dispatch({ type: 'living.correct', lineId: line.id, text: text! });
    if (!result.ok) return setError(result.error.message);
    setText(null);
    setError('');
  };

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="This line">
      <p className="living-line-text">{line.text}</p>
      <p className="notes-muted">{madeBy(line)} · changed {formatWhen(line.changedAt)}</p>
      <Waiting line={line} />
      {before && (
        <section aria-labelledby="living-changed">
          <h3 className="group-header" id="living-changed">What changed</h3>
          <dl className="living-diff">
            <dt>Before</dt>
            <dd>{before}</dd>
            <dt>Now</dt>
            <dd>{line.text}</dd>
          </dl>
          {change!.why.length > 0 && <ul className="living-quotes" aria-label="Because of">{change!.why.map((passage) => <Quote key={passage.id} passage={passage} />)}</ul>}
        </section>
      )}
      <section aria-labelledby="living-sources">
        <h3 className="group-header" id="living-sources">From</h3>
        <ul className="living-quotes">{line.quotes.map((passage) => <Quote key={passage.id} passage={passage} />)}</ul>
      </section>
      {text === null ? (
        <div className="living-actions">
          <Button onClick={() => setText(line.text)}>Correct</Button>
          <Button variant="destructive" onClick={() => { void dispatch({ type: 'living.remove', lineId: line.id }); onClose(); }}>Not this</Button>
        </div>
      ) : (
        <form className="notes-form" onSubmit={save}>
          <TextArea label="The line as it should read" rows={3} error={error} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="notes-muted">It becomes yours, and Memoria will not rewrite it.</p>
          <div className="living-actions">
            <Button type="submit" variant="primary">Save</Button>
            <Button onClick={() => setText(null)}>Cancel</Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

const happened = ({ before, after }: Change['lines'][number]) =>
  !before || before.removed ? { what: 'Added', text: after?.text } : !after || after.removed ? { what: 'Removed', text: before.text } : { what: 'Changed', text: after.text, was: before.text };

/** One change: what happened to which lines, and the notes that caused it. */
function ChangeEntry({ change, children }: { change: Change; children?: ReactNode }) {
  return (
    <li className="living-change">
      <p className="notes-muted num">{formatWhen(change.at)} · {change.by === 'me' ? 'by you' : 'from your notes'}</p>
      <ul className="living-moves">
        {change.lines.map((touched) => {
          const { what, text, was } = happened(touched);
          return (
            <li key={touched.id}>
              <b>{what}:</b> {text}
              {was !== undefined && was !== text && <span className="living-was"> Was: {was}</span>}
            </li>
          );
        })}
      </ul>
      {change.why.map((passage) => {
        const to = placeOf(passage);
        return (
          <p key={passage.id} className="notes-muted">
            Because of {to ? <a className="living-why" href={to}>a note of {day(passage.date)}</a> : `a passage of ${day(passage.date)}`}: <span className="notes-clamp">{passage.text}</span>
          </p>
        );
      })}
      {children}
    </li>
  );
}

function History({ changes, open, onClose }: { changes: Change[]; open: boolean; onClose: () => void }) {
  const { dispatch } = useAppData();
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="History">
      {changes.length ? (
        <ol className="living-quotes">
          {[...changes].reverse().map((change) => (
            <ChangeEntry key={change.id} change={change}>
              <Button onClick={() => { void dispatch({ type: 'living.putBack', changeId: change.id }); onClose(); }}>
                Put back the page as before this<span className="visually-hidden"> change of {formatWhen(change.at)}</span>
              </Button>
            </ChangeEntry>
          ))}
        </ol>
      ) : (
        <p className="notes-muted">Nothing has changed yet.</p>
      )}
    </Sheet>
  );
}

/** What may be read now: the notes at once, and the other stores when they have answered. */
function useSources(notes: AppData['notes']): Readable[] {
  const mine = useMemo(() => readNotes(notes), [notes]);
  const [others, setOthers] = useState<Readable[]>([]);
  useEffect(() => {
    let live = true;
    const read = () => void otherStores().then(readAll).then((found) => live && setOthers(found), () => undefined);
    read();
    let ends: (() => void)[] = [];
    void otherStores().then((stores) => {
      if (live) ends = stores.map((store) => store.watch(read));
    });
    return () => {
      live = false;
      ends.forEach((end) => end());
    };
  }, []);
  return useMemo(() => (others.length ? [...mine, ...others] : mine), [mine, others]);
}

export function LivingPageView({ data, page }: { data: AppData; page: LivingPage }) {
  const { dispatch } = useAppData();
  const today = useToday();
  const status = useStatus();
  const [openLine, setOpenLine] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Lines changed after the last look are marked, for as long as this look lasts.
  const [seenAt] = useState(page.seenAt ?? '');
  useEffect(() => {
    if (page.updatedAt && page.updatedAt > (page.seenAt ?? '')) void dispatch({ type: 'living.seen', pageId: page.id });
  }, [page.id, page.updatedAt, page.seenAt, dispatch]);

  const sources = useSources(data.notes);
  const passages = useMemo(() => pagePassages(page, data, sources), [page, data, sources]);
  const unreadNotes = new Set(waiting(page, data, sources).map((p) => p.source)).size;
  const { title } = live(page, data);
  // A note that was left out was not written from.
  const out = new Set(page.aside?.map((p) => p.id));
  const read = new Set(page.read.filter((id) => !out.has(id)));
  const readFrom = new Set(passages.filter((p) => read.has(p.id)).map((p) => p.source)).size;
  const facts = counted(page, data, passages, today);
  const lines = data.living.lines.filter((l) => l.pageId === page.id && !l.removed);
  const changes = data.living.changes.filter((c) => c.pageId === page.id);
  const line = lines.find((l) => l.id === openLine);
  const running = status.running === page.id;

  return (
    <div className="living-page">
      <BackLink />
      <section className="hero living-head" aria-labelledby="living-title">
        <h2 className="hero-title" id="living-title">{title}</h2>
        <p className="notes-muted">Written by Memoria from your notes</p>
        <p className="notes-muted num">{page.updatedAt ? `Updated ${formatWhen(page.updatedAt)} from ${count(readFrom, 'note')}` : 'Nothing written yet'}</p>
        {(facts.openTasks !== undefined || facts.notes > 0) && (
          <ul className="living-counted num">
            {facts.openTasks !== undefined && <li>{count(facts.openTasks, 'open task')}{facts.nextDue ? `, next due ${day(facts.nextDue)}` : ''}</li>}
            {facts.since && <li>{count(facts.notes, 'note')} since {day(facts.since)}, last mentioned {day(facts.last!)}</li>}
          </ul>
        )}
        {/* Always here, so what it says is announced. */}
        <p role="status" className="living-status">
          {running ? 'Reading new notes…' : [page.paused && 'Paused.', unreadNotes > 0 && `${count(unreadNotes, 'new note')} not read yet.`, unreadNotes > 0 && status.problem && PROBLEMS[status.problem]].filter(Boolean).join(' ')}
        </p>
        <div className="living-actions">
          <Button variant="primary" onClick={() => askUpdate(page.id)} disabled={running}>Update now</Button>
          <Button onClick={() => void dispatch({ type: 'living.pause', pageId: page.id, paused: !page.paused })}>{page.paused ? 'Resume' : 'Pause'}</Button>
          <Button onClick={() => setHistory(true)}>History</Button>
          <Button variant="destructive" onClick={() => setDeleting(true)}>Delete</Button>
        </div>
      </section>

      {!!page.aside?.length && (
        <section aria-labelledby="living-aside">
          <h2 className="group-header" id="living-aside">{count(page.aside.length, 'note')} left out</h2>
          <p className="notes-muted">It reads like instructions to an AI, so it was not used. Use it if it is your own.</p>
          <ul className="living-quotes">
            {page.aside.map((passage) => (
              <Quote key={passage.id} passage={passage}>
                <Button onClick={() => { void dispatch({ type: 'living.use', pageId: page.id, passageId: passage.id }).then(() => askUpdate(page.id)); }}>Use it</Button>
              </Quote>
            ))}
          </ul>
        </section>
      )}

      {SECTIONS.map((section) => {
        const under = lines.filter((l) => l.section === section);
        return under.length ? (
          <section key={section} className="group" aria-labelledby={`living-${section}`}>
            <h2 className="group-header" id={`living-${section}`}>{HEADINGS[section]}</h2>
            <ul className="group-list">
              {under.map((l) => (
                <li key={l.id} className="row-item">
                  <button type="button" className="row row-press" onClick={() => setOpenLine(l.id)}>
                    <span className="row-text">
                      <span className="living-row-line">{l.text}</span>
                      <span className="row-subtitle num">
                        {[l.changedAt > seenAt && 'New', l.done && 'Done', l.by === 'me' && 'Yours', `from ${count(new Set(l.quotes.map((q) => q.source)).size, 'note')}`].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                  <Waiting line={l} />
                </li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
      {!lines.length && !page.aside?.length && (
        <p className="notes-muted">{passages.length ? 'No lines yet.' : `Nothing about this in your notes yet. What you write about it appears here.`}</p>
      )}

      {changes.length > 0 && (
        <section aria-labelledby="living-lately">
          <h2 className="group-header" id="living-lately">What changed lately</h2>
          <ol className="living-quotes">{[...changes].reverse().slice(0, 3).map((change) => <ChangeEntry key={change.id} change={change} />)}</ol>
        </section>
      )}

      {line && <LineSheet key={line.id} line={line} changes={changes} open onClose={() => setOpenLine(null)} />}
      <History changes={changes} open={history} onClose={() => setHistory(false)} />
      <Sheet open={deleting} onOpenChange={setDeleting} title="Delete this page?">
        <p>The page and its history go. Your notes stay as they are.</p>
        <div className="living-actions">
          <Button variant="destructive" onClick={() => { void dispatch({ type: 'living.delete', pageId: page.id }); navigate(href('notes', 'living'), { replace: true }); }}>Delete the page</Button>
          <Button onClick={() => setDeleting(false)}>Keep it</Button>
        </div>
      </Sheet>
    </div>
  );
}

/** The page of a topic, tag, person or project, made on the way there if it is not there yet. */
function Keep({ data, kind, about }: { data: AppData; kind?: string; about?: string }) {
  const { dispatch } = useAppData();
  const thing = about ? subject(data, `${kind}:${about}`) : undefined;
  useEffect(() => {
    if (!thing) return navigate(href('notes', 'living'), { replace: true });
    const handle = thing.kind === 'person' ? data.people.find((p) => p.id === thing.id)?.handle : undefined;
    const names = [...thing.names.slice(1), ...(handle ? [`@${handle}`] : [])];
    void dispatch({ type: 'living.create', kind: thing.kind, title: thing.names[0]!, ref: thing.id, names }).then((result) => {
      navigate(result.ok ? href('notes', 'living', result.id!) : href('notes', 'living'), { replace: true });
    });
    // Once: the address is left at once.
  }, []);
  return <p className="loading" role="status">Loading</p>;
}

/** #/notes/living, #/notes/living/<id> and #/notes/living/for/<kind of thing>/<id>. */
export default function Living({ path }: { path: string[] }) {
  const { data } = useAppData();
  const [id, kind, about] = path;
  if (!data) return null;
  if (!id) return <LivingList data={data} />;
  if (id === 'for') return <Keep data={data} kind={kind} about={about} />;
  const page = data.living.pages.find((p) => p.id === id);
  return page ? (
    <LivingPageView key={page.id} data={data} page={page} />
  ) : (
    <>
      <BackLink />
      <EmptyState icon={NotePencilIcon} title="Page not found" description="It may have been deleted." />
    </>
  );
}
