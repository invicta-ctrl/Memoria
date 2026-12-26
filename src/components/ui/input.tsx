// shadcn/ui input, in the approved look.
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

/** Shared by the input, textarea and native select. 17 px: iOS zooms into anything under 16. */
export const controlClass = 'control w-full min-h-(--tap) px-3 py-2 border border-solid border-input rounded-(--radius-md) bg-card text-(length:--text-lg) text-foreground aria-invalid:border-destructive';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input data-slot="input" className={cn(controlClass, className)} {...props} />;
}
