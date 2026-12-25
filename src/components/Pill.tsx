import type { ReactNode } from 'react';
import { cn } from '../lib/utils';
import { badgeVariants } from './ui/badge';

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

/** A short static label. For something that can be pressed, use Button. */
export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span data-slot="badge" className={cn(badgeVariants({ tone }), 'num')}>{children}</span>;
}
