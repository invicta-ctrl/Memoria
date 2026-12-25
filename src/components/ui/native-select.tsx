// shadcn/ui native select, keeping the platform's own picker and arrow.
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';
import { controlClass } from './input';

export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return <select data-slot="native-select" className={cn(controlClass, className)} {...props} />;
}
