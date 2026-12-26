// shadcn/ui switch as an iOS switch: the root is the 44 px target, the track is what shows.
import * as SwitchPrimitive from '@radix-ui/react-switch';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root data-slot="switch" className={cn('switch group inline-flex shrink-0 items-center justify-center w-14 h-(--tap) p-0 border-0 bg-transparent cursor-pointer disabled:opacity-45', className)} {...props}>
      <span className="block w-[3.1875rem] h-[1.9375rem] p-0.5 rounded-(--radius-pill) bg-(--border) transition-colors duration-(--dur-base) group-data-[state=checked]:bg-success">
        <SwitchPrimitive.Thumb data-slot="switch-thumb" className="block size-[1.6875rem] rounded-(--radius-pill) bg-(--switch-thumb) shadow-(--shadow-1) transition-[translate] duration-(--dur-base) ease-(--ease-spring) data-[state=checked]:translate-x-5 data-[state=checked]:bg-(--bg)" />
      </span>
    </SwitchPrimitive.Root>
  );
}
