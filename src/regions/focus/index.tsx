import { useState } from 'react';
import { ScreenHeader, SegmentedTabs } from '../../components';
import { useAppData } from '../../core/data-context';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import type { DayKey, Task } from '../../core/types';
import { useToday } from '../../core/use-today';
import { Calendar } from './Calendar';
import { FocusSheet, useRoutedSheet } from './FocusSheet';
import { AfterThat, FromNotes, NextDue } from './NextDue';
import { Projects } from './Projects';
import { AddTask, EditTask } from './TaskForms';
import './focus.css';

type Tab = 'projects' | 'calendar';

export default function FocusRegion({ path }: RegionProps) {
  const { data } = useAppData();
  const today = useToday();
  // null follows today, past midnight too.
  const [picked, setPicked] = useState<DayKey | null>(null);
  // A task to edit, a track to add to, or 'new' for any project. #/focus/new and #/focus/task/<id> open it too.
  const { sheet, show, close, asked } = useRoutedSheet(path, data?.focus.tasks);
  const tab: Tab = path[0] === 'calendar' ? 'calendar' : 'projects';
  const edit = (task: Task) => show(task);
  const adding = typeof sheet?.value === 'string' ? sheet.value : undefined;
  const editing = typeof sheet?.value === 'object' ? sheet.value : undefined;
  const anyProject = adding === 'new';

  return (
    <div className="screen" data-area="focus">
      <ScreenHeader title="Focus" />
      {data && (
        <div className="focus-top">
          <NextDue data={data} today={today} onEdit={edit} />
          <div className="focus-column">
            <AfterThat data={data} today={today} onEdit={edit} />
            <FromNotes data={data} today={today} />
          </div>
        </div>
      )}
      {data && (
        <SegmentedTabs
          label="Focus view"
          value={tab}
          // Replaces the entry, so arrowing between tabs does not pile up history.
          onChange={(next) => navigate(next === 'calendar' ? href('focus', 'calendar') : href('focus'), { replace: true })}
          tabs={[
            { value: 'projects', label: 'Projects', content: <Projects data={data} today={today} onEdit={edit} onAdd={(track) => show(track)} /> },
            { value: 'calendar', label: 'Calendar', content: <Calendar data={data} today={today} selected={picked ?? today} onSelect={(day) => setPicked(day === today ? null : day)} onEdit={edit} /> },
          ]}
        />
      )}
      {data && sheet && (
        <FocusSheet key={sheet.key} open={sheet.open} onClose={close} title={editing ? 'Edit task' : anyProject ? 'New task' : adding === 'kawing' ? 'New Kawing task' : 'New academic task'} focusField={asked}>
          {editing
            ? <EditTask task={editing} onDone={close} />
            : <AddTask projects={data.focus.projects.filter((p) => anyProject || p.track === adding)} onAdded={close} />}
        </FocusSheet>
      )}
    </div>
  );
}
