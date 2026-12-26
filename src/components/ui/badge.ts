// shadcn/ui badge, in the approved look.
import { cva } from 'class-variance-authority';

export const badgeVariants = cva('pill inline-flex items-center rounded-(--radius-pill) px-2 py-0.5 text-sm font-semibold whitespace-nowrap', {
  variants: {
    tone: {
      neutral: 'bg-muted text-muted-foreground',
      accent: 'bg-(--accent-soft) text-tint',
      success: 'bg-muted text-success',
      warning: 'bg-muted text-warning',
      danger: 'bg-muted text-destructive',
    },
  },
  defaultVariants: { tone: 'neutral' },
});
