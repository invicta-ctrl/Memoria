import { useState } from 'react';
import { useAppData } from '../../core/data-context';
import { dayKey } from '../../core/dates';
import { saveFile } from '../../core/save-file';

/** Saves everything as one file outside the app, and remembers when. */
export function useSaveCopy() {
  const { backup, dispatch } = useAppData();
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState<{ text: string; bad?: boolean }>({ text: '' });
  const save = async () => {
    setSaving(true);
    setSaid({ text: '' });
    try {
      const now = new Date();
      if (await saveFile(`memoria-copy-${dayKey(now)}.json`, await backup(), 'application/json')) {
        await dispatch({ type: 'settings.update', patch: { copiedAt: now.toISOString() } });
        setSaid({ text: 'Copy saved.' });
      }
    } catch {
      setSaid({ text: 'The copy could not be made. Try again.', bad: true });
    }
    setSaving(false);
  };
  return { save, saving, said };
}
