// shadcn/ui button, in the approved look. A link that looks like a button takes buttonVariants().
import { cva } from 'class-variance-authority';

// `btn` and `btn-<variant>` are hooks for a region's own placement and color.
export const buttonVariants = cva(
  'btn inline-flex items-center justify-center gap-2 min-w-(--tap) min-h-(--tap) px-4 py-0 border-0 rounded-full font-[650] no-underline cursor-pointer transition-[opacity,scale] duration-(--dur-slow) ease-(--ease-bounce) active:not-disabled:scale-(--press-scale) active:not-disabled:duration-(--dur-press) disabled:opacity-45 disabled:cursor-default',
  {
    variants: {
      variant: {
        primary: 'btn-primary bg-primary text-primary-foreground',
        secondary: 'btn-secondary bg-secondary text-secondary-foreground',
        plain: 'btn-plain bg-transparent text-tint',
        destructive: 'btn-destructive bg-destructive text-destructive-foreground',
      },
      block: { true: 'w-full' },
    },
    defaultVariants: { variant: 'secondary' },
  },
);
