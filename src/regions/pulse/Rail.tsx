import { useEffect, useState } from 'react';
import { buttonVariants } from '../../components';
import { CaretRightIcon } from '../../components/icons';
import { href } from '../../core/router';
import type { AppData } from '../../core/types';
import { rail, type RailItem } from './logic';
import { Panel } from './Panel';

function Row({ item }: { item: RailItem }) {
  return (
    <li data-state={item.state} data-area={item.area}>
      {/* The whole row goes to its place; Log sits beside it, never inside. */}
      <a className="pulse-rail-row row-press" href={item.href}>
        <time>{item.day && <>{item.day}<br /></>}{item.time}</time>
        <span className="pulse-node" aria-hidden />
        <span className="pulse-rail-text"><strong>{item.title}</strong><span>{item.note}</span></span>
        <CaretRightIcon className="row-chevron" size={18} />
      </a>
      {item.log && item.state === 'due' && <a className={buttonVariants()} href={href('body', 'train', item.log)} aria-label={`Log ${item.title}`}>Log</a>}
    </li>
  );
}

export function Rail({ data }: { data: AppData }) {
  // The now line and what counts as overdue move with the clock while the screen stays open.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  const { past, ahead, now } = rail(data, new Date());
  // A line for now with nothing before or after it says nothing.
  if (!past.length && !ahead.length) return null;
  return (
    <Panel header="Today" className="pulse-day">
      <ol className="card pulse-rail">
        {past.map((item) => <Row key={item.id} item={item} />)}
        <li className="pulse-now">
          <time>{now}</time>
          <span className="pulse-node" aria-hidden />
          <span className="pulse-rule"><span className="visually-hidden">Now</span></span>
        </li>
        {ahead.map((item) => <Row key={item.id} item={item} />)}
      </ol>
    </Panel>
  );
}
