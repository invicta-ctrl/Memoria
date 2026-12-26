import { useAppData } from '../../core/data-context';
import { useRoute } from '../../core/router';
import { useToday } from '../../core/use-today';
import { Statistics } from './Statistics';
import { Today } from './Today';
import './parts/parts.css';
import './rhythm.css';

/** `#/rhythm` is today; `#/rhythm/statistics` is all habits, and with a habit's id that one. */
export default function RhythmRegion() {
  const { data } = useAppData();
  const today = useToday();
  const { path } = useRoute();
  return path[0] === 'statistics' ? <Statistics data={data} today={today} habitId={path[1]} /> : <Today data={data} today={today} />;
}
