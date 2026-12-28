import { useEffect, useState } from 'react';
import { Button, buttonVariants, EmptyState, Sheet } from '../../components';
import { CrosshairIcon, PlusIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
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
  // With no project, a first one is asked for here, and by #/focus/new too: a task needs a project to hold it.
  // The form stays until it is done, though the project is there before its first task is.
  const [adding, setAdding] = useState(false);
  const none = !!data && !data.focus.projects.length;
  const asked = path[0] === 'new';
  useEffect(() => { if (none && asked) setAdding(true); }, [none, asked]);
  const close = () => {
    setAdding(false);
    if (asked) navigate(href('focus'), { replace: true });
  };
  if (none || adding) {
    return (
      <div className="screen focus" data-area="focus">
        <h1>Focus</h1>
        <EmptyState icon={CrosshairIcon} title="Your projects and their next steps show here." action={
          path[0] === 'statistics'
            ? <a className={buttonVariants({ variant: 'primary' })} href={href('focus')}>Back to Focus</a>
            : <Button variant="primary" icon={PlusIcon} onClick={() => setAdding(true)}>New project</Button>
        } />
        <Sheet open={adding} onOpenChange={(next) => { if (!next) close(); }} title="New project"><ProjectForm onAdded={close} /></Sheet>
      </div>
    );
  }
  return path[0] === 'statistics'
    ? <Statistics data={data} today={today} projectId={path[1]} />
    : <Today data={data} today={today} path={path} />;
}
