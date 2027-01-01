// The owner's PC in Core: a banner when something is out, how each part stands, what has gone wrong lately, and the
// choice to be told. Whether the PC is on is the server's judgement; this device only drops an answer that grew too old.
import { useState } from 'react';
import { GroupedList, GroupedRow, Pill, Switch } from '../../components';
import type { ServiceStatus, TelemetryView } from '../../core/telemetry-types';
import { ago, lasted, pcState } from './logic';
import { setAlert, useTelemetry, type Telemetry } from './use-telemetry';

const NAMES = { pc: 'PC', bridge: 'PC Bridge', router: 'Skill Router', cortex: 'Memory Ledger', ingest: 'Session Sync' } as const;
const STATUS = { up: { tone: 'success', word: 'Up' }, degraded: { tone: 'warning', word: 'Partly working' }, down: { tone: 'danger', word: 'Down' } } as const;
const SHOWN = 10;

const many = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const PC = { on: { tone: 'success', word: 'Online' }, off: { tone: 'danger', word: 'Offline' }, unknown: { tone: 'warning', word: 'Not known' } } as const;
/** In place of numbers that were true before the PC went quiet, or before this device lost touch. */
const SILENT = { off: 'Not known while your PC is offline', unknown: 'Not known until Memoria answers' } as const;

/** When the server last heard the PC, on this device's clock, so that a wrong clock on either side does not show. */
const heard = (age: number, { at, now }: Telemetry) => ago(new Date(at - age).toISOString(), new Date(now));

const status = (value: ServiceStatus) => <Pill tone={STATUS[value].tone}>{STATUS[value].word}</Pill>;

export function PcBanner() {
  const { view, at, now } = useTelemetry();
  const pc = view ? pcState(view, at, now) : 'unknown';
  const bridgeDown = view?.snapshot?.services.bridge.status === 'down';
  const out = !!view?.reported && pc !== 'unknown' && (view.overall === 'outage' || bridgeDown);
  // Words that stay the same from one answer to the next, so a screen reader hears of it once.
  const words = !out ? '' : pc === 'off' ? 'Your PC is off, asleep or without internet.' : bridgeDown ? 'The PC Bridge is down.' : 'Your PC reports an outage.';
  return (
    <div className="core-hub-pc-banner" role="status">
      {out && (
        <GroupedList>
          <GroupedRow title={words} trailing={<Pill tone="danger">Outage</Pill>} />
        </GroupedList>
      )}
    </div>
  );
}

function Rows({ view, pc, seen }: { view: TelemetryView; pc: keyof typeof PC; seen: string }) {
  const { snapshot } = view;
  if (!snapshot) return null;
  const online = pc === 'on';
  const silent = pc === 'on' ? '' : SILENT[pc];
  const { bridge, router, cortex, ingest } = snapshot.services;
  /** A part runs only on the PC, so it is not known to be anything while the PC is quiet. */
  const known = (value: ServiceStatus) => (online ? status(value) : <Pill tone="warning">Not known</Pill>);
  return (
    <>
      <GroupedRow title={NAMES.pc} subtitle={<span className="num">{snapshot.node}, last seen {seen}</span>} trailing={<Pill tone={PC[pc].tone}>{PC[pc].word}</Pill>} />
      {([['bridge', bridge], ['router', router]] as const).map(([name, part]) => (
        <GroupedRow
          key={name}
          title={NAMES[name]}
          subtitle={<span className="num">{!online ? silent : [part.latency_ms !== null && `answers in ${Math.round(part.latency_ms)} ms`, part.tunnel_ok === false && 'cannot be reached from away', part.restarts_24h > 0 && `restarted ${many(part.restarts_24h, 'time')} in the last day`, part.detail].filter(Boolean).join(', ') || 'No delay measured'}</span>}
          trailing={pc === 'unknown' ? known(part.status) : status(part.status)}
        />
      ))}
      <GroupedRow
        title={NAMES.cortex}
        subtitle={<span className="num">{!online ? silent : [`${cortex.engrams_kept.toLocaleString()} of ${cortex.engrams_total.toLocaleString()} memories kept`, !cortex.chains_valid && 'some may be damaged or changed', cortex.reading_off && 'they are not being read', cortex.writing_off && 'new ones are not being saved'].filter(Boolean).join(', ')}</span>}
        trailing={known(cortex.status)}
      />
      <GroupedRow
        title={NAMES.ingest}
        subtitle={(
          <span className="num">
            {!online ? silent : (
              <>
                {many(ingest.files_tracked, 'session')} and {many(ingest.subagents_tracked, 'helper session')} saved
                {ingest.parse_errors_24h > 0 && `, ${many(ingest.parse_errors_24h, 'record')} could not be read in the last day`}
                <span className="core-hub-pc-check"><Pill tone={ingest.accuracy_ok ? 'success' : 'warning'}>{ingest.accuracy_ok ? 'Checks out' : 'Some may be missing'}</Pill></span>
              </>
            )}
          </span>
        )}
        trailing={known(ingest.status)}
      />
    </>
  );
}

function Incidents({ view, now }: { view: TelemetryView; now: number }) {
  return (
    <GroupedList header="Incidents">
      {view.incidents.slice(0, SHOWN).map((incident) => {
        const open = incident.state === 'open';
        const end = open ? now : incident.resolved_at === null ? null : Date.parse(incident.resolved_at);
        const length = end === null ? null : lasted(end - Date.parse(incident.started_at));
        return (
          <GroupedRow
            key={incident.id}
            title={incident.message}
            subtitle={<span className="num">{NAMES[incident.service]}, {ago(incident.started_at, new Date(now))}, {length === null ? 'length not known' : open ? `open for ${length}` : `lasted ${length}`}</span>}
            trailing={<Pill tone={!open ? 'success' : incident.severity === 'critical' ? 'danger' : 'warning'}>{open ? 'Open' : 'Recovered'}</Pill>}
          />
        );
      })}
      {!view.incidents.length && <GroupedRow title="No incidents recorded" />}
    </GroupedList>
  );
}

export function PcStatus() {
  const telemetry = useTelemetry();
  const { view, state, now, alerting } = telemetry;
  const [refused, setRefused] = useState('');
  const note = state === 'offline' ? 'This device is offline, so this may be old. It says nothing about your PC.'
    : state === 'trouble' ? 'Memoria could not be reached, so this may be old. Trying again.'
      : '';

  if (!view) {
    if (state === 'absent' || state === 'loading') return null;
    return <p className="group-footer" role="status">{state === 'signed-out' ? 'Sign in to see your PC.' : state === 'offline' ? 'This device is offline, so your PC cannot be asked about.' : 'Your PC’s status could not be read. Trying again.'}</p>;
  }

  return (
    <>
      <p className="group-footer core-hub-pc-note" role="status">{note}</p>
      <GroupedList header="Your PC" footer={view.reported ? undefined : 'Your PC has not reported yet. Its status shows here once it does.'}>
        {view.age_ms !== null && <Rows view={view} pc={pcState(view, telemetry.at, now)} seen={heard(view.age_ms, telemetry)} />}
        <li className="row-item core-hub-switch">
          <Switch
            label="Alert me when PC Bridge disconnects"
            description="Works only while Memoria is open on screen, after Core has been opened"
            checked={alerting}
            onCheckedChange={(on) => void setAlert(on).then(setRefused)}
          />
        </li>
      </GroupedList>
      <p className="core-hub-error" role="alert">{refused}</p>
      {view.reported && <Incidents view={view} now={now} />}
    </>
  );
}
