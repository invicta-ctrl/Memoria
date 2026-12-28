// The Projects tab: every project as a row, and one project with its tasks. Also Kawing & Co.'s four places.
import { useState } from 'react';
import { GroupedList, GroupedRow, Button, Sheet } from '../../components';
import { CaretLeftIcon, PlusIcon } from '../../components/icons';
import { href, navigate } from '../../core/router';
import { KAWING_ACTIVE_LIMIT, kawingActiveCount } from '../../core/rules';
import type { AppData, DayKey, Project, Task, Track } from '../../core/types';
import { FillRow } from '../rhythm/parts/FillRow';
import { Head } from '../rhythm/parts/Head';
import { KawingIcon } from './icons';
import { byDue, byFinish } from './logic';
import { ProjectForm } from './ProjectForm';
import { projectRow, taskRow, type RowProps, type Run } from './rows';

const WORDS = ['No', 'One', 'Two', 'Three', 'Four'];

/** A limit, not progress: four places, and how many are left. */
export function KawingCard({ data }: { data: AppData }) {
  const count = kawingActiveCount(data);
  const free = Math.max(0, KAWING_ACTIVE_LIMIT - count);
  return (
    <section className="ui-card focus-limit" aria-labelledby="focus-limit">
      <p className="focus-limit-top">
        <KawingIcon size={22} />
        <span id="focus-limit">Kawing &amp; Co.</span>
        <span className="num">{count} of {KAWING_ACTIVE_LIMIT} active</span>
      </p>
      <div className="focus-places" role="meter" aria-label="Active tasks" aria-valuemin={0} aria-valuemax={KAWING_ACTIVE_LIMIT} aria-valuenow={count} aria-valuetext={`${count} of ${KAWING_ACTIVE_LIMIT} places`}>
        {Array.from({ length: KAWING_ACTIVE_LIMIT }, (_, i) => <i key={i} data-on={i < count || undefined} />)}
      </div>
      <p className="focus-limit-words">{free ? `${WORDS[free] ?? free} ${free === 1 ? 'place' : 'places'} left before the limit.` : `All ${KAWING_ACTIVE_LIMIT} places are taken. Finish, park or delete a task to add another.`}</p>
    </section>
  );
}

export const Rows = ({ label, rows }: { label: string; rows: RowProps[] }) => (
  <ul className="rhythm-rows" aria-label={label}>
    {rows.map(({ key, ...row }) => <FillRow key={key} {...row} />)}
  </ul>
);

interface Props {
  data: AppData;
  today: DayKey;
  projects: Project[];
  tasksOf: (projectId: string) => Task[];
  openProject: (project: Project) => void;
  openTask: (task: Task) => void;
  run: Run;
  /** A track or a project's id. */
  onAdd: (scope: string) => void;
}

/** The sections of the Projects tab, in order. Only one with a project in it shows. */
export const TRACK_LABELS: Record<Track, string> = { own: 'Projects', academic: 'Academic', kawing: 'Kawing & Co.', astral: 'Astral' };

const NewTask = ({ onClick }: { onClick: () => void }) => <Button icon={PlusIcon} aria-haspopup="dialog" onClick={onClick}>New task</Button>;

const Pointers = ({ data }: { data: AppData }) => data.focus.pointers.length > 0 && (
  <GroupedList header="Pointers">
    {data.focus.pointers.map((p) => <GroupedRow key={p.id} title={p.title} subtitle={p.note} />)}
  </GroupedList>
);

export function Projects({ data, today, projects, tasksOf, openProject, onAdd }: Props) {
  const rowOf = (project: Project) => projectRow(project, tasksOf(project.id), today, () => openProject(project));
  const [adding, setAdding] = useState(false);
  const tracks = (Object.entries(TRACK_LABELS) as [Track, string][]).filter(([track]) => projects.some((p) => p.track === track));
  return (
    <>
      {tracks.map(([track, name]) => (
        <section key={track} className="focus-block" aria-labelledby={`focus-${track}`}>
          <Head title={name} id={`focus-${track}`}>
            {/* Astral holds pointers; a task for it is added with the round button. */}
            {track !== 'astral' && <NewTask onClick={() => onAdd(track)} />}
          </Head>
          <Rows label={name === 'Projects' ? 'Your projects' : `${name} projects`} rows={projects.filter((p) => p.track === track).map(rowOf)} />
          {track === 'kawing' && <KawingCard data={data} />}
          {track === 'astral' && <Pointers data={data} />}
        </section>
      ))}
      <Button block icon={PlusIcon} aria-haspopup="dialog" onClick={() => setAdding(true)}>New project</Button>
      <Sheet open={adding} onOpenChange={setAdding} title="New project"><ProjectForm onAdded={() => setAdding(false)} /></Sheet>
    </>
  );
}

/** One project: what is open, then what was parked or finished, each with its way back. */
export function ProjectView({ data, today, project, tasksOf, openTask, run, onAdd }: Props & { project: Project }) {
  const tasks = tasksOf(project.id);
  const row = (task: Task) => taskRow(task, project, today, () => openTask(task), run);
  const active = byDue(tasks.filter((t) => t.status === 'active'));
  // The newest few finished, and the rest on request.
  const [limit, setLimit] = useState(3);
  const finished = byFinish(tasks.filter((t) => t.status === 'done'));
  const aside = [...tasks.filter((t) => t.status === 'parked'), ...finished.slice(0, limit)];
  return (
    <section className="focus-block" aria-labelledby="focus-project">
      <a className="focus-back" href={href('focus', 'projects')} onClick={(e) => { e.preventDefault(); navigate(href('focus', 'projects'), { replace: true }); }}>
        <CaretLeftIcon size={16} />All projects
      </a>
      <Head title={project.name} id="focus-project">
        {project.track !== 'astral' && <NewTask onClick={() => onAdd(project.id)} />}
      </Head>
      {project.description && <p className="focus-about">{project.description}</p>}
      {active.length ? <Rows label="Open tasks" rows={active.map(row)} /> : <p className="focus-about">No open tasks.</p>}
      {project.track === 'kawing' && <KawingCard data={data} />}
      {project.track === 'astral' && <Pointers data={data} />}
      {aside.length > 0 && (
        <>
          <Head title="Parked and finished" />
          <Rows label="Parked and finished" rows={aside.map(row)} />
          {finished.length > limit && <Button block onClick={() => setLimit(limit + 20)}>Show more</Button>}
        </>
      )}
    </section>
  );
}
