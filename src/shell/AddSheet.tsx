import { useRef, useState } from 'react';
import { Button, GroupedList, GroupedRow, Sheet, TextArea } from '../components';
import { BarbellIcon, CrosshairIcon, MealIcon, MicrophoneIcon, MoonIcon, type IconType } from '../components/icons';
import { useAppData } from '../core/data-context';
import { useDraft } from '../core/drafts';
import { href } from '../core/router';
import type { RegionId } from '../core/types';

const SHORTCUTS: [string, IconType, RegionId, string][] = [
  ['Voice note', MicrophoneIcon, 'notes', href('notes', 'voice')],
  ['Log a meal', MealIcon, 'body', href('body', 'fuel')],
  ['Log a workout', BarbellIcon, 'body', href('body')],
  ['Log sleep', MoonIcon, 'pulse', href('pulse', 'sleep')],
  ['New task', CrosshairIcon, 'focus', href('focus', 'new')],
];

export default function AddSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (id: string, text: string) => void }) {
  const { dispatch } = useAppData();
  // The same unsent note as in Notes, kept until it is saved.
  const [text, setText] = useDraft('note');
  const [error, setError] = useState('');
  const left = useRef(false);

  const save = async () => {
    const result = await dispatch({ type: 'note.capture', text, source: 'text' });
    if (!result.ok) return setError(result.error.message);
    setText('');
    setError('');
    onSaved(result.id ?? '', text);
  };

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="Add" returnTo={() => (left.current ? document.getElementById('main') : null)}>
      <form className="add-note" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <TextArea data-first-focus label="Note" rows={3} placeholder="What is on your mind? #tag, @person, [[link]]" value={text} error={error} onChange={(event) => { setText(event.target.value); setError(''); }} />
        <Button type="submit" variant="primary" block>Save note</Button>
      </form>
      <div onClick={(event) => { if ((event.target as Element).closest('a')) { left.current = true; onClose(); } }}>
        <GroupedList>
          {SHORTCUTS.map(([title, Icon, area, to]) => <GroupedRow key={title} href={to} leading={<span className={`row-tile accent-${area}`}><Icon size={22} /></span>} title={title} />)}
        </GroupedList>
      </div>
    </Sheet>
  );
}
