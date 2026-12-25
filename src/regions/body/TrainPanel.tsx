// The Train tab: the weekly hybrid split, or one session's logger at #/body/train/<split id>.
import { Dumbbell, Footprints, Users } from 'lucide-react';
import { GroupedList, GroupedRow, Pill } from '../../components';
import { weekday } from '../../core/dates';
import { href } from '../../core/router';
import type { AppData, DayKey, SessionType, SplitSession } from '../../core/types';
import { Logger } from './Logger';
import { doneThisWeek } from './logic';

// Monday first, as the weekly snapshots are.
const WEEK: [number, string][] = [[1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'], [5, 'Friday'], [6, 'Saturday'], [0, 'Sunday']];
const ICONS: Record<SessionType, typeof Dumbbell> = { lift: Dumbbell, run: Footprints, bjj: Users };

const detail = (s: SplitSession) => (s.run ? `${s.run.distanceKm} km ${s.run.kind}` : s.type === 'lift' ? `${s.exercises.length} lifts` : 'Mat class');

export function TrainPanel({ data, today, splitId, onSetDone }: { data: AppData; today: DayKey; splitId?: string; onSetDone: () => void }) {
  const session = data.body.split.find((s) => s.id === splitId);
  if (session) return <Logger key={`${session.id}:${today}`} data={data} session={session} today={today} onSetDone={onSetDone} />;

  const done = doneThisWeek(data, today);
  return (
    <div className="body-week">
      {WEEK.map(([day, name]) => (
        <GroupedList key={day} header={day === weekday(today) ? `${name}, today` : name}>
          {data.body.split.filter((s) => s.weekday === day).sort((a, b) => a.time.localeCompare(b.time)).map((s) => {
            const Icon = ICONS[s.type];
            return (
              <GroupedRow
                key={s.id}
                href={href('body', 'train', s.id)}
                leading={<Icon aria-hidden size={22} strokeWidth={1.5} />}
                title={s.title}
                subtitle={<span className="num">{s.time}, {detail(s)}</span>}
                trailing={done.has(s.id) ? <Pill tone="success">Done</Pill> : undefined}
              />
            );
          })}
        </GroupedList>
      ))}
    </div>
  );
}
