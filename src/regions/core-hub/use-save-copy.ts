import { useState } from 'react';
import { useAppData } from '../../core/data-context';
import { dayKey } from '../../core/dates';
import { saveFile } from '../../core/save-file';

/** Saves everything as one file outside the app, and remembers when. */
export function useSaveCopy() {
  const { backup, dispatch } = useAppData();
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState<{ text: string; bad?: boolean }>({ text: '' });
  /** With a passphrase the copy is locked. It is passed on and kept nowhere. */
  const save = async (passphrase?: string) => {
    setSaving(true);
    setSaid({ text: '' });
    try {
      const now = new Date();
      const text = await backup();
      const file = passphrase ? await (await import('../../core/lock')).lockCopy(text, passphrase) : text;
      if (await saveFile(`memoria-copy-${dayKey(now)}.${passphrase ? 'memoria-locked' : 'json'}`, file, passphrase ? 'application/octet-stream' : 'application/json')) {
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
