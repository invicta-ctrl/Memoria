// What was already written about the next deadline, while it is next. Nothing when no note names it.
import { GroupedList, GroupedRow } from '../../components';
import { lead } from '../../core/notes';
import { notesAbout } from '../../core/recall';
import { href } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { nextDue, shortDay } from './logic';

export function FromNotes({ data, today }: { data: AppData; today: DayKey }) {
  const next = nextDue(data.focus.tasks, today);
  if (!next) return null;
  const project = data.focus.projects.find((p) => p.id === next.task.projectId)?.name ?? '';
  const found = notesAbout(data.notes.filter((n) => !n.private), `${next.task.title} ${project}`);
  if (!found.length) return null;
  return (
    <GroupedList header="From your notes">
      {found.map(({ note, shares }) => (
        <GroupedRow key={note.id} href={href('notes', note.id)} title={<span className="focus-clamp">{lead(note).text}</span>} subtitle={<span className="num">{`${shares.join(', ')} · ${shortDay(note.date)}`}</span>} />
      ))}
    </GroupedList>
  );
}
