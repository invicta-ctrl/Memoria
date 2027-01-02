// The open diary: the page, and under it the search and the week of the page that lies open.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CaretLeftIcon, CaretRightIcon } from '../../components/icons';
import { addDays, fromDayKey, isDayKey, weekStart } from '../../core/dates';
import type { AppData, DayKey } from '../../core/types';
import { Book, type Paper } from './Book';
import { Diary, type Measure, type Spread } from './diary';
import { keepPlace, lastPlace, setFromDiary, type Place } from './place';

const MONTH = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const NAME = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const FULL = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

/** A page's text stands this far from its sides. */
const SIDE = 24;

/** Measures in the page's own font. A word is measured once. */
function measureIn(font: string): Measure {
  const pen = document.createElement('canvas').getContext('2d')!;
  pen.font = font;
  const known = new Map<string, number>();
  return (text) => {
    let wide = known.get(text);
    if (wide === undefined) {
      if (known.size > 20_000) known.clear();
      known.set(text, (wide = pen.measureText(text).width));
    }
    return wide;
  };
}

/** The page's size for the room there is, in whole lines. Worked out again when the room, the text size or the font changes. */
function usePaper(room: React.RefObject<HTMLDivElement | null>): { paper: Paper; measure: Measure } | null {
  const [set, setSet] = useState<{ paper: Paper; measure: Measure } | null>(null);
  useLayoutEffect(() => {
    const box = room.current!;
    let last = '';
    const read = () => {
      const style = getComputedStyle(box);
      const size = parseFloat(style.fontSize);
      const line = Math.round(size * 1.5);
      const width = Math.min(Math.floor(box.clientWidth), Math.max(100, document.documentElement.clientWidth - 24));
      const edge = 48;
      const fold = 0;
      const lines = Math.max(4, Math.floor((Math.max(240, box.clientHeight) / 2 - edge) / line));
      const font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
      const ready = document.fonts.check(font);
      const key = `${width}/${lines}/${font}/${ready}`;
      if (key === last || width < 100) return;
      last = key;
      setSet({ paper: { width, line, lines, edge, fold, half: edge + fold + lines * line }, measure: measureIn(font) });
    };
    // The page waits a moment for its font, so its words are not set twice before the eye. Without it, the next font serves.
    let open = true;
    const style = getComputedStyle(box);
    const wait = window.setTimeout(read, 600);
    void document.fonts.load(`${style.fontSize} ${style.fontFamily}`).catch(() => undefined).then(() => { if (open) { window.clearTimeout(wait); read(); } });
    const watch = new ResizeObserver(() => { if (last) read(); });
    watch.observe(box);
    return () => { open = false; window.clearTimeout(wait); watch.disconnect(); };
  }, [room]);
  return set;
}

export function DiaryScreen({ data, today, asked, show, onWrite, searching, children }: {
  data: AppData; today: DayKey;
  /** The day in the address, if there is one. */
  asked?: string;
  /** A note just saved: the diary turns to it. */
  show?: string;
  onWrite: () => void;
  searching: boolean;
  /** The search field, and what it finds. */
  children: React.ReactNode;
}) {
  const room = useRef<HTMLDivElement>(null);
  const set = usePaper(room);
  const diary = useMemo(() => set && new Diary(data.notes, today, { width: set.paper.width - SIDE * 2, lines: set.paper.lines, measure: set.measure }), [data.notes, today, set]);
  // The page it lay open at under this address, else the day asked for, else the last one written on.
  const wanted = asked && isDayKey(asked) ? asked : undefined;
  const [place, setPlace] = useState<Place | null>(() => {
    const last = lastPlace();
    return !wanted || last?.asked === wanted ? last : { day: wanted, page: 0 };
  });
  const [goTo, setGoTo] = useState<Spread | null>(null);
  const [week, setWeek] = useState<DayKey | null>(null);
  useEffect(() => setFromDiary(true), []);
  const was = useRef(wanted);
  useEffect(() => {
    if (wanted === was.current) return;
    was.current = wanted;
    if (wanted) { setPlace({ day: wanted, page: 0 }); setWeek(null); }
  }, [wanted]);

  const spread = diary && (place && diary.has(place.day) ? diary.at(place.day, place.page) : place && place.day === today ? diary.at(today) : diary.at(diary.newest));
  useEffect(() => { if (spread) keepPlace({ day: spread.day, page: spread.page, ...(wanted && { asked: wanted }) }); }, [spread?.key, wanted]);

  const shownNote = useRef<string>(undefined);
  useEffect(() => {
    const note = show && show !== shownNote.current ? data.notes.find((n) => n.id === show) : undefined;
    if (!note || !diary?.has(note.date)) return;
    shownNote.current = note.id;
    setGoTo(diary.at(note.date, diary.pageOf(note.date, note.id)));
  }, [show, diary, data.notes]);

  const monday = week ?? weekStart(spread?.day ?? today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  return (
    <>
      <div ref={room} className="diary-room" hidden={searching}>
        {set && diary && spread && (
          <Book
            diary={diary} spread={spread} paper={set.paper} goTo={goTo}
            onTurned={(to) => { setPlace({ day: to.day, page: to.page }); setWeek(null); }}
            onOpen={() => setFromDiary(true)} onWrite={onWrite}
          />
        )}
      </div>
      <div className="diary-panel">
        {children}
        {!searching && (
          <section aria-label="Week">
            <div className="diary-month">
              <button type="button" aria-label="Week before" onClick={() => setWeek(addDays(monday, -7))}><CaretLeftIcon size={18} /></button>
              <p className="num" aria-live="polite">{MONTH.format(fromDayKey(spread && days.includes(spread.day) ? spread.day : days[3]!))}</p>
              <button type="button" aria-label="Week after" disabled={addDays(monday, 7) > today && addDays(monday, 7) > (diary?.newest ?? today)} onClick={() => setWeek(addDays(monday, 7))}><CaretRightIcon size={18} /></button>
            </div>
            <div className="diary-week">
              {days.map((day) => {
                const written = diary?.has(day) ?? false;
                const open = spread?.day === day;
                return (
                  <button key={day} type="button" disabled={!written && day !== today} aria-current={open ? 'date' : undefined} data-written={written || undefined} onClick={() => diary && setGoTo(diary.at(day))}>
                    <span aria-hidden="true">{NAME.format(fromDayKey(day))}</span>
                    <strong aria-hidden="true" className="num">{Number(day.slice(8))}</strong>
                    <span className="visually-hidden">{FULL.format(fromDayKey(day))}{written ? '' : ', nothing written'}</span>
                  </button>
                );
              })}
            </div>
            <p className="diary-note">The diary holds what you write or say here. Chats and what is on your PC are under All.</p>
          </section>
        )}
      </div>
    </>
  );
}
