// The diary, closed: the day, a line, the book, and the two ways to add to it.
import { useState } from 'react';
import { MicrophoneIcon, TextCursorIcon } from '../../components/icons';
import { card } from '../../core/me';
import { href, navigate } from '../../core/router';
import type { AppData } from '../../core/types';
import { DIARY } from './place';

/** The book, drawn in CSS: cloth, a hinge, rounded fore-edge corners, and a small open page for a mark. */
export function Cover({ data, onRecord, onType }: { data: AppData; onRecord: () => void; onType: () => void }) {
  const [opening, setOpening] = useState(false);
  const name = card(data.settings.me, data.people.find((p) => p.is_self)).nickname;
  const open = () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return navigate(href('notes', DIARY));
    setOpening(true);
    window.setTimeout(() => navigate(href('notes', DIARY)), 520);
  };
  return (
    <div className="diary-cover">
      <p className="diary-headline">Your days,<br />kept in your own words</p>
      <div className="diary-stand">
        <a className="diary-closed" href={href('notes', DIARY)} data-opening={opening || undefined} onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); if (!opening) open(); }}>
          <span className="diary-block" />
          <span className="diary-board">
            <span className="diary-title">Diary</span>
            {name && <span className="diary-by">written by {name}</span>}
            <svg aria-hidden="true" className="diary-mark" viewBox="0 0 32 32" width="30" height="30"><path d="M16 9.5C13 7 9 6.5 5 7v17c4-.5 8 0 11 2.500 3-2.500 7-3 11-2.500V7c-4-.5-8 0-11 2.500Zm0 0v17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
          </span>
          <span className="visually-hidden">. Open it</span>
        </a>
      </div>
      <p className="diary-help">Say what happened or type it out, and it goes on today’s page</p>
      <Add onRecord={onRecord} onType={onType} />
    </div>
  );
}

/** One wide button in two halves. */
export function Add({ onRecord, onType }: { onRecord: () => void; onType: () => void }) {
  return (
    <div className="diary-add" role="group" aria-label="Add to today">
      <button type="button" onClick={onRecord}><MicrophoneIcon size={24} />Record</button>
      <button type="button" onClick={onType}><TextCursorIcon size={24} />Type</button>
    </div>
  );
}
