// Focus's sheets: the state that opens them, the addresses that ask for one, and the matrix's own sheet.
import { useEffect, useState, type ReactNode } from 'react';
import { Sheet } from '../../components';
import { href, navigate } from '../../core/router';
import type { Task } from '../../core/types';

export interface SheetState<T> {
  value: T;
  open: boolean;
  /** Changes on each showing, so what is inside starts fresh. */
  key: number;
}

export function useSheet<T>() {
  const [sheet, setSheet] = useState<SheetState<T> | null>(null);
  const show = (value: T) => setSheet((last) => ({ value, open: true, key: (last?.key ?? 0) + 1 }));
  const close = () => setSheet((last) => last && { ...last, open: false });
  return { sheet, show, close };
}

export type View =
  /** A track or a project to add to, or 'new' for any. */
  | { kind: 'add'; scope: string }
  | { kind: 'task'; id: string }
  | { kind: 'edit'; id: string; field?: 'due' | 'with' | 'amount' };

const isAsking = (path: string[]) => path[0] === 'new' || path[0] === 'task';

/** What the address asks for: 'new' for #/focus/new, the task for #/focus/task/<id>, else (a removed id too) nothing. */
export function askedFor(path: string[], tasks: Task[]): Task | 'new' | undefined {
  if (path[0] === 'new') return 'new';
  return path[0] === 'task' ? tasks.find((t) => t.id === path[1]) : undefined;
}

/** The task sheet. The address opens it too. */
export function useRoutedSheet(path: string[], tasks: Task[] | undefined) {
  const { sheet, show, close } = useSheet<View>();
  const address = path.join('/');
  const loaded = tasks !== undefined;
  // Only a new address opens or closes it: a change to the tasks must not reopen it.
  useEffect(() => {
    const asked = tasks && askedFor(path, tasks);
    if (asked === undefined) {
      close();
      // A task that is gone leaves no address behind.
      if (tasks && path[0] === 'task') navigate(href('focus'), { replace: true });
    } else show(asked === 'new' ? { kind: 'add', scope: 'new' } : { kind: 'task', id: asked.id });
  }, [address, loaded]);
  const done = () => {
    close();
    // Replaced, so back does not reopen it.
    if (isAsking(path)) navigate(href('focus'), { replace: true });
  };
  return { sheet, show, close: done, asked: isAsking(path) };
}

// The timeout runs after the sheet has set up its focus trap, which then also wins the focus back from a closing sheet.
export const focusFirstField = (body: HTMLElement | null) => {
  if (body) setTimeout(() => body.querySelector<HTMLElement>('input, select, textarea')?.focus());
};

export function FocusSheet({ open, onClose, title, description, children }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode }) {
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title={title} description={description}>
      <div className="focus-sheet">{children}</div>
    </Sheet>
  );
}
