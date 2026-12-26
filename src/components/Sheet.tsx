// A bottom sheet with a spring and fling-to-dismiss (vaul). Focus moves in and is trapped, Escape
// closes it, and closing gives the focus back to whatever opened it.
import { openedFrom } from '../core/viewport';
import { CloseIcon } from './icons';
import { useRef, type ReactNode } from 'react';
import { buttonVariants } from './ui/button';
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from './ui/drawer';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Where the focus goes on closing instead of back to the opener; null for the opener. */
  returnTo?: () => HTMLElement | null;
}

export function Sheet({ open, onOpenChange, title, description, children, returnTo }: SheetProps) {
  // vaul leaves focus outside, and there is no Drawer.Trigger for it to return to.
  const opener = useRef<Element | null>(null);
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        {...(description ? {} : { 'aria-describedby': undefined })}
        onOpenAutoFocus={(event) => {
          opener.current = openedFrom();
          const sheet = event.currentTarget as HTMLElement;
          // A sheet for writing starts in its text box. Any other starts at its top.
          (sheet.querySelector<HTMLElement>('[data-first-focus]') ?? sheet).focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const from = returnTo?.() ?? opener.current;
          // An opener that is gone by now, a deleted row for one, hands the focus to the screen.
          const target = from instanceof HTMLElement && from.isConnected && from !== document.body ? from : document.getElementById('main');
          target?.focus({ preventScroll: true });
        }}
      >
        <header className="sheet-header">
          <div>
            <DrawerTitle>{title}</DrawerTitle>
            {description && <DrawerDescription>{description}</DrawerDescription>}
          </div>
          <DrawerClose className={buttonVariants({ className: 'sheet-close' })} aria-label="Close">
            <CloseIcon size={18} />
          </DrawerClose>
        </header>
        <div className="sheet-body">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}
