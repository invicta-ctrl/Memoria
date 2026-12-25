import type { IconType } from './icons';
import type { ComponentProps } from 'react';

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: 'primary' | 'secondary' | 'plain' | 'destructive';
  icon?: IconType;
  block?: boolean;
}

export function Button({ variant = 'secondary', icon: Icon, block, className, children, type = 'button', ...props }: ButtonProps) {
  return (
    <button type={type} className={['btn', `btn-${variant}`, block && 'btn-block', className].filter(Boolean).join(' ')} {...props}>
      {Icon && <Icon size={18} />}
      {children}
    </button>
  );
}
