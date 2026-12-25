// Focus's sheets: the shared Sheet, the state that opens them and the spacing inside.
import { useState, type ReactNode } from 'react';
import { Sheet } from '../../components';

export interface SheetState<T> {
  value: T;
  open: boolean;
  /** Changes on each opening, so the form inside starts fresh. */
  key: number;
}

export function useSheet<T>() {
  const [sheet, setSheet] = useState<SheetState<T> | null>(null);
  const show = (value: T) => setSheet((last) => ({ value, open: true, key: (last?.key ?? 0) + 1 }));
  const close = () => setSheet((last) => last && { ...last, open: false });
  return { sheet, show, close };
}

export function FocusSheet({ open, onClose, title, description, children }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode }) {
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title={title} description={description}>
      <div className="focus-sheet">{children}</div>
    </Sheet>
  );
}
