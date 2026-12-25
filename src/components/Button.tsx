import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: 'primary' | 'secondary' | 'plain' | 'destructive';
  icon?: LucideIcon;
  block?: boolean;
}

export function Button({ variant = 'secondary', icon: Icon, block, className, children, type = 'button', ...props }: ButtonProps) {
  return (
    <button type={type} className={['btn', `btn-${variant}`, block && 'btn-block', className].filter(Boolean).join(' ')} {...props}>
      {Icon && <Icon aria-hidden size={18} strokeWidth={1.5} />}
      {children}
    </button>
  );
}
