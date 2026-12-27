import { useState } from 'react';
import { Button, buttonVariants, EmptyState, Sheet } from '../../components';
import { CrosshairIcon, PlusIcon } from '../../components/icons';
import { useAppData, useSaved } from '../../core/data-context';
import { sampleThesis } from '../../core/focus';
import type { RegionProps } from '../../core/regions.manifest';
import { href } from '../../core/router';
import { useToday } from '../../core/use-today';
import { ProjectForm } from './ProjectForm';
import { Statistics } from './Statistics';
import { Today } from './Today';
import '../rhythm/parts/parts.css';
// The page, sheet and form styles are Rhythm's own, used as they are.
import '../rhythm/rhythm.css';
import './focus.css';

/** `#/focus` is today, then `projects` and `calendar`; `#/focus/statistics` is all projects, and with an id that one. */
export default function FocusRegion({ path }: RegionProps) {
  const { data } = useAppData();
  const today = useToday();
  // The sample thesis, read only: nothing else in the app shows it, and nothing here can change it.
  const thesis = useSaved(sampleThesis);
  // #/focus/new, from the Add sheet, asks for the form at once.
  const [adding, setAdding] = useState(path[0] === 'new');
  const empty = data && !data.focus.projects.length && !thesis;
  if (empty || adding) {
    return (
      <div className="screen focus" data-area="focus">
        <h1>Focus</h1>
        <EmptyState icon={CrosshairIcon} title="Your projects and their next steps show here." action={
          path[0] === 'statistics'
            ? <a className={buttonVariants({ variant: 'primary' })} href={href('focus')}>Back to Focus</a>
            : <Button variant="primary" icon={PlusIcon} onClick={() => setAdding(true)}>New project</Button>
        } />
        <Sheet open={adding} onOpenChange={setAdding} title="New project"><ProjectForm onAdded={() => setAdding(false)} /></Sheet>
      </div>
    );
  }
  return path[0] === 'statistics'
    ? <Statistics data={data} thesis={thesis} today={today} projectId={path[1]} />
    : <Today data={data} thesis={thesis} today={today} path={path} />;
}
