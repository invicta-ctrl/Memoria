// A bottom sheet with a spring and fling-to-dismiss (vaul). Focus is trapped and Escape closes it.
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Drawer } from 'vaul';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}

export function Sheet({ open, onOpenChange, title, description, children }: SheetProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet" {...(description ? {} : { 'aria-describedby': undefined })}>
          <div className="sheet-grabber" aria-hidden />
          <header className="sheet-header">
            <div>
              <Drawer.Title className="sheet-title">{title}</Drawer.Title>
              {description && <Drawer.Description className="sheet-description">{description}</Drawer.Description>}
            </div>
            <Drawer.Close className="btn btn-secondary sheet-close" aria-label="Close">
              <X aria-hidden size={18} strokeWidth={1.5} />
            </Drawer.Close>
          </header>
          <div className="sheet-body">{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
