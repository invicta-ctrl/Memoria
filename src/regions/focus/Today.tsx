import { useEffect, useState } from 'react';
import { Button, SegmentedTabs, Sheet } from '../../components';
import { PlusIcon } from '../../components/icons';
import type { Command } from '../../core/commands';
import { dayShare, dueOn, overdue, type sampleThesis } from '../../core/focus';
import { href, navigate } from '../../core/router';
import type { AppData, DayKey, Project, Task } from '../../core/types';
import { shortDay, spanText, weekdayName } from '../rhythm/logic';
import { Head } from '../rhythm/parts/Head';
import { Week } from '../rhythm/parts/Week';
import { Calendar } from './Calendar';
import { focusFirstField, useRoutedSheet } from './FocusSheet';
import { FromNotes } from './FromNotes';
import { StatisticsIcon } from './icons';
import { dueSentence, nextDay, todayList, weekOf } from './logic';
import { KawingCard, ProjectView, Projects, Rows } from './Projects';
import { projectRow, taskRow, useRows, withThesis } from './rows';
import { FocusGrid, FocusTiles } from './stats';
import { AddTask, EditTask } from './TaskForms';
import { TaskSheet } from './TaskSheet';

type Tab = 'today' | 'projects' | 'calendar';

const tabHref = (tab: Tab) => (tab === 'today' ? href('focus') : href('focus', tab));

interface Props {
  data: AppData | null;
  thesis: ReturnType<typeof sampleThesis>;
  today: DayKey;
  path: string[];
}

export function Today({ data, thesis, today, path }: Props) {
  const tab: Tab = path[0] === 'calendar' || path[0] === 'projects' ? path[0] : 'today';
  // The calendar's day. null follows today, past midnight too.
  const [picked, setPicked] = useState<DayKey | null>(null);
  // A task's sheet, its form, or a new task. #/focus/new and #/focus/task/<id> open it too.
  const { sheet, show, close, asked } = useRoutedSheet(path, data?.focus.tasks);
  const { run, notice } = useRows();

  const openTask = (task: Task) => show({ kind: 'task', id: task.id });
  const add = (scope: string) => show({ kind: 'add', scope });
  const view = sheet?.value;
  // The task sheet's Undo, kept while its form is open and forgotten when the sheet closes or shows another task.
  const [undo, setUndo] = useState<Command[][]>([]);
  const shown = sheet?.open && view && view.kind !== 'add' ? view.id : undefined;
  useEffect(() => setUndo([]), [shown]);
  const task = view && view.kind !== 'add' ? data?.focus.tasks.find((t) => t.id === view.id) : undefined;
  const projectOf = (id: string) => data?.focus.projects.find((p) => p.id === id);
  const title = view?.kind === 'task' ? task?.title ?? '' : view?.kind === 'edit' ? 'Edit task' : view?.scope === 'kawing' ? 'New Kawing task' : view?.scope === 'academic' ? 'New academic task' : 'New task';
  const description = view?.kind === 'task' && task ? [projectOf(task.projectId)?.name, dueSentence(task, today)].filter(Boolean).join(', ') : undefined;

  const day = data && dayShare(data.focus.tasks, today);
  const late = data ? overdue(data.focus.tasks, today).length : 0;
  const left = day ? day.due - day.done : 0;
  const allDone = !!day?.due && !left && !late;
  const big = !day ? '' : left ? `${left} left due today` : allDone ? `for ${weekdayName(today)}` : day.due ? 'Nothing left due today' : 'Nothing due today';
  const sub = !day ? '' : [day.due ? `${day.done} of ${day.due} done` : '', late ? `${late} overdue` : ''].filter(Boolean).join(', and ');

  const days = weekOf(today);
  const week = data ? days.map((d) => {
    const due = dueOn(data.focus.tasks, d);
    const { done, share } = dayShare(data.focus.tasks, d);
    const ahead = d > today;
    return {
      day: d,
      share: ahead ? null : share,
      due: ahead && due.some((t) => t.status === 'active'),
      name: `${shortDay(d)}, ${!due.length ? (ahead ? 'to come' : 'nothing due') : ahead ? `${due.length} due` : `${done} of ${due.length} done`}`,
    };
  }) : [];
  const selected = tab === 'calendar' && picked && days.includes(picked) && picked < today ? picked : today;
  const pickDay = (d: DayKey) => {
    setPicked(d === today ? null : d);
    // A past day is looked at in the calendar.
    navigate(tabHref(d === today ? 'today' : 'calendar'), { replace: true });
  };

  const all = data && withThesis(data, thesis);
  const openProject = (project: Project) => navigate(project.id === thesis?.project.id ? href('focus', 'statistics', project.id) : href('focus', 'projects', project.id));
  const shared = data && all && { data, today, projects: all.projects, tasksOf: all.tasksOf, openProject, openTask, run, onAdd: add };
  const project = tab === 'projects' ? data?.focus.projects.find((p) => p.id === path[1]) : undefined;

  const todayPanel = () => {
    const list = todayList(data!.focus.tasks, today);
    // The three whose work comes soonest; a project with nothing due comes last.
    const soonest = (id: string) => nextDay(all!.tasksOf(id), today) ?? '9999';
    const next = [...all!.projects].sort((a, b) => soonest(a.id).localeCompare(soonest(b.id))).slice(0, 3);
    return (
      <div className="focus-tab">
        {list.length ? <Rows label="Tasks" rows={list.map((t) => taskRow(t, projectOf(t.projectId), today, () => openTask(t), run))} /> : <Button block onClick={() => add('new')}>New task</Button>}
        {data!.focus.projects.some((p) => p.track === 'kawing') && <KawingCard data={data!} />}
        <section className="focus-block" aria-labelledby="focus-next-projects">
          <Head title="Projects" id="focus-next-projects">
            <a className="focus-all" href={href('focus', 'projects')} onClick={(e) => { e.preventDefault(); navigate(href('focus', 'projects'), { replace: true }); }}>See all<span className="visually-hidden"> projects</span></a>
          </Head>
          <Rows label="Next projects" rows={next.map((p) => projectRow(p, all!.tasksOf(p.id), today, () => openProject(p)))} />
        </section>
        <FromNotes data={data!} today={today} />
      </div>
    );
  };

  return (
    <div className="screen rhythm focus" data-area="focus">
      <div className="page-bar rhythm-bar">
        <a className="round" href={href('focus', 'statistics')} aria-label="Statistics"><StatisticsIcon size={21} /></a>
        <div className="page-bar-end">
          <button type="button" className="round" aria-label="New task" aria-haspopup="dialog" onClick={() => add('new')}><PlusIcon size={21} /></button>
        </div>
      </div>

      <div className="rhythm-main">
        <div className="rhythm-title">
          <h1>
            <span className={allDone ? 'visually-hidden' : undefined}>Focus</span>
            {allDone && <span aria-hidden>All done</span>}
          </h1>
          {big && <p className="rhythm-big">{big}</p>}
          {sub && <p className="rhythm-sub">{sub}</p>}
          <p className="visually-hidden" role="status">{allDone ? `All done ${big}` : ''}</p>
        </div>

        {data && shared && (
          <>
            <Week label="This week" days={week} today={today} selected={selected} onSelect={pickDay} />
            {notice}
            <div className="focus-tabs">
              <SegmentedTabs
                label="Focus view"
                value={tab}
                // Replaces the entry, so arrowing between tabs does not pile up history.
                onChange={(next) => navigate(tabHref(next), { replace: true })}
                tabs={[
                  { value: 'today', label: 'Today', content: tab === 'today' && todayPanel() },
                  { value: 'projects', label: 'Projects', content: <div className="focus-tab">{project ? <ProjectView {...shared} project={project} /> : <Projects {...shared} />}</div> },
                  { value: 'calendar', label: 'Calendar', content: <Calendar data={data} today={today} selected={picked ?? today} onSelect={(d) => setPicked(d === today ? null : d)} onOpen={openTask} run={run} /> },
                ]}
              />
            </div>
          </>
        )}
      </div>

      {data && (data.focus.tasks.length > 0 || thesis) && (
        <aside className="rhythm-aside" aria-label="This week in numbers">
          <Head title={`Finished, ${spanText(days[0]!, days[6]!)}`} />
          <FocusGrid data={data} thesis={thesis} today={today} days={days} />
          <Head title="Last 30 days" />
          <FocusTiles tasks={data.focus.tasks} today={today} period={30} />
        </aside>
      )}

      {data && sheet && view && (
        <Sheet open={sheet.open && (view.kind === 'add' || !!task)} onOpenChange={(next) => { if (!next) close(); }} title={title} description={description}>
          {view.kind === 'task' && task && <TaskSheet key={sheet.key} task={task} undo={undo} setUndo={setUndo} onEdit={(field) => show({ kind: 'edit', id: task.id, field })} />}
          {view.kind === 'edit' && task && (
            <div className="focus-sheet" key={sheet.key}>
              {/* Saving goes back to the task, where a finish it caused can be undone. */}
              <EditTask task={task} field={view.field} onDone={close} onSaved={(back) => { if (back) setUndo((list) => [...list, [back]]); openTask(task); }} />
            </div>
          )}
          {view.kind === 'add' && (
            <div className="focus-sheet" key={sheet.key} ref={asked ? focusFirstField : undefined}>
              <AddTask projects={data.focus.projects.filter((p) => view.scope === 'new' || p.track === view.scope || p.id === view.scope)} onAdded={close} />
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
