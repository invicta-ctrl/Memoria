// A bottom sheet with a spring and fling-to-dismiss (vaul). Focus moves in and is trapped, Escape
// closes it, and closing gives the focus back to whatever opened it.
import { X } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { Drawer } from 'vaul';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}

export function Sheet({ open, onOpenChange, title, description, children }: SheetProps) {
  // vaul leaves focus outside, and there is no Drawer.Trigger for it to return to.
  const opener = useRef<Element | null>(null);
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content
          className="sheet"
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={(event) => {
            opener.current = document.activeElement;
            (event.currentTarget as HTMLElement).focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const from = opener.current;
            // An opener that is gone by now, a deleted row for one, hands the focus to the screen.
            const target = from instanceof HTMLElement && from.isConnected && from !== document.body ? from : document.getElementById('main');
            target?.focus({ preventScroll: true });
          }}
        >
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
