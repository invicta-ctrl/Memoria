// The pinned rest timer. The countdown lives in the region, so it keeps running across tabs.
import { Button, SegmentedControl } from '../../components';
import { formatClock } from '../../core/countdown';

const LENGTHS = [60, 90, 120, 180];

export function RestBar({ seconds, running, remaining, status, onStart, onStop, onLength }: { seconds: number; running: boolean; remaining: number; status: string; onStart: () => void; onStop: () => void; /** Without it the rest is written in the workout, and there is nothing to pick. */ onLength?: (seconds: number) => void }) {
  return (
    <section className="body-rest" aria-label="Rest timer">
      <div className="body-line">
        <span className="body-clock num" role="timer" aria-label="Rest left">{formatClock(running ? remaining : seconds)}</span>
        <Button variant={running ? 'secondary' : 'primary'} onClick={running ? onStop : onStart}>{running ? 'Skip rest' : 'Start rest'}</Button>
      </div>
      {onLength && <SegmentedControl label="Rest length" options={LENGTHS.map((s) => ({ value: String(s), label: formatClock(s) }))} value={String(seconds)} onChange={(v) => onLength(Number(v))} />}
      <p className="body-note" role="status">{status}</p>
    </section>
  );
}
