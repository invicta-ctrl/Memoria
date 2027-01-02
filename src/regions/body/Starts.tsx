// The two ways to start, for Today and Train.
import { BarbellIcon, RunIcon, UsersIcon, type IconType } from '../../components/icons';
import { buttonVariants } from '../../components';
import { useDraft } from '../../core/drafts';
import { href } from '../../core/router';
import type { AppData, SessionType } from '../../core/types';
import { ContinueSession } from './Lift';
import { ContinueRun } from './RunScreen';
import { FREE, parseLift, SESSION_DRAFT } from './session';
import { parseTrack, RUN_DRAFT } from './track';

export const ICONS: Record<SessionType, IconType> = { lift: BarbellIcon, run: RunIcon, bjj: UsersIcon };

/** The two ways to start, and above them whatever is open already. */
export function Starts() {
  const [lift] = useDraft(SESSION_DRAFT);
  const [run] = useDraft(RUN_DRAFT);
  const open = parseLift(lift) ?? parseTrack(run);
  return (
    <div className="body-column body-tight body-starts">
      <ContinueSession />
      <ContinueRun />
      <div className="body-pair">
        <a className="body-start" data-main={open ? undefined : ''} href={href('body', 'train', FREE)}><BarbellIcon size={26} /><b>Start a lift</b></a>
        <a className="body-start" data-main={open ? undefined : ''} href={href('body', 'go')}><RunIcon size={26} /><b>Start a run</b></a>
      </div>
    </div>
  );
}

/** Nothing planned, written or done yet: one line, and the ways to begin. */
export const Beginning = () => (
  <div className="body-column body-narrow">
    <p className="card body-rest-day">Your lifts and runs show here.</p>
    <Starts />
    <a className={buttonVariants({ block: true })} href={href('body', 'plans')}>Ready-made workouts</a>
  </div>
);

export const nothingYet = ({ body }: AppData) => !body.workouts.length && !body.split.length && !body.sessions.length;
