import { useId, type CSSProperties, type ReactNode } from 'react';
import type { IconType } from '../../../components/icons';
import { CheckBoldIcon, SkipIcon } from './icons';
import { Ring } from './Ring';
import './parts.css';

export interface FillRowProps {
  icon: IconType;
  title: string;
  subtitle: string;
  /** A short word at the side, such as "3 days". */
  side?: string;
  /** 0 to 1: how much of the row is filled. */
  share: number;
  done?: boolean;
  skipped?: boolean;
  /** The line under the name is a warning. */
  late?: boolean;
  /** Read after the name, with the line under it: "Not done, 3 day streak". */
  state: string;
  /** The round button beside the row: its own name, the mark inside its ring, and what it does. */
  action: { name: string; mark?: ReactNode; onPress: () => void };
  onOpen: () => void;
}

/** A row that fills from the left with its share. Its words are drawn again inside the fill, so every letter reads on both sides of the edge. */
export function FillRow({ icon: Icon, title, subtitle, side, share, done, skipped, late, state, action, onOpen }: FillRowProps) {
  const id = useId();
  const face = (filled: boolean) => (
    <div className={filled ? 'ui-row-face ui-row-fill' : 'ui-row-face'} aria-hidden={filled || undefined}>
      <span className="ui-row-icon"><Icon size={26} filled={filled || done} /></span>
      <span className="ui-row-title" aria-hidden>{title}</span>
      <span className={late && !filled ? 'ui-row-sub ui-row-late' : 'ui-row-sub'} id={filled ? undefined : `${id}-sub`}>{subtitle}</span>
      {side && <span className="ui-row-side num" aria-hidden>{side}</span>}
      <span className="ui-row-end" aria-hidden>
        {done ? <span className="ui-row-check"><CheckBoldIcon size={20} /></span>
          : skipped ? <span className="ui-row-skipped"><SkipIcon size={18} /></span>
            : <Ring size={44} width={4} share={share}>{action.mark}</Ring>}
      </span>
    </div>
  );
  return (
    <li className="ui-row" data-done={done || undefined} style={{ '--share': `${Math.round((done ? 0 : share) * 1000) / 10}%` } as CSSProperties}>
      {face(false)}
      {!done && face(true)}
      <span className="visually-hidden" id={`${id}-state`}>{state}</span>
      {/* The whole row opens, and is named by its title alone. */}
      <button type="button" className="ui-row-open" aria-label={title} aria-describedby={`${id}-sub ${id}-state`} onClick={onOpen} />
      <button type="button" className="ui-row-action" aria-label={action.name} onClick={action.onPress} />
    </li>
  );
}
