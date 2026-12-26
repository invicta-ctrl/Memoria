import type { ReactNode } from 'react';
import { NextIcon, PrevIcon } from './icons';
import './parts.css';

/** A title with whatever belongs at its right. */
export const Head = ({ title, id, children }: { title: string; id?: string; children?: ReactNode }) => (
  <div className="ui-head">
    <h2 id={id}>{title}</h2>
    {children}
  </div>
);

/** Earlier and later. */
export const Arrows = ({ unit, onStep, noEarlier, noLater }: { unit: string; onStep: (by: -1 | 1) => void; noEarlier?: boolean; noLater?: boolean }) => (
  <div className="ui-arrows">
    <button type="button" aria-label={`Earlier ${unit}`} disabled={noEarlier} onClick={() => onStep(-1)}><PrevIcon size={18} /></button>
    <button type="button" aria-label={`Later ${unit}`} disabled={noLater} onClick={() => onStep(1)}><NextIcon size={18} /></button>
  </div>
);
