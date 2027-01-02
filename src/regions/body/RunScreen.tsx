// A run: start, a large clock and distance while it goes, each step of a plan called out, then the form that saves it.
// What it cannot do is said before the start: with the phone locked an iPhone gives a web app no place.
import { useEffect, useRef, useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, Sheet } from '../../components';
import { BackIcon, PauseIcon, PlayIcon, RunIcon } from '../../components/icons';
import { formatClock } from '../../core/countdown';
import { readDraft, useDraft, writeDraft } from '../../core/drafts';
import { href, navigate } from '../../core/router';
import type { AppData } from '../../core/types';
import { Posed } from '../../figure/Figure';
import { useAwake, useNow, useTop } from './Lift';
import { formatPace, formatTime } from './logic';
import { planMinutes, RUN_PLANS, stepAt, type RunPlan } from './workout-plans';
import { end, kmOf, LOST_MS, parseTrack, pause, ranFor, resume, RUN_DRAFT, startTrack, step, type Place, type Track } from './track';

const keep = (t: Track) => writeDraft(RUN_DRAFT, JSON.stringify(t));
const SAVE = href('body', 'run');

/** The way back to a run that is going, or to one that is not saved yet. */
export function ContinueRun() {
  const [text] = useDraft(RUN_DRAFT);
  const track = parseTrack(text);
  return track && <a className={buttonVariants({ variant: 'primary', block: true })} href={track.endedAt === undefined ? href('body', 'go') : SAVE}>{track.endedAt === undefined ? 'Back to your run' : 'Save your run'}</a>;
}

/** Two short notes when a step of the plan changes. A browser allows sound only after a press, which Start is. */
function useChime() {
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => () => void audio.current?.close().catch(() => undefined), []);
  return {
    ready: () => { try { audio.current ??= new AudioContext(); void audio.current.resume(); } catch { /* No sound here. The step is on the screen. */ } },
    play: () => {
      const ctx = audio.current;
      if (!ctx) return;
      [660, 880].forEach((pitch, i) => {
        const [tone, gain, at] = [ctx.createOscillator(), ctx.createGain(), ctx.currentTime + i * 0.22];
        tone.frequency.value = pitch;
        gain.gain.setValueAtTime(0.25, at);
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
        tone.connect(gain).connect(ctx.destination);
        tone.start(at);
        tone.stop(at + 0.2);
      });
    },
  };
}

type Found = 'looking' | 'on' | 'refused' | 'none';

/** Follows the way while the screen is on, and adds it to the run that is kept. */
function useWay(going: boolean): Found {
  const [found, setFound] = useState<Found>('looking');
  const last = useRef<Place | undefined>(undefined);
  // Coming back to a run from elsewhere: the way since then is not known.
  useEffect(() => {
    const track = parseTrack(readDraft(RUN_DRAFT));
    if (track && track.pausedAt === undefined && track.endedAt === undefined && ranFor(track, Date.now()) > LOST_MS / 1000) keep({ ...track, lost: true });
  }, []);
  useEffect(() => {
    if (!going) {
      last.current = undefined;
      return;
    }
    if (!navigator.geolocation) return setFound('none');
    const id = navigator.geolocation.watchPosition(({ coords, timestamp }) => {
      const track = parseTrack(readDraft(RUN_DRAFT));
      if (!track) return;
      setFound('on');
      const next = step(track, last.current, { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy, at: timestamp });
      last.current = next.from;
      if (next.track !== track) keep(next.track);
    }, (problem) => setFound((was) => (problem.code === problem.PERMISSION_DENIED ? 'refused' : was === 'on' ? 'on' : 'none')), { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [going]);
  return found;
}

export function RunScreen({ data, id }: { data: AppData; /** A plan to follow, or a run of the week. */ id?: string }) {
  const [text] = useDraft(RUN_DRAFT);
  const track = parseTrack(text);
  const ended = track?.endedAt !== undefined;
  // Finished but not saved: its form is next.
  useEffect(() => {
    if (ended) navigate(SAVE, { replace: true });
  }, [ended]);
  if (ended) return null;
  return track ? <Going track={track} /> : <Before data={data} id={id} />;
}

function Before({ data, id }: { data: AppData; id?: string }) {
  const heading = useTop();
  const row = data.body.split.find((s) => s.id === id && s.run);
  const plan = RUN_PLANS.find((p) => p.id === id);
  const title = plan?.name ?? row?.title ?? 'Run';
  const start = () => keep(startTrack(Date.now(), { title: plan?.title ?? row?.title ?? 'Run', ...(plan ? { planId: plan.id } : {}), ...(row ? { splitId: row.id } : {}) }));
  return (
    <div className="body-page run-page">
      <header className="page-bar">
        <a className="round" href={href('body', plan ? 'plans' : 'train')} aria-label={plan ? 'Back to ready-made workouts' : 'Back to Train'}><BackIcon size={22} /></a>
        <h1 ref={heading} tabIndex={-1} className="page-bar-title">{title}</h1>
        <span className="body-bar-space" />
      </header>
      <div className="run-art posed-place"><Posed pose="run" alt="Figure mid-stride in a run." /></div>
      {plan && <p className="body-note">{plan.how}</p>}
      <Button variant="primary" block className="run-start" onClick={start}><PlayIcon size={22} filled />Start</Button>
      <p className="body-note run-tell">Keep Memoria open with the screen on. If you lock the phone the time stays right, but the distance stops, and you can correct it at the end.</p>
      {plan ? <Steps plan={plan} /> : (
        <GroupedList>
          <GroupedRow leading={<RunIcon size={20} />} title="Type in a run" subtitle="From a watch, a treadmill or Strava" href={SAVE} />
          <GroupedRow title="Run by a plan" subtitle="Couch to 5K, tempo, intervals" href={href('body', 'plans', 'runs')} />
        </GroupedList>
      )}
    </div>
  );
}

const Steps = ({ plan, now }: { plan: RunPlan; now?: number }) => (
  <section className="card" aria-labelledby="run-steps">
    <div className="body-top"><h2 id="run-steps">Steps</h2><span className="body-aside num">{planMinutes(plan)} min</span></div>
    <ol className="run-steps num">{plan.steps.map((s, i) => <li key={i} data-move={s.move} aria-current={i === now ? 'step' : undefined}><span>{s.move}</span><span>{formatClock(s.seconds)}</span></li>)}</ol>
    <p className="body-note">From <a href={plan.source.url} target="_blank" rel="noreferrer">{plan.source.name}</a></p>
  </section>
);

function Going({ track }: { track: Track }) {
  const now = useNow();
  const heading = useTop();
  const chime = useChime();
  const [sure, setSure] = useState(false);
  useAwake();
  const paused = track.pausedAt !== undefined;
  const found = useWay(!paused);
  const seconds = ranFor(track, now);
  const km = kmOf(track);
  const plan = RUN_PLANS.find((p) => p.id === track.planId);
  const at = plan && stepAt(plan.steps, seconds);
  const next = at && plan.steps[at.index + 1];
  const place = plan ? (at ? at.index : plan.steps.length) : -1;
  const was = useRef(place);
  useEffect(() => {
    if (was.current === place) return;
    was.current = place;
    chime.play();
    navigator.vibrate?.(300);
  });

  return (
    <div className="body-page run-page" data-going>
      <header className="page-bar">
        <a className="round" href={href('body', 'train')} aria-label="Back to Train"><BackIcon size={22} /></a>
        <h1 ref={heading} tabIndex={-1} className="page-bar-title">{plan?.name ?? track.title}</h1>
        <span className="body-bar-space" />
      </header>
      {plan && (
        <section className="card run-now" aria-label="Now" data-move={at?.step.move}>
          <p className="run-move" role="status">{at ? at.step.move : 'All steps done'}</p>
          {at && <p className="run-left num" role="timer" aria-label="Left of this step">{formatClock(at.left)}</p>}
          <p className="body-note num">{at ? (next ? `Then ${next.move.toLowerCase()} ${formatClock(next.seconds)}. Step ${at.index + 1} of ${plan.steps.length}` : 'The last step') : 'Finish when you are ready.'}</p>
        </section>
      )}
      <section className="run-big num" aria-label="This run">
        <p><b role="timer" aria-label="Time">{formatTime(seconds)}</b><span>{paused ? 'Paused' : 'Time'}</span></p>
        <dl>
          <div><dt>km</dt><dd>{km.toFixed(2)}</dd></div>
          <div><dt>Pace /km</dt><dd>{km >= 0.1 ? formatPace(seconds / km).replace(' /km', '') : '–'}</dd></div>
        </dl>
      </section>
      <p className="body-note run-tell" role="status">
        {track.lost ? 'The way was lost for a while. Check the distance at the end.'
          : found === 'refused' ? 'Location is off for Memoria, so there is no distance. The time still counts, and you can type the distance at the end.'
            : found === 'none' ? 'No place found yet. The time still counts, and you can type the distance at the end.'
              : found === 'looking' && !paused ? 'Looking for where you are.' : ''}
      </p>
      <div className="run-buttons">
        <Button className="body-main" onClick={() => { chime.ready(); keep(paused ? resume(track, Date.now()) : pause(track, Date.now())); }}>{paused ? <><PlayIcon size={20} filled />Go on</> : <><PauseIcon size={20} />Pause</>}</Button>
        <Button variant="primary" className="body-main" onClick={() => keep(end(track, Date.now()))}>Finish</Button>
      </div>
      <Button variant="plain" onClick={() => setSure(true)}>Discard this run</Button>
      {plan && <Steps plan={plan} now={at?.index} />}
      <Sheet open={sure} onOpenChange={setSure} title="Discard this run?" description="Its time and distance are not saved.">
        <Button variant="destructive" block onClick={() => { writeDraft(RUN_DRAFT, ''); navigate(href('body', 'train'), { replace: true }); }}>Discard</Button>
        <Button block onClick={() => setSure(false)}>Keep going</Button>
      </Sheet>
    </div>
  );
}
