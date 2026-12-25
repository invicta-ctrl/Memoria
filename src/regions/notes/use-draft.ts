import { useState } from 'react';

// Outside React, so unsent words survive a closed sheet, another note or another region.
// shortcut: memory only, so a reload still drops them; store them if that starts to matter.
const drafts = new Map<string, string>();

export function useDraft(key: string): [string, (text: string) => void] {
  const [text, setText] = useState(() => drafts.get(key) ?? '');
  return [text, (next) => { drafts.set(key, next); setText(next); }];
}
