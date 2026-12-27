// Sources: the folders and imported files Memoria may read, and one file as it was read. Nothing here changes a file.
import { Fragment, useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Button, buttonVariants, EmptyState, ScreenHeader, SegmentedControl, Sheet, Switch } from '../../components';
import { BackIcon, NotePencilIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { fromDayKey } from '../../core/dates';
import { href } from '../../core/router';
import type { Author } from '../../core/types';
import { library, start } from '../../living/files';
import type { FileSource } from '../../living/files/db';
import { filePassages, quotedFrom, type SourceView } from '../../living/files/library';
import type { FolderHandle } from '../../living/files/look';
import { textKey } from '../../living/sources';
import { formatWhen } from './logic';
import { Highlighted } from './parts';
import './notes.css';
import './sources.css';

const WHOSE: Record<Author, string> = { me: 'Your words', ai: 'An AI’s words', other: 'Someone else’s words' };
const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const count = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;

type Picker = (how: { mode: 'read'; id: string }) => Promise<FolderHandle>;
/** Chrome and Edge on a PC have it. */
const picker = () => (window as { showDirectoryPicker?: Picker }).showDirectoryPicker;

/** What was picked or dropped, waiting to be told whose it is. */
type Waiting = { folder: FolderHandle } | { files: File[] };

function AddSheet({ waiting, onClose, onSaid }: { waiting: Waiting | null; onClose: () => void; onSaid: (message: string) => void }) {
  const [by, setBy] = useState<Author | ''>('');
  const [readable, setReadable] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Asked anew each time, and kept on screen while the sheet slides away.
  const [shown, setShown] = useState(waiting);
  if (waiting && waiting !== shown) {
    setShown(waiting);
    setBy('');
    setReadable(false);
    setError('');
  }

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !waiting) return;
    if (!by) return setError('Choose whose words these are.');
    setBusy(true);
    try {
      if ('folder' in waiting) {
        const id = await library.addFolder(waiting.folder, by, readable);
        onSaid(id ? 'Folder added.' : 'That folder is already here, or its name says it is private.');
      } else {
        const { id, skipped, limited } = await library.addImport(waiting.files, by, readable);
        const left = skipped.length ? `Not read: ${skipped.slice(0, 5).join(', ')}${skipped.length > 5 ? ` and ${skipped.length - 5} more` : ''}.` : '';
        onSaid([id ? 'Files added.' : 'Nothing was added.', left, limited && 'The limit of 2,000 files or 20 MB was reached.'].filter(Boolean).join(' '));
      }
      onClose();
    } catch {
      setError('That did not work. The device may be full.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={waiting !== null} onOpenChange={(open) => { if (!open) onClose(); }} title={shown && 'folder' in shown ? 'Add this folder' : 'Add these files'}>
      <form className="notes-form" onSubmit={add}>
        <p className="sources-name">{shown && ('folder' in shown ? shown.folder.name : shown.files.length === 1 ? shown.files[0]!.name : count(shown.files.length))}</p>
        <p aria-hidden="true">Whose words are these?</p>
        <SegmentedControl label="Whose words are these?" options={[{ value: 'me', label: 'Mine' }, { value: 'ai', label: 'An AI’s' }, { value: 'other', label: 'Someone else’s' }]} value={by} onChange={(next) => { setBy(next); setError(''); }} />
        <p role="alert" className="field-error">{error}</p>
        <Switch label="May be read by AI" description="Living notes may quote it." checked={readable} onCheckedChange={setReadable} />
        <Button type="submit" variant="primary" block disabled={busy}>{busy ? 'Adding…' : 'Add'}</Button>
      </form>
    </Sheet>
  );
}

function SourceCard({ source, looked, onSaid, onOff, onRemove }: { source: SourceView; looked: boolean; onSaid: (message: string) => void; onOff: () => void; onRemove: () => void }) {
  const lost = looked && !source.connected;
  const again = async () => {
    onSaid('');
    if (!(await library.connect(source.id))) onSaid(`${source.name} still cannot be read. If it was moved, remove it and connect it again.`);
  };
  return (
    <li className="sources-card" data-source={source.id}>
      <h2 className="sources-name">{source.name}</h2>
      <p className="notes-muted num">
        {source.kind === 'folder' ? 'Folder' : 'Imported'} · {count(source.files)} · {source.lookedAt ? `${source.kind === 'folder' ? 'looked' : 'added'} ${formatWhen(source.lookedAt)}` : 'not looked at yet'}
      </p>
      <p className="notes-muted">{WHOSE[source.by]}</p>
      {lost && <p className="sources-warning">Folder not connected</p>}
      {source.limited && <p className="sources-warning">Only the first 2,000 files or 20 MB are read.</p>}
      {Boolean(source.skipped) && <p className="notes-muted num">{count(source.skipped!)} left out: too large, private or not text.</p>}
      <Switch label="May be read by AI" checked={source.readable} onCheckedChange={(on) => void library.setReadable(source.id, on).then(() => { if (!on) onOff(); })} />
      <div className="sources-actions">
        {lost && <Button variant="primary" onClick={() => void again()}>Connect again<span className="visually-hidden">: {source.name}</span></Button>}
        <Button onClick={onRemove}>Remove<span className="visually-hidden">: {source.name}</span></Button>
      </div>
    </li>
  );
}

function SourceList() {
  const [sources, setSources] = useState<SourceView[] | null>(null);
  const [looked, setLooked] = useState(false);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [removing, setRemoving] = useState<SourceView | null>(null);
  const [asked, setAsked] = useState<SourceView | null>(null);
  const [message, setMessage] = useState('');
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const folders = picker();
  const { data, dispatch } = useAppData();
  /** What was quoted from it comes off the living notes at once, as for a note made private. */
  const takeOut = (id: string) => {
    const gone = data ? quotedFrom(data.living, id) : [];
    if (gone.length) void dispatch({ type: 'living.refresh', pageId: data!.living.pages[0]!.id, gone });
  };

  useEffect(() => {
    let live = true;
    const show = () => live && setSources(library.sources());
    const end = library.subscribe(show);
    start();
    void library.refresh().then(show, () => live && setMessage('Sources cannot be opened on this device.'));
    void library.look().then(() => {
      if (!live) return;
      setLooked(true);
      show();
    }, () => undefined);
    return () => {
      live = false;
      end();
    };
  }, []);

  const connect = async () => {
    setMessage('');
    try {
      setWaiting({ folder: await folders!.call(window, { mode: 'read', id: 'memoria-sources' }) });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setMessage('That folder could not be opened.');
    }
  };
  const take = useCallback((files: FileList | null) => {
    if (files?.length) setWaiting({ files: [...files] });
  }, []);
  const drag = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setOver(true);
  };
  const remove = (source: SourceView) => {
    setAsked(source);
    setRemoving(source);
  };

  return (
    <div
      className="screen notes-screen sources"
      data-area="notes"
      data-over={over ? '' : undefined}
      onDragOver={drag}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false); }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        setMessage('');
        take(event.dataTransfer.files);
      }}
    >
      <a className={buttonVariants({ variant: 'plain', className: 'notes-back' })} href={href('notes')}>
        <BackIcon size={18} />
        All notes
      </a>
      <ScreenHeader title="Sources" subtitle="Folders and files Memoria may read. It never changes them." />
      <div className="sources-actions">
        {folders && <Button variant="primary" onClick={() => void connect()}>Connect a folder</Button>}
        <Button variant={folders ? 'secondary' : 'primary'} onClick={() => input.current!.click()}>Import files</Button>
        <input ref={input} type="file" multiple hidden accept=".md,.markdown,.txt,text/markdown,text/plain" data-testid="import" onChange={(e) => { setMessage(''); take(e.target.files); e.target.value = ''; }} />
      </div>
      {!folders && <p className="notes-muted">Folders can be connected on a PC.</p>}
      <p className="notes-muted sources-drop">Or drop text or Markdown files here.</p>
      <p role="status" className="sources-said">{message}</p>
      {sources && (sources.length ? (
        <ul className="sources-list">
          {sources.map((source) => <SourceCard key={source.id} source={source} looked={looked} onSaid={setMessage} onOff={() => takeOut(source.id)} onRemove={() => remove(source)} />)}
        </ul>
      ) : <EmptyState icon={NotePencilIcon} title="No sources yet" description="Living notes are written from your notes. Add files to include them." />)}

      <AddSheet waiting={waiting} onClose={() => setWaiting(null)} onSaid={setMessage} />
      <Sheet open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }} title="Remove this source?">
        <p className="sources-name">{asked?.name}</p>
        <p>Memoria deletes its copy of the text. Your files are not touched.</p>
        <div className="sources-actions">
          <Button variant="destructive" onClick={() => void library.remove(asked!.id).then(() => { takeOut(asked!.id); setRemoving(null); setMessage('Removed.'); })}>Remove it</Button>
          <Button onClick={() => setRemoving(null)}>Keep it</Button>
        </div>
      </Sheet>
    </div>
  );
}

/** #/notes/file/<source>/<path>, and after it the passage to show. Read only. */
function FilePage({ at, passage }: { at: string; passage?: string }) {
  const slash = at.indexOf('/');
  const [found, setFound] = useState<{ source: FileSource; path: string; passages: ReturnType<typeof filePassages> } | null | undefined>(undefined);
  const quoted = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let live = true;
    const read = () =>
      void library.file(at.slice(0, slash), at.slice(slash + 1)).then(
        (got) => live && setFound(got && { source: got.source, path: got.file.path, passages: filePassages(got.source, got.file) }),
        () => live && setFound(null),
      );
    read();
    const end = library.store.watch(read);
    return () => {
      live = false;
      end();
    };
  }, [at, slash]);

  const match = found?.passages.find((p) => textKey(p.id) === passage);
  useEffect(() => {
    quoted.current?.scrollIntoView({ block: 'center' });
    quoted.current?.focus({ preventScroll: true });
  }, [match?.id]);

  return (
    <div className="screen notes-screen sources" data-area="notes">
      <a className={buttonVariants({ variant: 'plain', className: 'notes-back' })} href={href('notes', 'sources')}>
        <BackIcon size={18} />
        Sources
      </a>
      {found === undefined ? <p className="loading" role="status">Loading</p> : found === null ? (
        <>
          <ScreenHeader title="File" />
          <EmptyState icon={NotePencilIcon} title="This file is not on this device" description="It may have been moved or removed, or it was read on another device." />
        </>
      ) : (
        <>
          <ScreenHeader title={found.path.slice(found.path.lastIndexOf('/') + 1)} subtitle={[
            // One imported file gives its own name to the import, which would only be said twice.
            found.source.name !== found.path && found.source.name,
            found.passages[0] ? DAY.format(fromDayKey(found.passages[0].date)) : 'Empty',
            WHOSE[found.source.by],
          ].filter(Boolean).join(' · ')} />
          {passage && !match && <p className="sources-warning" role="status">That passage is no longer in the file.</p>}
          <article className="sources-text">
            {found.passages.map((p) => (
              <p key={p.id} ref={p === match ? quoted : undefined} className={p === match ? 'notes-text sources-quoted' : 'notes-text'} tabIndex={p === match ? -1 : undefined}>
                {p === match && <span className="visually-hidden">Quoted passage: </span>}
                {p.text.split('\n').map((line, i) => {
                  // A heading reads as one, without its marks.
                  const heading = /^#{1,6}\s+(.*)$/.exec(line)?.[1];
                  return <Fragment key={i}>{i > 0 && '\n'}{heading ? <b>{heading}</b> : <Highlighted text={line} />}</Fragment>;
                })}
              </p>
            ))}
          </article>
        </>
      )}
    </div>
  );
}

/** #/notes/sources and #/notes/file/... */
export default function Sources({ path }: { path: string[] }) {
  return path[0] === 'file' && path[1] ? <FilePage key={path[1]} at={path[1]} passage={path[2]} /> : <SourceList />;
}
