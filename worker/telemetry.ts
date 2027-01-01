// The PC's live status, kept as three small files in R2: the last snapshot, the outages the server saw, and which
// alert emails went out. A push and the timer can run at once, so every write is conditional on what was read.
// Nothing here is logged.
import { PC_STALE_MS, quietAfter, type AstralTelemetrySnapshot, type Incident, type ServiceName, type TelemetryView } from '../src/core/telemetry-types';
import type { R2BucketLike } from './desktop';
import { outageMail, recoveryMail, sendMail, type EmailEnv } from './email';

const SNAPSHOT = 'desktop-state/telemetry.json';
const INCIDENTS = 'desktop-state/telemetry-incidents.json';
const ALERTS = 'desktop-state/alert-state.json';
const KEPT = 50;
const SHOWN = 20;
export const BETWEEN_OUTAGE_MAILS = 30 * 60_000;
export const ALERTS_A_DAY = 6;
const TRIES = 3;

const NAMES: Record<ServiceName, string> = { pc: 'PC', bridge: 'PC Bridge', router: 'Skill Router', cortex: 'Memory Ledger', ingest: 'Session Sync' };
const WATCHED = ['bridge', 'router', 'cortex', 'ingest'] as const;

/** `every_s`: how often this PC says it reports. */
interface Saved { received_at: string; snapshot: AstralTelemetrySnapshot; every_s?: number }

async function read<T>(bucket: R2BucketLike, key: string): Promise<{ value: T | null; etag?: string }> {
  const object = await bucket.get(key);
  if (!object) return { value: null };
  return { value: (await object.json().catch(() => null)) as T | null, etag: object.etag };
}

/** False when the file has changed, or appeared, since it was read. */
async function write(bucket: R2BucketLike, key: string, value: unknown, etag: string | undefined): Promise<boolean> {
  const put = await bucket.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
    onlyIf: etag === undefined ? { etagDoesNotMatch: '*' } : { etagMatches: etag },
  });
  return put !== null;
}

/** Reads, changes and writes, again if someone else wrote in between. `change` answers null for nothing to write. */
async function update<T>(bucket: R2BucketLike, key: string, change: (old: T | null) => T | null | Promise<T | null>): Promise<void> {
  for (let tries = 0; tries < 3; tries += 1) {
    const { value, etag } = await read<T>(bucket, key);
    const next = await change(value);
    if (next === null || (await write(bucket, key, next, etag))) return;
  }
  throw new Error('telemetry state is busy');
}

/**
 * Makes the outage log agree with the newest saved snapshot, which is read here, after the log: so a push and the
 * timer, in any order, cannot leave an older view behind. `quietSince`: the PC was silent from then until that push.
 */
export async function reconcile(bucket: R2BucketLike, now: number, quietSince?: string): Promise<void> {
  await update<Incident[]>(bucket, INCIDENTS, async (old) => {
    const { value: latest } = await read<Saved>(bucket, SNAPSHOT);
    if (!latest) return null;
    let list = old ?? [];
    let changed = false;
    const open = (service: ServiceName, since: string) => {
      const id = `${service}-${Date.parse(since)}`;
      if (list.some((i) => i.service === service && (i.state === 'open' || i.id === id))) return;
      const message = service === 'pc' ? 'PC has stopped reporting' : `${NAMES[service]} is down`;
      list = [{ id, service, severity: service === 'pc' || service === 'bridge' ? 'critical' : 'warning', state: 'open', message, started_at: since, resolved_at: null }, ...list];
      changed = true;
    };
    const close = (service: ServiceName, at: string) => {
      list = list.map((i) => {
        if (i.service !== service || i.state !== 'open') return i;
        changed = true;
        return { ...i, state: 'recovered', resolved_at: at };
      });
    };
    if (quietSince) open('pc', quietSince);
    if (now - Date.parse(latest.received_at) > PC_STALE_MS) open('pc', latest.received_at);
    else {
      close('pc', latest.received_at);
      for (const service of WATCHED) {
        if (latest.snapshot.services[service].status === 'down') open(service, latest.received_at);
        else close(service, latest.received_at);
      }
    }
    return changed ? list.slice(0, KEPT) : null;
  });
}

/** Saves a push. The server's clock alone says when it came. */
export async function record(bucket: R2BucketLike, snapshot: AstralTelemetrySnapshot, now: number, every_s?: number): Promise<{ received_at: string; state_changed: boolean }> {
  const received_at = new Date(now).toISOString();
  let previous: Saved | null = null;
  await update<Saved>(bucket, SNAPSHOT, (old) => {
    previous = old;
    // A push that arrived later is already saved.
    return old && Date.parse(old.received_at) > now ? null : { received_at, snapshot, ...(every_s === undefined ? {} : { every_s }) };
  });
  const before = previous as Saved | null;
  const quietSince = before && now - Date.parse(before.received_at) > PC_STALE_MS ? before.received_at : undefined;
  await reconcile(bucket, now, quietSince);
  const state_changed = !before || !!quietSince || before.snapshot.overall !== snapshot.overall
    || WATCHED.some((service) => before.snapshot.services[service].status !== snapshot.services[service].status);
  return { received_at, state_changed };
}

/**
 * What the owner sees. Whether the PC is on is judged here, by the server's clock, and sooner than in the outage log
 * and the emails: those keep to 3 minutes, so that a short gap in the connection fills neither. Writes nothing.
 */
export async function view(bucket: R2BucketLike, now: number): Promise<TelemetryView> {
  const [{ value: saved }, { value: log }] = await Promise.all([read<Saved>(bucket, SNAPSHOT), read<Incident[]>(bucket, INCIDENTS)]);
  if (!saved) return { reported: false, received_at: null, age_ms: null, quiet_after_ms: PC_STALE_MS, pc_online: false, overall: null, snapshot: null, incidents: [] };
  const { received_at, snapshot } = saved;
  const age_ms = Math.max(0, now - Date.parse(received_at));
  const quiet_after_ms = quietAfter(saved.every_s);
  const pc_online = age_ms <= quiet_after_ms;
  const seen = log ?? [];
  // What the PC itself noted, unless the server has the same outage already.
  const own = snapshot.incidents.filter((theirs) => !seen.some((ours) => ours.service === theirs.service
    && Date.parse(theirs.started_at) <= Date.parse(ours.resolved_at ?? received_at) + PC_STALE_MS
    && Date.parse(theirs.resolved_at ?? received_at) >= Date.parse(ours.started_at) - PC_STALE_MS));
  if (!pc_online && !seen.some((i) => i.service === 'pc' && i.state === 'open')) {
    seen.unshift({ id: `pc-${Date.parse(received_at)}`, service: 'pc', severity: 'critical', state: 'open', message: 'PC has stopped reporting', started_at: received_at, resolved_at: null });
  }
  const { services } = snapshot;
  return {
    reported: true,
    received_at,
    age_ms,
    quiet_after_ms,
    pc_online,
    overall: pc_online ? snapshot.overall : 'outage',
    snapshot: pc_online ? snapshot : { ...snapshot, overall: 'outage', services: { ...services, bridge: { ...services.bridge, status: 'down' }, router: { ...services.router, status: 'down' } } },
    incidents: [...seen, ...own].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at)).slice(0, SHOWN),
  };
}

export interface AlertEnv extends EmailEnv {
  MEMORIA_R2?: R2BucketLike;
  /** A secret: where the owner wants to hear of an outage. */
  MEMORIA_ALERT_EMAIL?: string;
}

interface AlertState {
  /**
   * The outage going on now. `failed` is tried again, three times in all. `trying` also stands for a run that was cut
   * off while sending, which nobody knows the end of: that one is never tried again. `clear` and `clears` say the same
   * of the all-clear, which is owed once the outage email went.
   */
  outage: { mail: 'none' | 'trying' | 'sent' | 'failed'; tries: number; clear?: 'trying' | 'failed'; clears?: number } | null;
  lastOutageMail: number;
  day: string;
  sent: number;
}

/**
 * The dead man's switch, run by the timer. `spend` counts one email against the cap the codes share, and says no
 * when there is no room for it. Each email is written down before it is sent. One of the day's alerts is always kept
 * for the all-clear.
 */
export async function watch(env: AlertEnv, spend: (allClear: boolean) => Promise<boolean>, now: number = Date.now()): Promise<void> {
  const bucket = env.MEMORIA_R2;
  if (!bucket) return;
  await reconcile(bucket, now);
  const { value: saved } = await read<Saved>(bucket, SNAPSHOT);
  if (!saved) return;
  const silent = now - Date.parse(saved.received_at) > PC_STALE_MS;
  const down = silent || saved.snapshot.services.bridge.status === 'down';

  const held = await read<AlertState>(bucket, ALERTS);
  const day = new Date(now).toISOString().slice(0, 10);
  const state: AlertState = { outage: null, lastOutageMail: 0, ...held.value, day, sent: held.value?.day === day ? held.value.sent : 0 };
  // A run was cut off while sending the all-clear: that outage is over, and the email is not sent again.
  if (state.outage?.clear === 'trying') state.outage = null;
  const { MEMORIA_ALERT_EMAIL: to } = env;
  const mailOn = !!env.RESEND_API_KEY && !!env.MEMORIA_EMAIL_FROM && !!to && env.MEMORIA_EMAIL_MODE !== 'mock';

  if (down) {
    const outage = state.outage ?? { mail: 'none' as const, tries: 0 };
    // The 30 minutes are between outages; another try for the same one comes with the next run.
    const due = outage.mail === 'none' ? now - state.lastOutageMail >= BETWEEN_OUTAGE_MAILS : outage.mail === 'failed' && outage.tries < TRIES;
    if (due && mailOn && state.sent < ALERTS_A_DAY - 1 && (await spend(false))) {
      const trying: AlertState = { ...state, outage: { mail: 'trying', tries: outage.tries + 1 }, lastOutageMail: now, sent: state.sent + 1 };
      // Someone else has written it down, so the email is theirs.
      if (!(await write(bucket, ALERTS, trying, held.etag))) return;
      const sent = await sendMail(env, to!, outageMail(silent, new Date(now)));
      await update<AlertState>(bucket, ALERTS, (old) => (old?.outage ? { ...old, outage: { ...old.outage, mail: sent ? 'sent' : 'failed' } } : null));
    } else if (!state.outage) await write(bucket, ALERTS, { ...state, outage }, held.etag);
  } else if (state.outage) {
    if (state.outage.mail !== 'sent' || !mailOn) {
      await write(bucket, ALERTS, { ...state, outage: null }, held.etag);
      return;
    }
    // With no room for it, the outage stays on file and a later run sends the all-clear.
    if (state.sent >= ALERTS_A_DAY || !(await spend(true))) return;
    const clears = (state.outage.clears ?? 0) + 1;
    if (!(await write(bucket, ALERTS, { ...state, outage: { ...state.outage, clear: 'trying', clears }, sent: state.sent + 1 }, held.etag))) return;
    const sent = await sendMail(env, to!, recoveryMail(new Date(now)));
    await update<AlertState>(bucket, ALERTS, (old) => (old?.outage ? { ...old, outage: sent || clears >= TRIES ? null : { ...old.outage, clear: 'failed' } } : null));
  }
}

/** GET /api/telemetry, after the Worker has said whether the owner is signed in. */
export async function serveTelemetry(request: Request, bucket: R2BucketLike | undefined, signedIn: boolean, now: number = Date.now()): Promise<Response> {
  const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' } });
  if (!signedIn) return answer({ message: 'Sign in first.' }, 401);
  if (request.method !== 'GET') return answer({ message: 'That is not allowed.' }, 405);
  if (!bucket) return answer({ message: 'Telemetry storage is not configured.' }, 503);
  try {
    return answer(await view(bucket, now));
  } catch {
    return answer({ message: 'Telemetry could not be read. Try again.' }, 503);
  }
}
