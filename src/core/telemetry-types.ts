// What the owner's PC says about itself, what the Worker answers about it, and the one strict reader of the former.
// Nothing personal belongs in it: the reader drops unknown fields and refuses text that looks like a path, an address
// or a secret. The app imports only the types, which leave no code behind.

export const SCHEMA_VERSION = '1.0.0';
/** Of the body as sent, in bytes. */
export const MAX_SNAPSHOT_BYTES = 16 * 1024;
/** A PC that has been quiet for longer counts as off, unless it says that it reports more often. */
export const PC_STALE_MS = 3 * 60_000;
/** In `X-Telemetry-Every`, a PC may say how many seconds lie between its reports. */
export const EVERY_HEADER = 'X-Telemetry-Every';
/** How long a PC may be quiet: three reports missed, and never under a minute or over the 3 minutes. */
export const quietAfter = (every_s: number | undefined): number =>
  (every_s === undefined ? PC_STALE_MS : Math.min(PC_STALE_MS, Math.max(60_000, every_s * 3000)));
/** The header as a whole number of seconds from 5 to 60; anything else counts as not said. */
export const readEvery = (header: string | null): number | undefined => {
  const every = header && /^\d{1,2}$/.test(header) ? Number(header) : 0;
  return every >= 5 && every <= 60 ? every : undefined;
};

const STATUSES = ['up', 'degraded', 'down'] as const;
const OVERALL = ['healthy', 'degraded', 'outage'] as const;
export const SERVICES = ['bridge', 'router', 'cortex', 'ingest', 'pc'] as const;
const SEVERITIES = ['warning', 'critical'] as const;
const STATES = ['open', 'recovered'] as const;

export type ServiceStatus = (typeof STATUSES)[number];
export type Overall = (typeof OVERALL)[number];
export type ServiceName = (typeof SERVICES)[number];

export interface Endpoint {
  status: ServiceStatus;
  local_ok: boolean;
  tunnel_ok: boolean | null;
  latency_ms: number | null;
  restarts_24h: number;
  last_ok_at: string | null;
  detail?: string;
}
export interface Cortex {
  status: ServiceStatus;
  chains_valid: boolean;
  engrams_total: number;
  engrams_kept: number;
  engrams_saved: number;
  reading_off: boolean;
  writing_off: boolean;
  last_verified_at: string | null;
}
export interface Ingest {
  status: ServiceStatus;
  last_run_at: string | null;
  last_exit_code: number | null;
  files_tracked: number;
  subagents_tracked: number;
  accuracy_ok: boolean;
  parse_errors_24h: number;
  by_source: Record<string, number>;
}
export interface Incident {
  id: string;
  service: ServiceName;
  severity: (typeof SEVERITIES)[number];
  state: (typeof STATES)[number];
  message: string;
  started_at: string;
  resolved_at: string | null;
}
export interface AstralTelemetrySnapshot {
  schema_version: typeof SCHEMA_VERSION;
  node: string;
  /** By the PC's own clock. Nothing is judged by it. */
  reported_at: string;
  overall: Overall;
  services: { bridge: Endpoint; router: Endpoint; cortex: Cortex; ingest: Ingest };
  incidents: Incident[];
}

/** GET /api/telemetry, for the signed-in owner. */
export interface TelemetryView {
  /** False until a PC has reported once: then nothing is wrong, there is just nothing to show. */
  reported: boolean;
  /** By the server's clock. */
  received_at: string | null;
  age_ms: number | null;
  /** How old `received_at` may get before the PC counts as off. A device keeps to it too, for an answer it still holds. */
  quiet_after_ms: number;
  pc_online: boolean;
  overall: Overall | null;
  snapshot: AstralTelemetrySnapshot | null;
  /** Newest first. */
  incidents: Incident[];
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/;
const SOURCE = /^[a-z0-9-]{1,32}$/;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/** Any one of these and the text is refused. Strict on purpose: the PC can always say it in other words. */
const PRIVATE: RegExp[] = [
  // More than one line, or control characters.
  /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/,
  // Windows and UNC paths.
  /\\|\b[a-z]:\/|%[a-z_()0-9]+%/i,
  // Unix and home paths, file addresses, and anything three folders deep.
  /(^|[\s"'`(=,;[{<|>])(\/+|~\/)[\w.~$-]|:\/(?!\/)[\w.~]|\bfile:|\$HOME\b|[\w.-]+\/[\w.-]+\/[\w.-]+\//i,
  // Email addresses, and credentials in an address.
  /[\w.+%-]@[a-z0-9[]|\/\/[^\s/]*@|[?&](token|key|secret|password|auth|sig)=/i,
  // Known kinds of keys and tokens, and a secret said outright.
  /\b(sk|rk|pk|re)[-_][\w-]{8,}|\b(gh[pousr]|github_pat|xox[abprs])[-_][\w-]{8,}|\bAKIA[0-9A-Z]{8,}|\bAIza[\w-]{20,}|\beyJ[\w-]{10,}|\bbearer\s+\S{8,}|\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S/i,
  // A long run of letters and digits together, or of all three kinds: what an unknown key looks like.
  /(?=[a-z]*\d)(?=\d*[a-z])[a-z0-9]{24,}|[a-z0-9]{40,}|(?=[\w+=-]*[a-z])(?=[\w+=-]*[A-Z])(?=[\w+=-]*\d)[\w+=-]{32,}/,
];

class Bad extends Error {}
const need = (ok: boolean): void => {
  if (!ok) throw new Bad();
};
const object = (v: unknown): Record<string, unknown> => {
  need(typeof v === 'object' && v !== null && !Array.isArray(v));
  return v as Record<string, unknown>;
};
/** UUIDs are how things are numbered, so they do not count as secrets. */
const clean = (v: string): boolean => !PRIVATE.some((pattern) => pattern.test(v.replace(UUID, 'id')));
const text = (v: unknown, max = 200, min = 1): string => {
  need(typeof v === 'string' && v.length >= min && v.length <= max && clean(v));
  return v as string;
};
const flag = (v: unknown): boolean => {
  need(typeof v === 'boolean');
  return v as boolean;
};
const count = (v: unknown, max = 1e12, min = 0): number => {
  need(Number.isInteger(v) && (v as number) >= min && (v as number) <= max);
  return v as number;
};
const one = <T extends string>(v: unknown, among: readonly T[]): T => {
  need(among.includes(v as T));
  return v as T;
};
const time = (v: unknown): string => {
  need(typeof v === 'string' && v.length <= 40 && ISO.test(v) && Number.isFinite(Date.parse(v)));
  return v as string;
};
const orNull = <T>(v: unknown, read: (v: unknown) => T): T | null => (v === null ? null : read(v));

const endpoint = (value: unknown): Endpoint => {
  const v = object(value);
  return {
    status: one(v.status, STATUSES),
    local_ok: flag(v.local_ok),
    tunnel_ok: orNull(v.tunnel_ok, flag),
    latency_ms: orNull(v.latency_ms, (n) => {
      need(typeof n === 'number' && n >= 0 && n <= 600_000);
      return n as number;
    }),
    restarts_24h: count(v.restarts_24h, 100_000),
    last_ok_at: orNull(v.last_ok_at, time),
    ...(v.detail === undefined ? {} : { detail: text(v.detail, 200, 0) }),
  };
};

const cortex = (value: unknown): Cortex => {
  const v = object(value);
  return {
    status: one(v.status, STATUSES),
    chains_valid: flag(v.chains_valid),
    engrams_total: count(v.engrams_total),
    engrams_kept: count(v.engrams_kept),
    engrams_saved: count(v.engrams_saved),
    reading_off: flag(v.reading_off),
    writing_off: flag(v.writing_off),
    last_verified_at: orNull(v.last_verified_at, time),
  };
};

const ingest = (value: unknown): Ingest => {
  const v = object(value);
  const sources = Object.entries(object(v.by_source));
  need(sources.length <= 12);
  return {
    status: one(v.status, STATUSES),
    last_run_at: orNull(v.last_run_at, time),
    // Windows exit codes can be either sign of 32 bits.
    last_exit_code: orNull(v.last_exit_code, (n) => count(n, 0xffff_ffff, -0x8000_0000)),
    files_tracked: count(v.files_tracked),
    subagents_tracked: count(v.subagents_tracked),
    accuracy_ok: flag(v.accuracy_ok),
    parse_errors_24h: count(v.parse_errors_24h),
    by_source: Object.fromEntries(sources.map(([key, n]) => {
      need(SOURCE.test(key) && clean(key));
      return [key, count(n)];
    })),
  };
};

const incident = (value: unknown): Incident => {
  const v = object(value);
  return {
    id: text(v.id, 64),
    service: one(v.service, SERVICES),
    severity: one(v.severity, SEVERITIES),
    state: one(v.state, STATES),
    message: text(v.message),
    started_at: time(v.started_at),
    resolved_at: orNull(v.resolved_at, time),
  };
};

/** A new object holding only the known fields, or null if any of them is not as it should be. */
export function readSnapshot(value: unknown): AstralTelemetrySnapshot | null {
  try {
    const v = object(value);
    const services = object(v.services);
    need(v.schema_version === SCHEMA_VERSION && Array.isArray(v.incidents) && v.incidents.length <= 20);
    return {
      schema_version: SCHEMA_VERSION,
      node: text(v.node, 32),
      reported_at: time(v.reported_at),
      overall: one(v.overall, OVERALL),
      services: { bridge: endpoint(services.bridge), router: endpoint(services.router), cortex: cortex(services.cortex), ingest: ingest(services.ingest) },
      incidents: (v.incidents as unknown[]).map(incident),
    };
  } catch (error) {
    if (error instanceof Bad) return null;
    throw error;
  }
}
