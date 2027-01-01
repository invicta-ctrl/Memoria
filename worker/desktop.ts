// Plain-TypeScript Cloudflare Worker routes for Memoria Windows Desktop auto-updates (private R2)
// PC-ready heartbeat and live telemetry. Zero external dependencies (no Hono, no D1, run_worker_first preserved).
// Mount BEFORE the browser Origin guard in worker/index.ts because Tauri desktop and GitHub Actions
// do not send a browser Origin header.

import { EVERY_HEADER, MAX_SNAPSHOT_BYTES, readEvery, readSnapshot } from '../src/core/telemetry-types';
import { record } from './telemetry';

export interface R2ObjectMetaLike {
  key: string;
  etag?: string;
  size?: number;
  customMetadata?: Record<string, string>;
}

export interface R2ObjectBodyLike extends R2ObjectMetaLike {
  body: ReadableStream<Uint8Array> | null;
  json<T = unknown>(): Promise<T>;
}

export interface R2ListResultLike {
  objects: Array<{ key: string }>;
  truncated: boolean;
  cursor?: string;
}

/** Structural subset of Cloudflare R2Bucket so worker/desktop.ts typechecks in both worker and Vitest targets. */
export interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<R2ObjectMetaLike | null>;
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string | ReadableStream<Uint8Array> | Blob | null,
    options?: {
      httpMetadata?: { contentType?: string };
      customMetadata?: Record<string, string>;
      /** A put whose condition fails writes nothing and answers null. */
      onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string };
    },
  ): Promise<unknown>;
  list(options?: { prefix?: string; cursor?: string }): Promise<R2ListResultLike>;
  delete(keys: string | string[]): Promise<void>;
}

export interface DesktopEnv {
  MEMORIA_R2?: R2BucketLike;
  DESKTOP_PUBLISH_TOKEN?: string;
  /** A secret for the PC's telemetry alone. Shorter than 32 characters, it lets no one in. */
  ASTRAL_TELEMETRY_TOKEN?: string;
}

export interface DesktopAuth {
  isSignedIn(sessionHash: string): Promise<boolean> | boolean;
  /** A paired hub's token, which opens the heartbeat and nothing else here. */
  isHub(tokenHash: string): Promise<boolean> | boolean;
  /** Notes that a paired hub is on, and whether it says Cortex is ready. */
  hubSeen(tokenHash: string, cortexReady: boolean): Promise<void> | void;
  /** Notes that the signed-in PC app is on. */
  pcSeen(sessionHash: string): Promise<void> | void;
}

export interface DesktopReleaseManifest {
  version: string;
  buildSha: string;
  filename: string;
  objectKey: string;
  signature: string;
  notes: string;
  pub_date: string;
  sha256: string;
}

export interface DesktopPcStatus {
  connected: boolean;
  platform: string;
  appVersion: string;
  cortexReady: boolean;
  lastSeenAt: string;
}

const TARGET_RE = /^[a-z0-9-]{2,32}$/;
const ARCH_RE = /^[a-z0-9_-]{2,32}$/;
const BUILD_SHA_RE = /^[0-9a-f]{7,40}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const MAX_ACTIVATE_BYTES = 64 * 1024;
const MAX_HEARTBEAT_BYTES = 8 * 1024;
/** Several times the installer's size. */
const MAX_INSTALLER_BYTES = 64 * 1024 * 1024;
const PC_STATUS_KEY = 'desktop-state/pc-status.json';
const PC_STALE_MS = 5 * 60 * 1000;

function securityHeaders(extra: HeadersInit = {}): Headers {
  const headers = new Headers(extra);
  headers.set('Cache-Control', 'no-store, private');
  headers.set('X-Content-Type-Options', 'nosniff');
  return headers;
}

function jsonResponse(body: unknown, status = 200, extra: HeadersInit = {}): Response {
  const headers = securityHeaders(extra);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(status: number, message: string): Response {
  return jsonResponse({ message }, status);
}

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

export async function sha256Base64Url(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return base64url(new Uint8Array(digest));
}

export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time token comparison using Web Crypto SHA-256 + timingSafeEqual. */
export async function verifyPublishToken(provided: string | null, expected: string | undefined): Promise<boolean> {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const [aBuf, bBuf] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const a = new Uint8Array(aBuf);
  const b = new Uint8Array(bBuf);

  const subtleWithTse = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (left: ArrayBufferView | ArrayBuffer, right: ArrayBufferView | ArrayBuffer) => boolean;
  };
  if (typeof subtleWithTse.timingSafeEqual === 'function') {
    return subtleWithTse.timingSafeEqual(a, b);
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export function isValidTarget(value: string): boolean {
  return TARGET_RE.test(value);
}

export function isValidArch(value: string): boolean {
  return ARCH_RE.test(value);
}

export function isValidBuildSha(value: string): boolean {
  return BUILD_SHA_RE.test(value);
}

export function isValidSha256(value: string): boolean {
  return SHA256_HEX_RE.test(value);
}

export function isValidFilename(value: string): boolean {
  return FILENAME_RE.test(value) && !value.includes('..') && !value.includes('/') && !value.includes('\\');
}

export function isValidSemver(value: string): boolean {
  return SEMVER_RE.test(value);
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

function parseSemver(version: string): ParsedSemver | null {
  const match = SEMVER_RE.exec(version);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

/**
 * SemVer 2.0.0 precedence comparison.
 * Returns -1 if a < b, 0 if a == b, 1 if a > b.
 * Properly orders prereleases (e.g. 0.1.0-alpha.2 > 0.1.0-alpha.1, 0.1.0 > 0.1.0-alpha.2).
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) throw new Error('Invalid SemVer version');

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const aPre = pa.prerelease;
  const bPre = pb.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) {
      const diff = Number(ai) - Number(bi);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (aNum !== bNum) {
      return aNum ? -1 : 1;
    } else {
      return ai > bi ? 1 : -1;
    }
  }
  return 0;
}

function hasPathTraversal(rawPath: string): boolean {
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return true;
  }
  return (
    rawPath.includes('..') ||
    decoded.includes('..') ||
    rawPath.includes('\\') ||
    decoded.includes('\\') ||
    decoded.includes('\0')
  );
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+([^\s]+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

async function requireClientAuth(request: Request, auth: DesktopAuth): Promise<boolean> {
  const token = bearerToken(request);
  if (!token) return false;
  const hash = await sha256Base64Url(token);
  return Boolean(await auth.isSignedIn(hash));
}

/** The body's bytes, or null as soon as there are more than `max`, whatever length was stated or left out. */
async function readAtMost(request: Request, max: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get('Content-Length')) > max) return null;
  const reader = request.body?.getReader();
  const pieces: Uint8Array[] = [];
  let length = 0;
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    length += part.value.byteLength;
    if (length > max) {
      await reader!.cancel();
      return null;
    }
    pieces.push(part.value);
  }
  const bytes = new Uint8Array(length);
  pieces.reduce((at, piece) => {
    bytes.set(piece, at);
    return at + piece.byteLength;
  }, 0);
  return bytes;
}

async function readJsonBody(request: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  const ct = request.headers.get('Content-Type') ?? '';
  if (!ct.toLowerCase().startsWith('application/json')) return null;
  const bytes = await readAtMost(request, maxBytes);
  if (!bytes) return null;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const platformPrefix = (target: string, arch: string) => `desktop-releases/${target}-${arch}/`;
const latestManifestKey = (target: string, arch: string) => `${platformPrefix(target, arch)}latest.json`;
const releaseObjectKey = (target: string, arch: string, version: string, buildSha: string, filename: string) =>
  `${platformPrefix(target, arch)}${version}/${buildSha}/${filename}`;

async function readLatestManifest(bucket: R2BucketLike, target: string, arch: string): Promise<DesktopReleaseManifest | null> {
  const obj = await bucket.get(latestManifestKey(target, arch));
  if (!obj) return null;
  try {
    return (await obj.json()) as DesktopReleaseManifest;
  } catch {
    return null;
  }
}

export async function handleDesktopRequest(
  request: Request,
  env: DesktopEnv,
  auth: DesktopAuth,
  now: () => number = Date.now,
): Promise<Response> {
  const url = new URL(request.url);
  if (hasPathTraversal(url.pathname)) {
    return errorResponse(400, 'Invalid desktop route path.');
  }

  const segments = url.pathname.split('/').filter(Boolean);
  // Expect /api/desktop/<subroute...>
  if (segments[0] !== 'api' || segments[1] !== 'desktop') {
    return errorResponse(404, 'There is nothing here.');
  }
  const sub = segments[2];

  // 1. GET /api/desktop/update/:target/:arch/:currentVersion
  if (request.method === 'GET' && sub === 'update' && segments.length === 6) {
    if (!(await requireClientAuth(request, auth))) return errorResponse(401, 'Sign in first.');
    const [, , , target, arch, currentVersion] = segments as [string, string, string, string, string, string];
    if (!isValidTarget(target) || !isValidArch(arch) || !isValidSemver(currentVersion)) {
      return errorResponse(400, 'Invalid target, architecture, or SemVer version.');
    }
    if (!env.MEMORIA_R2) return errorResponse(503, 'Desktop release storage is not configured.');

    const latest = await readLatestManifest(env.MEMORIA_R2, target, arch);
    if (!latest || compareSemver(latest.version, currentVersion) <= 0) {
      return new Response(null, { status: 204, headers: securityHeaders() });
    }

    return jsonResponse({
      version: latest.version,
      notes: latest.notes,
      pub_date: latest.pub_date,
      url: `${url.origin}/api/desktop/download/${target}/${arch}/${latest.version}/${latest.buildSha}/${latest.filename}`,
      signature: latest.signature,
    });
  }

  // 2. GET /api/desktop/download/:target/:arch/:version/:buildSha/:filename
  if (request.method === 'GET' && sub === 'download' && segments.length === 8) {
    if (!(await requireClientAuth(request, auth))) return errorResponse(401, 'Sign in first.');
    const [, , , target, arch, version, buildSha, filename] = segments as [
      string, string, string, string, string, string, string, string,
    ];
    if (
      !isValidTarget(target) ||
      !isValidArch(arch) ||
      !isValidSemver(version) ||
      !isValidBuildSha(buildSha) ||
      !isValidFilename(filename)
    ) {
      return errorResponse(400, 'Invalid download parameters.');
    }
    if (!env.MEMORIA_R2) return errorResponse(503, 'Desktop release storage is not configured.');

    const latest = await readLatestManifest(env.MEMORIA_R2, target, arch);
    if (!latest || latest.version !== version || latest.buildSha !== buildSha || latest.filename !== filename) {
      return errorResponse(410, 'This installer release has been superseded.');
    }

    const objectKey = releaseObjectKey(target, arch, version, buildSha, filename);
    const object = await env.MEMORIA_R2.get(objectKey);
    if (!object) {
      return errorResponse(410, 'This installer release is no longer available.');
    }

    const headers = securityHeaders({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
    if (typeof object.size === 'number') headers.set('Content-Length', String(object.size));
    return new Response(object.body, { status: 200, headers });
  }

  // 3. PUT /api/desktop/publish/:target/:arch/:version/:buildSha/:filename
  if (request.method === 'PUT' && sub === 'publish' && segments.length === 8) {
    const ok = await verifyPublishToken(request.headers.get('X-Publish-Token'), env.DESKTOP_PUBLISH_TOKEN);
    if (!ok) return errorResponse(401, 'Unauthorized publish request.');

    const [, , , target, arch, version, buildSha, filename] = segments as [
      string, string, string, string, string, string, string, string,
    ];
    const expectedSha = (request.headers.get('X-Content-Sha256') ?? '').trim().toLowerCase();
    if (
      !isValidTarget(target) ||
      !isValidArch(arch) ||
      !isValidSemver(version) ||
      !isValidBuildSha(buildSha) ||
      !isValidFilename(filename) ||
      !isValidSha256(expectedSha)
    ) {
      return errorResponse(400, 'Invalid publish parameters or X-Content-Sha256 header.');
    }
    if (!env.MEMORIA_R2) return errorResponse(503, 'Desktop release storage is not configured.');

    const bytes = await readAtMost(request, MAX_INSTALLER_BYTES);
    if (!bytes) return errorResponse(413, 'That installer is too large.');
    if (bytes.byteLength === 0) return errorResponse(400, 'Installer body must not be empty.');

    const actualSha = await sha256Hex(bytes);
    if (actualSha !== expectedSha) {
      return errorResponse(400, 'Uploaded content SHA-256 does not match X-Content-Sha256.');
    }

    const objectKey = releaseObjectKey(target, arch, version, buildSha, filename);
    await env.MEMORIA_R2.put(objectKey, bytes, {
      httpMetadata: { contentType: 'application/octet-stream' },
      customMetadata: { sha256: actualSha, version, buildSha },
    });

    return jsonResponse({ ok: true, objectKey, sha256: actualSha, size: bytes.byteLength }, 201);
  }

  // 4. POST /api/desktop/publish/activate
  if (request.method === 'POST' && sub === 'publish' && segments[3] === 'activate' && segments.length === 4) {
    const ok = await verifyPublishToken(request.headers.get('X-Publish-Token'), env.DESKTOP_PUBLISH_TOKEN);
    if (!ok) return errorResponse(401, 'Unauthorized publish activation request.');
    if (!env.MEMORIA_R2) return errorResponse(503, 'Desktop release storage is not configured.');

    const body = await readJsonBody(request, MAX_ACTIVATE_BYTES);
    if (!body) return errorResponse(400, 'Invalid JSON body.');

    const target = typeof body.target === 'string' ? body.target : '';
    const arch = typeof body.arch === 'string' ? body.arch : '';
    const version = typeof body.version === 'string' ? body.version : '';
    const buildSha = typeof body.buildSha === 'string' ? body.buildSha : '';
    const filename = typeof body.filename === 'string' ? body.filename : '';
    const signature = typeof body.signature === 'string' ? body.signature.trim() : '';
    const sha256 = typeof body.sha256 === 'string' ? body.sha256.trim().toLowerCase() : '';
    const notes = typeof body.notes === 'string' ? body.notes.slice(0, 4096) : '';
    const pubDate = typeof body.pub_date === 'string' && body.pub_date.trim() ? body.pub_date.trim() : new Date(now()).toISOString();

    if (
      !isValidTarget(target) ||
      !isValidArch(arch) ||
      !isValidSemver(version) ||
      !isValidBuildSha(buildSha) ||
      !isValidFilename(filename) ||
      !signature ||
      !isValidSha256(sha256)
    ) {
      return errorResponse(400, 'Invalid activation payload.');
    }

    const objectKey = releaseObjectKey(target, arch, version, buildSha, filename);
    const head = await env.MEMORIA_R2.head(objectKey);
    if (!head) return errorResponse(404, 'Staged installer object not found.');
    if ((head.customMetadata?.sha256 ?? '').toLowerCase() !== sha256) {
      return errorResponse(400, 'Staged installer SHA-256 mismatch.');
    }

    const current = await readLatestManifest(env.MEMORIA_R2, target, arch);
    if (current && compareSemver(version, current.version) <= 0) {
      return errorResponse(409, `Version ${version} must be strictly greater than active version ${current.version}.`);
    }

    const manifest: DesktopReleaseManifest = {
      version,
      buildSha,
      filename,
      objectKey,
      signature,
      notes,
      pub_date: pubDate,
      sha256,
    };

    const latestKey = latestManifestKey(target, arch);
    await env.MEMORIA_R2.put(latestKey, JSON.stringify(manifest), {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
    });

    // Deterministically prune every other object under this platform prefix so strictly
    // 1 active installer + latest.json remain in R2.
    const prefix = platformPrefix(target, arch);
    const keep = new Set([latestKey, objectKey]);
    const toDelete: string[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = await env.MEMORIA_R2.list({ prefix, cursor });
      for (const item of page.objects) {
        if (!keep.has(item.key)) toDelete.push(item.key);
      }
      if (!page.truncated || !page.cursor) break;
      cursor = page.cursor;
    }

    if (toDelete.length > 0) {
      await env.MEMORIA_R2.delete(toDelete);
    }

    return jsonResponse({ ok: true, active: manifest, deletedCount: toDelete.length });
  }

  // 5. POST /api/desktop/heartbeat
  if (request.method === 'POST' && sub === 'heartbeat' && segments.length === 3) {
    const token = bearerToken(request);
    const hash = token ? await sha256Base64Url(token) : null;
    const hub = hash !== null && (await auth.isHub(hash));
    if (!hub && !(await requireClientAuth(request, auth))) return errorResponse(401, 'Sign in first.');
    const body = await readJsonBody(request, MAX_HEARTBEAT_BYTES);
    if (!body) return errorResponse(400, 'Invalid JSON body.');

    const platform = typeof body.platform === 'string' && body.platform.trim() ? body.platform.trim().slice(0, 32) : 'windows';
    const versioned = typeof body.appVersion === 'string' && isValidSemver(body.appVersion);
    // A hub is held to docs/sync/hub.md. The PC app's older releases are not turned away.
    if (hub && !versioned) return errorResponse(400, 'appVersion must be a version, such as 1.2.3.');
    const appVersion = versioned ? (body.appVersion as string) : '0.0.0';
    const cortexReady = hub ? body.cortexReady === true : Boolean(body.cortexReady);
    const lastSeenAt = new Date(now()).toISOString();
    const record: DesktopPcStatus = { connected: true, platform, appVersion, cortexReady, lastSeenAt };
    // A hub is counted under its own name, so that removing it takes the count with it. The PC app's status is its own.
    if (hub) {
      await auth.hubSeen(hash, cortexReady);
      return jsonResponse(record);
    }
    // Opens the phone's "Set up your PC first", also when this PC has not turned sync on.
    await auth.pcSeen(hash!);
    if (env.MEMORIA_R2) {
      await env.MEMORIA_R2.put(PC_STATUS_KEY, JSON.stringify(record), {
        httpMetadata: { contentType: 'application/json; charset=utf-8' },
      });
    }
    return jsonResponse(record);
  }

  // 6. GET /api/desktop/status
  if (request.method === 'GET' && sub === 'status' && segments.length === 3) {
    if (!(await requireClientAuth(request, auth))) return errorResponse(401, 'Sign in first.');
    if (!env.MEMORIA_R2) {
      return jsonResponse({ connected: false, stale: true, lastSeenAt: null, platform: null, appVersion: null, cortexReady: false });
    }
    const obj = await env.MEMORIA_R2.get(PC_STATUS_KEY);
    if (!obj) {
      return jsonResponse({ connected: false, stale: true, lastSeenAt: null, platform: null, appVersion: null, cortexReady: false });
    }
    const saved = (await obj.json().catch(() => null)) as DesktopPcStatus | null;
    if (!saved?.lastSeenAt) {
      return jsonResponse({ connected: false, stale: true, lastSeenAt: null, platform: null, appVersion: null, cortexReady: false });
    }
    const ageMs = now() - Date.parse(saved.lastSeenAt);
    const stale = !Number.isFinite(ageMs) || ageMs > PC_STALE_MS;
    return jsonResponse({
      connected: !stale,
      stale,
      lastSeenAt: saved.lastSeenAt,
      platform: saved.platform,
      appVersion: saved.appVersion,
      cortexReady: saved.cortexReady,
    });
  }

  // 7. POST /api/desktop/telemetry
  if (request.method === 'POST' && sub === 'telemetry' && segments.length === 3) {
    // Who asks is settled before a byte of the body is read.
    const secret = env.ASTRAL_TELEMETRY_TOKEN;
    const keyed = !!secret && secret.length >= 32 && (await verifyPublishToken(request.headers.get('X-Telemetry-Token'), secret));
    if (!keyed && !(await requireClientAuth(request, auth))) return errorResponse(401, 'Sign in first.');
    if (!env.MEMORIA_R2) return errorResponse(503, 'Telemetry storage is not configured.');

    const snapshot = readSnapshot(await readJsonBody(request, MAX_SNAPSHOT_BYTES));
    if (!snapshot) return errorResponse(400, 'That telemetry could not be read.');
    try {
      return jsonResponse({ ok: true, ...(await record(env.MEMORIA_R2, snapshot, now(), readEvery(request.headers.get(EVERY_HEADER)))) });
    } catch {
      return errorResponse(503, 'Telemetry could not be saved. Try again.');
    }
  }

  return errorResponse(404, 'There is nothing here.');
}
