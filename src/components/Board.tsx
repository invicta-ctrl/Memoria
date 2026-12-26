// The pressable board: the whole box goes to its place, and anything else it can do is a button beside the link.
import { useId, type ReactNode } from 'react';
import type { RegionId } from '../core/types';
import { cn } from '../lib/utils';
import type { IconType } from './icons';

export interface BoardProps {
  /** Where the whole box goes, from href() in core/router. */
  href: string;
  /** The visible heading and the link's name. */
  title: string;
  /** Sets data-area, so --area colors the board. */
  area?: RegionId;
  icon?: IconType;
  level?: 2 | 3;
  /** Live status in a few words. */
  status?: string;
  /** Edges the board; `status` must say the same in words. */
  state?: 'attention' | 'done' | 'empty';
  /** The current mission, on Home only. */
  mission?: boolean;
  /** Secondary controls. Each name says what it acts on. */
  actions?: ReactNode;
  /** Placement only. */
  className?: string;
  /** Text and graphics only: no links, buttons or fields. */
  children?: ReactNode;
}

export function Board({ href, title, area, icon: Icon, level = 3, status, state, mission, actions, className, children }: BoardProps) {
  const id = useId();
  const Heading: 'h2' | 'h3' = level === 2 ? 'h2' : 'h3';
  const statusId = status ? `${id}-status` : undefined;
  const bodyId = children ? `${id}-body` : undefined;
  return (
    <article className={cn('board', className)} data-area={area} data-state={state} data-mission={mission ? '' : undefined}>
      <Heading className="board-title">
        {Icon && <Icon size={20} />}
        <a className="board-link" href={href} aria-describedby={cn(statusId, bodyId) || undefined}>{title}</a>
      </Heading>
      {status && <p className="board-status" id={statusId}>{status}</p>}
      {children && <div className="board-body" id={bodyId}>{children}</div>}
      {actions && <div className="board-actions">{actions}</div>}
    </article>
  );
}
