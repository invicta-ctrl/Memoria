import { useState } from 'react';
import { ScreenHeader, SegmentedTabs } from '../../components';
import { useAppData } from '../../core/data-context';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import type { DayKey, Task } from '../../core/types';
import { useToday } from '../../core/use-today';
import { Calendar } from './Calendar';
import { FocusSheet, useSheet } from './FocusSheet';
import { FromNotes, NextDue } from './NextDue';
import { Projects } from './Projects';
import { AddTask, EditTask } from './TaskForms';
import './focus.css';

type Tab = 'projects' | 'calendar';

export default function FocusRegion({ path }: RegionProps) {
  const { data } = useAppData();
  const today = useToday();
  // null follows today, past midnight too.
  const [picked, setPicked] = useState<DayKey | null>(null);
  // A task to edit, or null for a new academic one.
  const { sheet, show, close } = useSheet<Task | null>();
  const tab: Tab = path[0] === 'calendar' ? 'calendar' : 'projects';
  const edit = (task: Task) => show(task);

  return (
    <div className="screen" data-area="focus">
      <ScreenHeader title="Focus" />
      {data && <NextDue data={data} today={today} onEdit={edit} />}
      {data && <FromNotes data={data} today={today} />}
      {data && (
        <SegmentedTabs
          label="Focus view"
          value={tab}
          // Replaces the entry, so arrowing between tabs does not pile up history.
          onChange={(next) => navigate(next === 'calendar' ? href('focus', 'calendar') : href('focus'), { replace: true })}
          tabs={[
            { value: 'projects', label: 'Projects', content: <Projects data={data} today={today} onEdit={edit} onAdd={() => show(null)} /> },
            { value: 'calendar', label: 'Calendar', content: <Calendar data={data} today={today} selected={picked ?? today} onSelect={(day) => setPicked(day === today ? null : day)} onEdit={edit} /> },
          ]}
        />
      )}
      {data && sheet && (
        <FocusSheet key={sheet.key} open={sheet.open} onClose={close} title={sheet.value ? 'Edit task' : 'New academic task'}>
          {sheet.value
            ? <EditTask task={sheet.value} onDone={close} />
            : <AddTask projects={data.focus.projects.filter((p) => p.track === 'academic')} onAdded={close} />}
        </FocusSheet>
      )}
    </div>
  );
}
