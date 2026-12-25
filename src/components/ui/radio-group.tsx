// shadcn/ui radio group, in the segmented look.
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';
import { segmentClass, segmentListClass } from './segment';

export function RadioGroup({ className, ...props }: ComponentProps<typeof RadioGroupPrimitive.Root>) {
  // Inside a form, Radix adds a hidden input shifted left by its own width; right-0 keeps it on screen.
  return <RadioGroupPrimitive.Root data-slot="radio-group" className={cn(segmentListClass, '[&>input]:right-0', className)} {...props} />;
}

export function RadioGroupItem({ className, ...props }: ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return <RadioGroupPrimitive.Item data-slot="radio-group-item" className={cn(segmentClass, className)} {...props} />;
}
