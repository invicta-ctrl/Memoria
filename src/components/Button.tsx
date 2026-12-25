import type { VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import type { IconType } from './icons';
import { buttonVariants } from './ui/button';

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  icon?: IconType;
}

export function Button({ variant, icon: Icon, block, className, children, type = 'button', ...props }: ButtonProps) {
  return (
    <button data-slot="button" type={type} className={cn(buttonVariants({ variant, block }), className)} {...props}>
      {Icon && <Icon size={18} />}
      {children}
    </button>
  );
}
