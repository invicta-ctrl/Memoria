import { useAppData, useSaved } from '../../core/data-context';
import { sampleThesis } from '../../core/focus';
import type { RegionProps } from '../../core/regions.manifest';
import { useToday } from '../../core/use-today';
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
  return path[0] === 'statistics'
    ? <Statistics data={data} thesis={thesis} today={today} projectId={path[1]} />
    : <Today data={data} thesis={thesis} today={today} path={path} />;
}
