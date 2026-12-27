// Sources: the folders and imported files Memoria may read, and one file as it was read. Nothing here changes a file.
import { Fragment, useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Button, buttonVariants, EmptyState, ScreenHeader, SegmentedControl, SelectField, Sheet, Switch } from '../../components';
import { BackIcon, NotePencilIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { fromDayKey } from '../../core/dates';
import { href } from '../../core/router';
import type { Author } from '../../core/types';
import { library, start } from '../../living/files';
import type { FileSource } from '../../living/files/db';
import { filePassages, quotedFrom, type Choice, type SourceView } from '../../living/files/library';
import type { FolderHandle, Inside } from '../../living/files/look';
import { textKey } from '../../living/sources';
import { formatWhen } from './logic';
import { Highlighted } from './parts';
import './notes.css';
import './sources.css';

const WHOSE: Record<Author, string> = { me: 'Your words', ai: 'An AI’s words', other: 'Someone else’s words' };
const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const count = (n: number, one = 'file') => `${n.toLocaleString('en-US')} ${n === 1 ? one : `${one}s`}`;

type Picker = (how: { mode: 'read'; id: string }) => Promise<FolderHandle>;
/** Chrome and Edge on a PC have it. */
const picker = () => (window as { showDirectoryPicker?: Picker }).showDirectoryPicker;

/** What a folder holds, listed by name when its sheet opens. */
function useInside(folder: FolderHandle | string | null): Inside | 'failed' | null {
  const [found, setFound] = useState<{ of: FolderHandle | string; inside: Inside | 'failed' } | null>(null);
  useEffect(() => {
    if (folder === null) return;
    let live = true;
    void library.inside(folder).then(
      (inside) => live && setFound({ of: folder, inside }),
      () => live && setFound({ of: folder, inside: 'failed' }),
    );
    return () => {
      live = false;
    };
  }, [folder]);
  return found && found.of === folder ? found.inside : null;
}

/** The folders directly inside one, each ticked unless left out, and whose words it holds where that differs. */
function Folders({ inside, choice, onChange }: { inside: Inside | 'failed' | null; choice: Choice; onChange: (next: Choice) => void }) {
  if (inside === null) return <p className="notes-muted" role="status">Counting files…</p>;
  if (inside === 'failed') return <p className="sources-warning" role="alert">This folder cannot be read just now. Connect it first.</p>;
  const { out = [], whose = {} } = choice;
  if (!inside.folders.length) return <p className="notes-muted num">{count(inside.top)}, no folders inside.</p>;
  return (
    <fieldset className="sources-inside">
      <legend>Folders to read</legend>
      {inside.top > 0 && <p className="notes-muted num">{count(inside.top)} outside these folders, always read.</p>}
      <ul>
        {inside.folders.map(({ name, files }) => (
          <li key={name}>
            <label className="sources-tick">
              <input type="checkbox" checked={!out.includes(name)} onChange={(e) => onChange({ whose, out: e.target.checked ? out.filter((n) => n !== name) : [...out, name] })} />
              <span className="sources-tick-name">{name}</span>
              <span className="notes-muted num">{count(files)}</span>
            </label>
            {!out.includes(name) && (
              <SelectField
                label={`Whose words in ${name}`}
                value={whose[name] ?? ''}
                onChange={(e) => {
                  const { [name]: _, ...rest } = whose;
                  onChange({ out, whose: e.target.value ? { ...rest, [name]: e.target.value as Author } : rest });
                }}
              >
                <option value="">Same as the whole</option>
                <option value="me">Mine</option>
                <option value="ai">An AI’s</option>
                <option value="other">Someone else’s</option>
              </SelectField>
            )}
          </li>
        ))}
      </ul>
      <p className="notes-muted">An unticked folder is never read.</p>
    </fieldset>
  );
}

/** Changing the folders of one that is already connected. */
function FoldersSheet({ source, onClose, onSave }: { source: SourceView | null; onClose: () => void; onSave: (source: SourceView, choice: Choice) => void }) {
  const [shown, setShown] = useState(source);
  const [choice, setChoice] = useState<Choice>({});
  if (source && source !== shown) {
    setShown(source);
    setChoice({ out: source.out ?? [], whose: source.whose ?? {} });
  }
  const inside = useInside(source ? source.id : null);
  return (
    <Sheet open={source !== null} onOpenChange={(open) => { if (!open) onClose(); }} title="Folders inside">
      <p className="sources-name">{shown?.name}</p>
      <Folders inside={source ? inside : null} choice={choice} onChange={setChoice} />
      <p className="notes-muted">What was read from a folder you untick is deleted from this device. Your files are not touched.</p>
      <div className="sources-actions">
        <Button variant="primary" onClick={() => source && onSave(source, choice)}>Save</Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Sheet>
  );
}

/** What was picked or dropped, waiting to be told whose it is. */
type Waiting = { folder: FolderHandle } | { files: File[] };

function AddSheet({ waiting, onClose, onSaid }: { waiting: Waiting | null; onClose: () => void; onSaid: (message: string) => void }) {
  const [by, setBy] = useState<Author | ''>('');
  const [readable, setReadable] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<Choice>({});
  const folder = waiting && 'folder' in waiting ? waiting.folder : null;
  const inside = useInside(folder);
  // Asked anew each time, and kept on screen while the sheet slides away.
  const [shown, setShown] = useState(waiting);
  if (waiting && waiting !== shown) {
    setShown(waiting);
    setBy('');
    setReadable(false);
    setChoice({});
    setError('');
  }

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !waiting) return;
    if (!by) return setError('Choose whose words these are.');
    // Its folders are shown before anything of it is read.
    if ('folder' in waiting && (inside === null || inside === 'failed')) return;
    setBusy(true);
    try {
      if ('folder' in waiting) {
        const id = await library.addFolder(waiting.folder, by, readable, choice);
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
        {shown && 'folder' in shown && <Folders inside={folder ? inside : null} choice={choice} onChange={setChoice} />}
        <Switch label="May be read by AI" description="Living notes may quote it." checked={readable} onCheckedChange={setReadable} />
        <Button type="submit" variant="primary" block disabled={busy || (folder !== null && (inside === null || inside === 'failed'))}>{busy ? 'Adding…' : 'Add'}</Button>
      </form>
    </Sheet>
  );
}

function SourceCard({ source, onSaid, onOff, onRemove, onFolders }: { source: SourceView; onSaid: (message: string) => void; onOff: () => void; onRemove: () => void; onFolders: () => void }) {
  const { lost, reading, out = [], whose = {} } = source;
  const others = Object.entries(whose).filter(([name, by]) => by !== source.by && !out.includes(name));
  const again = async () => {
    onSaid('');
    if (!(await library.connect(source.id))) onSaid(`${source.name} still cannot be read. If it was moved, remove it and connect it again.`);
  };
  return (
    <li className="sources-card" data-source={source.id}>
      <h2 className="sources-name">{source.name}</h2>
      <p className="notes-muted num">
        {source.kind === 'folder' ? 'Folder' : 'Imported'} · {count(source.files)} · {source.lookedAt ? `${source.kind === 'folder' ? 'looked' : 'added'} ${formatWhen(source.lookedAt)}` : lost ? 'not read yet' : 'reading…'}
      </p>
      <p className="notes-muted">{[WHOSE[source.by], ...others.map(([name, by]) => `${name}: ${WHOSE[by]}`)].join(' · ')}</p>
      {out.length > 0 && <p className="notes-muted num">{count(out.length, 'folder')} left out</p>}
      {reading && (
        <div className="sources-reading">
          <progress max={reading.total} value={reading.done} aria-label={`Reading ${source.name}`} />
          <p className="notes-muted num">Reading {reading.done.toLocaleString('en-US')} of {count(reading.total)}. You can close Memoria; it goes on later.</p>
        </div>
      )}
      {lost && <p className="sources-warning">Folder not connected</p>}
      {source.limited && <p className="sources-warning">Only the first 5,000 files or 60 MB are read.</p>}
      {Boolean(source.skipped) && <p className="notes-muted num">{count(source.skipped!)} left out: too large, private or not text.</p>}
      <Switch label="May be read by AI" checked={source.readable} onCheckedChange={(on) => void library.setReadable(source.id, on).then(() => { if (!on) onOff(); })} />
      <div className="sources-actions">
        {lost && <Button variant="primary" onClick={() => void again()}>Connect again<span className="visually-hidden">: {source.name}</span></Button>}
        {source.kind === 'folder' && <Button onClick={onFolders}>Folders inside<span className="visually-hidden">: {source.name}</span></Button>}
        <Button onClick={onRemove}>Remove<span className="visually-hidden">: {source.name}</span></Button>
      </div>
    </li>
  );
}

function SourceList() {
  const [sources, setSources] = useState<SourceView[] | null>(null);
  const [choosing, setChoosing] = useState<SourceView | null>(null);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [removing, setRemoving] = useState<SourceView | null>(null);
  const [asked, setAsked] = useState<SourceView | null>(null);
  const [message, setMessage] = useState('');
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const folders = picker();
  const { data, dispatch } = useAppData();
  /** What was quoted from it comes off the living notes at once, as for a note made private. */
  const takeOut = (id: string, inFolders?: string[]) => {
    const gone = data ? quotedFrom(data.living, id, inFolders) : [];
    if (gone.length) void dispatch({ type: 'living.refresh', pageId: data!.living.pages[0]!.id, gone });
  };

  useEffect(() => {
    let live = true;
    const show = () => live && setSources(library.sources());
    const end = library.subscribe(show);
    start();
    void library.refresh().then(show, () => live && setMessage('Sources cannot be opened on this device.'));
    void library.look().catch(() => undefined);
    return () => {
      live = false;
      end();
    };
  }, []);

  const saveFolders = async (source: SourceView, { out = [], whose = {} }: Choice) => {
    // Left out, or said to be someone else's: what was quoted from it goes, and is read again if it may be.
    const changed = [...new Set([...out, ...Object.keys(whose), ...Object.keys(source.whose ?? {})])].filter(
      (name) => out.includes(name) || (whose[name] ?? source.by) !== (source.whose?.[name] ?? source.by),
    );
    await library.setInside(source.id, { out, whose });
    takeOut(source.id, changed);
    setChoosing(null);
    setMessage('Saved.');
  };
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
          {sources.map((source) => <SourceCard key={source.id} source={source} onSaid={setMessage} onOff={() => takeOut(source.id)} onRemove={() => remove(source)} onFolders={() => setChoosing(source)} />)}
        </ul>
      ) : <EmptyState icon={NotePencilIcon} title="No sources yet" description="Living notes are written from your notes. Add files to include them." />)}

      <AddSheet waiting={waiting} onClose={() => setWaiting(null)} onSaid={setMessage} />
      <FoldersSheet source={choosing} onClose={() => setChoosing(null)} onSave={(source, choice) => void saveFolders(source, choice)} />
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
