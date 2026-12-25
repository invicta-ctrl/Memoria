// shadcn/ui input, in the approved look.
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

/** Shared by the input, textarea and native select. text-base: iOS zooms into anything smaller. */
export const controlClass = 'control w-full min-h-(--tap) px-3 py-2 border border-input rounded-lg bg-card text-base text-foreground aria-invalid:border-destructive';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input data-slot="input" className={cn(controlClass, className)} {...props} />;
}
