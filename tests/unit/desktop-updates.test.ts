import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  compareSemver,
  handleDesktopRequest,
  sha256Base64Url,
  sha256Hex,
  type DesktopAuth,
  type DesktopEnv,
  type R2BucketLike,
  type R2ObjectBodyLike,
  type R2ObjectMetaLike,
} from '../../worker/desktop';
import {
  CORTEX_IPC_VERSION,
  createCortexClient,
  type CortexTransport,
  type JsonRpcRequest,
  type SpineSnapshotResponse,
} from '../../src/desktop/cortex-client';
import { createDesktopUpdater, type UpdateHandle } from '../../src/desktop/updater';
import { sendPcHeartbeat } from '../../src/desktop/pc-heartbeat';

interface StoredObject {
  bytes: Uint8Array;
  customMetadata?: Record<string, string>;
}

function createMemoryR2(): R2BucketLike & { keys(): string[] } {
  const store = new Map<string, StoredObject>();

  return {
    keys: () => [...store.keys()].sort(),
    async get(key: string): Promise<R2ObjectBodyLike | null> {
      const item = store.get(key);
      if (!item) return null;
      const bytes = item.bytes;
      return {
        key,
        size: bytes.byteLength,
        customMetadata: item.customMetadata,
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(bytes);
            controller.close();
          },
        }),
        async json<T>() {
          return JSON.parse(new TextDecoder().decode(bytes)) as T;
        },
      };
    },
    async head(key: string): Promise<R2ObjectMetaLike | null> {
      const item = store.get(key);
      if (!item) return null;
      return { key, size: item.bytes.byteLength, customMetadata: item.customMetadata };
    },
    async put(key, value, options) {
      let bytes: Uint8Array;
      if (typeof value === 'string') bytes = new TextEncoder().encode(value);
      else if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
      else if (ArrayBuffer.isView(value)) bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      else bytes = new Uint8Array();
      store.set(key, { bytes, customMetadata: options?.customMetadata });
      return null;
    },
    async list(options) {
      const prefix = options?.prefix ?? '';
      const objects = [...store.keys()]
        .filter((k) => k.startsWith(prefix))
        .sort()
        .map((key) => ({ key }));
      return { objects, truncated: false };
    },
    async delete(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) store.delete(k);
    },
  };
}

const VALID_SESSION_TOKEN = 'valid-session-token-for-unit-tests';
const PUBLISH_TOKEN = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

async function createAuth(): Promise<DesktopAuth> {
  const validHash = await sha256Base64Url(VALID_SESSION_TOKEN);
  return {
    isSignedIn: (hash) => hash === validHash,
    pcSeen: () => {},
    isHub: () => false,
    hubSeen: () => {},
  };
}

function assertSecurityHeaders(res: Response) {
  expect(res.headers.get('Cache-Control')).toBe('no-store, private');
  expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
}

describe('worker/desktop.ts', () => {
  it('orders SemVer including prereleases correctly', () => {
    expect(compareSemver('0.1.0-alpha.2', '0.1.0-alpha.1')).toBe(1);
    expect(compareSemver('0.1.0-alpha.1', '0.1.0-alpha.2')).toBe(-1);
    expect(compareSemver('0.1.0-alpha.10', '0.1.0-alpha.2')).toBe(1);
    expect(compareSemver('0.1.0', '0.1.0-alpha.2')).toBe(1);
    expect(compareSemver('0.1.0', '0.1.0')).toBe(0);
    expect(compareSemver('0.2.0', '0.1.9')).toBe(1);
  });

  it('rejects unauthenticated requests with 401 and security headers', async () => {
    const auth = await createAuth();
    const env: DesktopEnv = { MEMORIA_R2: createMemoryR2(), DESKTOP_PUBLISH_TOKEN: PUBLISH_TOKEN };

    const routes = [
      new Request('https://memoria.example/api/desktop/update/windows/x86_64/0.1.0'),
      new Request('https://memoria.example/api/desktop/download/windows/x86_64/0.1.0/abcdef1/Memoria.exe'),
      new Request('https://memoria.example/api/desktop/publish/windows/x86_64/0.1.0/abcdef1/Memoria.exe', { method: 'PUT' }),
      new Request('https://memoria.example/api/desktop/publish/activate', { method: 'POST' }),
      new Request('https://memoria.example/api/desktop/heartbeat', { method: 'POST' }),
      new Request('https://memoria.example/api/desktop/status'),
    ];

    for (const req of routes) {
      const res = await handleDesktopRequest(req, env, auth);
      expect(res.status).toBe(401);
      assertSecurityHeaders(res);
    }
  });

  it('rejects path traversal, invalid SemVer, and invalid SHA-256 with 400', async () => {
    const auth = await createAuth();
    const env: DesktopEnv = { MEMORIA_R2: createMemoryR2(), DESKTOP_PUBLISH_TOKEN: PUBLISH_TOKEN };

    const traversal = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/download/windows/x86_64/0.1.0/abcdef1/..%2fsecret.exe', {
        headers: { Authorization: `Bearer ${VALID_SESSION_TOKEN}` },
      }),
      env,
      auth,
    );
    expect(traversal.status).toBe(400);
    assertSecurityHeaders(traversal);

    const badSemver = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/update/windows/x86_64/v0.1', {
        headers: { Authorization: `Bearer ${VALID_SESSION_TOKEN}` },
      }),
      env,
      auth,
    );
    expect(badSemver.status).toBe(400);

    const badSha = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/publish/windows/x86_64/0.1.0/abcdef1/Memoria.exe', {
        method: 'PUT',
        headers: {
          'X-Publish-Token': PUBLISH_TOKEN,
          'X-Content-Sha256': 'not-a-sha256',
        },
        body: new Uint8Array([1, 2, 3]),
      }),
      env,
      auth,
    );
    expect(badSha.status).toBe(400);

    const mismatchedSha = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/publish/windows/x86_64/0.1.0/abcdef1/Memoria.exe', {
        method: 'PUT',
        headers: {
          'X-Publish-Token': PUBLISH_TOKEN,
          'X-Content-Sha256': '0'.repeat(64),
        },
        body: new Uint8Array([1, 2, 3]),
      }),
      env,
      auth,
    );
    expect(mismatchedSha.status).toBe(400);
  });

  it('publishes, activates, prunes older installers, refuses 409 downgrades, and returns 410 for superseded builds', async () => {
    const auth = await createAuth();
    const bucket = createMemoryR2();
    const env: DesktopEnv = { MEMORIA_R2: bucket, DESKTOP_PUBLISH_TOKEN: PUBLISH_TOKEN };

    async function publishAndActivate(version: string, buildSha: string, filename: string, bytes: Uint8Array<ArrayBuffer>) {
      const sha = await sha256Hex(bytes);
      const putRes = await handleDesktopRequest(
        new Request(`https://memoria.example/api/desktop/publish/windows/x86_64/${version}/${buildSha}/${filename}`, {
          method: 'PUT',
          headers: {
            'X-Publish-Token': PUBLISH_TOKEN,
            'X-Content-Sha256': sha,
          },
          body: bytes,
        }),
        env,
        auth,
      );
      expect(putRes.status).toBe(201);
      assertSecurityHeaders(putRes);

      return handleDesktopRequest(
        new Request('https://memoria.example/api/desktop/publish/activate', {
          method: 'POST',
          headers: {
            'X-Publish-Token': PUBLISH_TOKEN,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            target: 'windows',
            arch: 'x86_64',
            version,
            buildSha,
            filename,
            signature: `sig-for-${version}`,
            notes: `Release ${version}`,
            sha256: sha,
          }),
        }),
        env,
        auth,
      );
    }

    // 1. Activate 0.1.0-alpha.1
    const act1 = await publishAndActivate('0.1.0-alpha.1', 'aaaaaaa', 'Memoria_0.1.0-alpha.1.exe', new Uint8Array([1, 2, 3, 4]));
    expect(act1.status).toBe(200);
    expect(((await act1.json()) as { deletedCount: number }).deletedCount).toBe(0);

    // 2. Refuse duplicate 0.1.0-alpha.1 with 409
    const dup = await publishAndActivate('0.1.0-alpha.1', 'bbbbbbb', 'Memoria_0.1.0-alpha.1.exe', new Uint8Array([9, 9]));
    expect(dup.status).toBe(409);

    // 3. Activate 0.1.0-alpha.2 (prerelease upgrade) and verify older builds are pruned
    const act2 = await publishAndActivate('0.1.0-alpha.2', 'ccccccc', 'Memoria_0.1.0-alpha.2.exe', new Uint8Array([5, 6, 7, 8]));
    expect(act2.status).toBe(200);
    const act2Body = (await act2.json()) as { deletedCount: number };
    expect(act2Body.deletedCount).toBe(2);
    expect(bucket.keys()).toEqual([
      'desktop-releases/windows-x86_64/0.1.0-alpha.2/ccccccc/Memoria_0.1.0-alpha.2.exe',
      'desktop-releases/windows-x86_64/latest.json',
    ]);

    // 4. Refuse downgrade 0.1.0-alpha.1 with 409
    const downgrade = await publishAndActivate('0.1.0-alpha.1', 'ddddddd', 'Memoria_0.1.0-alpha.1.exe', new Uint8Array([1]));
    expect(downgrade.status).toBe(409);

    // 5. Update check from 0.1.0-alpha.1 -> 200 Tauri JSON
    const updateAvail = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/update/windows/x86_64/0.1.0-alpha.1', {
        headers: { Authorization: `Bearer ${VALID_SESSION_TOKEN}` },
      }),
      env,
      auth,
    );
    expect(updateAvail.status).toBe(200);
    assertSecurityHeaders(updateAvail);
    const updateJson = (await updateAvail.json()) as { version: string; url: string; signature: string };
    expect(updateJson.version).toBe('0.1.0-alpha.2');
    expect(updateJson.signature).toBe('sig-for-0.1.0-alpha.2');
    expect(updateJson.url).toBe('https://memoria.example/api/desktop/download/windows/x86_64/0.1.0-alpha.2/ccccccc/Memoria_0.1.0-alpha.2.exe');

    // 6. Update check from current 0.1.0-alpha.2 -> 204
    const updateCurrent = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/update/windows/x86_64/0.1.0-alpha.2', {
        headers: { Authorization: `Bearer ${VALID_SESSION_TOKEN}` },
      }),
      env,
      auth,
    );
    expect(updateCurrent.status).toBe(204);
    assertSecurityHeaders(updateCurrent);

    // 7. Download active release -> 200 binary stream
    const activeDl = await handleDesktopRequest(
      new Request(updateJson.url, { headers: { Authorization: `Bearer ${VALID_SESSION_TOKEN}` } }),
      env,
      auth,
    );
    expect(activeDl.status).toBe(200);
    assertSecurityHeaders(activeDl);
    expect(new Uint8Array(await activeDl.arrayBuffer())).toEqual(new Uint8Array([5, 6, 7, 8]));

    // 8. Download superseded release -> 410 Gone
    const supersededDl = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/download/windows/x86_64/0.1.0-alpha.1/aaaaaaa/Memoria_0.1.0-alpha.1.exe', {
        headers: { Authorization: `Bearer ${VALID_SESSION_TOKEN}` },
      }),
      env,
      auth,
    );
    expect(supersededDl.status).toBe(410);
    assertSecurityHeaders(supersededDl);
  });

  it('returns 503 when MEMORIA_R2 is unbound and tracks PC heartbeat/status', async () => {
    const auth = await createAuth();
    const res503 = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/update/windows/x86_64/0.1.0', {
        headers: { Authorization: `Bearer ${VALID_SESSION_TOKEN}` },
      }),
      {},
      auth,
    );
    expect(res503.status).toBe(503);

    const bucket = createMemoryR2();
    let clock = Date.parse('2026-12-27T12:00:00Z');
    const hb = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/heartbeat', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${VALID_SESSION_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ platform: 'windows', appVersion: '0.1.0', cortexReady: true }),
      }),
      { MEMORIA_R2: bucket },
      auth,
      () => clock,
    );
    expect(hb.status).toBe(200);

    const fresh = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/status', {
        headers: { Authorization: `Bearer ${VALID_SESSION_TOKEN}` },
      }),
      { MEMORIA_R2: bucket },
      auth,
      () => clock + 30_000,
    );
    expect(fresh.status).toBe(200);
    expect(((await fresh.json()) as { connected: boolean; cortexReady: boolean }).connected).toBe(true);

    clock += 6 * 60_000;
    const stale = await handleDesktopRequest(
      new Request('https://memoria.example/api/desktop/status', {
        headers: { Authorization: `Bearer ${VALID_SESSION_TOKEN}` },
      }),
      { MEMORIA_R2: bucket },
      auth,
      () => clock,
    );
    expect(((await stale.json()) as { connected: boolean; stale: boolean }).connected).toBe(false);
  });
});

describe('src/desktop/cortex-client.ts (Cortex v1.2.0 contract)', () => {
  it('enforces v1.2.0 IPC schemas, owner-only proposal approve/reject, and SpineSnapshotResponse', async () => {
    const sent: JsonRpcRequest[] = [];
    const sampleSnapshot: SpineSnapshotResponse = {
      schema_version: CORTEX_IPC_VERSION,
      shelf: 'kept',
      generated_at: '2026-12-27T12:00:00Z',
      nodes: [
        {
          engram_id: 'eng_01ARZ3NDEKTSV4RRFFQ69G5FAV',
          title: 'Architecture decision',
          author_role: 'self',
          created_at: '2026-12-27T11:00:00Z',
          project_slug: 'memoria',
          spine_order: 0,
          branch_depth: 0,
        },
      ],
      edges: [],
      total_nodes: 1,
      truncated: false,
    };

    const transport: CortexTransport = {
      status: async () => ({ available: true, running: true, cliName: 'cortex.exe' }),
      chooseCli: async () => ({ available: true, running: false, cliName: 'cortex.exe' }),
      async send<T>(request: JsonRpcRequest) {
        sent.push(request);
        if (request.method === 'spine_snapshot') {
          return { jsonrpc: '2.0', id: request.id, result: sampleSnapshot as unknown as T };
        }
        if (request.method === 'toggle_reading_off') {
          return {
            jsonrpc: '2.0',
            id: request.id,
            result: {
              reading_off: Boolean(request.params.reading_off),
              writing_off: Boolean(request.params.writing_off),
            } as unknown as T,
          };
        }
        return { jsonrpc: '2.0', id: request.id, result: { acknowledged: true } as unknown as T };
      },
    };

    const client = createCortexClient(transport);

    await expect(client.proposalApprove({ proposal_id: 'bad-id' })).rejects.toThrow(/Invalid proposal_id/);
    await expect(client.proposalReject({ proposal_id: 'bad-id' })).rejects.toThrow(/Invalid proposal_id/);

    const validProp = 'prop_01ARZ3NDEKTSV4RRFFQ69G5FAV';
    await client.proposalApprove({ proposal_id: validProp, note: 'Looks good' });
    await client.proposalReject({ proposal_id: validProp, reason: 'Outdated' });
    expect(sent.map((r) => r.method)).toEqual(['proposal_approve', 'proposal_reject']);

    const snap = await client.spineSnapshot({ shelf: 'kept', limit: 50 });
    expect(snap.schema_version).toBe('1.2.0');
    expect(snap.total_nodes).toBe(1);
    expect(snap.truncated).toBe(false);

    await client.focusNode({ engram_id: 'eng_01ARZ3NDEKTSV4RRFFQ69G5FAV', animate: true });
    await client.highlightPath({ engram_ids: ['eng_01ARZ3NDEKTSV4RRFFQ69G5FAV'], relation: 'provenance' });
    await client.filterAuthor({ author_roles: ['self', 'ai'] });
    const ks = await client.setReadingOff(true);
    expect(ks.reading_off).toBe(true);

    // Rejects mismatched schema_version fail-closed
    const badClient = createCortexClient({
      ...transport,
      async send<T>(request: JsonRpcRequest) {
        return { jsonrpc: '2.0', id: request.id, result: { ...sampleSnapshot, schema_version: '1.1.0' } as unknown as T };
      },
    });
    await expect(badClient.spineSnapshot()).rejects.toThrow(/Unsupported SpineSnapshotResponse/);
  });
});

describe('src/desktop/updater.ts & pc-heartbeat.ts', () => {
  it('prompts before download, defers via Later calling close(), and recovers from 410 Gone', async () => {
    const closeV1 = vi.fn(async () => undefined);
    const closeV2 = vi.fn(async () => undefined);

    const handleV1: UpdateHandle = {
      version: '0.2.0',
      body: 'First release',
      async downloadAndInstall() {
        throw new Error('HTTP 410 Gone: superseded');
      },
      close: closeV1,
    };

    const handleV2: UpdateHandle = {
      version: '0.3.0',
      body: 'Newer release',
      async downloadAndInstall(onEvent) {
        onEvent?.({ event: 'Started', data: { contentLength: 100 } });
        onEvent?.({ event: 'Progress', data: { chunkLength: 50 } });
        onEvent?.({ event: 'Finished' });
      },
      close: closeV2,
    };

    let checkCount = 0;
    const updater = createDesktopUpdater({
      isOnline: () => true,
      checkForUpdate: async () => {
        checkCount += 1;
        return checkCount <= 2 ? handleV1 : handleV2;
      },
    });

    // Silent check finds v1 without downloading
    const s1 = await updater.checkSilently();
    expect(s1.status).toBe('available');
    expect(s1.version).toBe('0.2.0');

    // Defer via Later closes handle and skips re-prompting for same version
    await updater.deferUpdate();
    expect(closeV1).toHaveBeenCalledTimes(1);
    expect(updater.getState().status).toBe('idle');

    // Force check surfaces v1 again, then 410 Gone closes stale handle and auto-fetches v2
    await updater.checkSilently(true);
    await updater.downloadAndInstall();
    expect(updater.getState().status).toBe('available');
    expect(updater.getState().version).toBe('0.3.0');

    // Installing v2 succeeds
    await updater.downloadAndInstall();
    expect(updater.getState().status).toBe('installing');
    expect(updater.getState().progressPercent).toBe(100);
  });

  it('shows nothing downloading until it has begun, and a No in the Windows box leaves the offer', async () => {
    let answer = (_: unknown) => {};
    const downloadAndInstall = vi.fn(() => new Promise<void>((_, reject) => { answer = reject; }));
    const updater = createDesktopUpdater({ isOnline: () => true, checkForUpdate: async () => ({ version: '0.2.0', downloadAndInstall, close: async () => {} }) });
    await updater.checkSilently();

    const asked = updater.downloadAndInstall();
    // Rust is asking: a second press asks nothing again.
    await updater.downloadAndInstall();
    expect(updater.getState().status).toBe('available');
    expect(downloadAndInstall).toHaveBeenCalledTimes(1);
    answer('CANCELLED');
    await asked;
    expect(updater.getState()).toMatchObject({ status: 'available', version: '0.2.0', errorMessage: null });
  });

  it('says in the person’s words why the box did not open', async () => {
    const why = 'Another question has just closed. Wait a moment, then try again.';
    // Tauri rejects with the plain string Rust gave.
    const updater = createDesktopUpdater({ isOnline: () => true, checkForUpdate: async () => ({ version: '0.2.0', downloadAndInstall: () => Promise.reject(why), close: async () => {} }) });
    await updater.checkSilently();
    await updater.downloadAndInstall();
    expect(updater.getState()).toMatchObject({ status: 'error', errorMessage: why });
  });

  it('sends the PC heartbeat with no token of its own and updates the tray', async () => {
    const trayUpdates: string[] = [];
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ lastSeenAt: '2026-12-27T12:00:00Z' }), { status: 200 }));

    const result = await sendPcHeartbeat({
      appVersion: '0.1.0',
      cortexAvailable: async () => true,
      fetchImpl: fetchMock as unknown as typeof fetch,
      onTrayStatus: (label) => {
        trayUpdates.push(label);
      },
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe('connected');
    expect(trayUpdates).toEqual(['PC: Connected (Cortex ready)']);
    // Rust adds the token on the way out.
    expect(fetchMock.mock.calls[0]).toEqual(['/api/desktop/heartbeat', expect.objectContaining({ headers: { 'Content-Type': 'application/json' } })]);
  });
});

describe('an uploaded installer', () => {
  it('is cut off at the largest size while it is read, when no length is stated', async () => {
    const env: DesktopEnv = { MEMORIA_R2: createMemoryR2(), DESKTOP_PUBLISH_TOKEN: 'made-up-publish-token' };
    let sent = 0;
    const piece = new Uint8Array(1024 * 1024);
    // Endless: only a reader that stops by itself ever finishes.
    const body = new ReadableStream<Uint8Array>({ pull(controller) { sent += 1; controller.enqueue(piece); if (sent > 200) controller.close(); } });
    const request = new Request('https://memoria.example/api/desktop/publish/windows/x86_64/0.1.0/abcdef0/Memoria.exe', {
      method: 'PUT',
      headers: { 'X-Publish-Token': 'made-up-publish-token', 'X-Content-Sha256': 'a'.repeat(64) },
      body,
      duplex: 'half',
    } as RequestInit);
    expect((await handleDesktopRequest(request, env, await createAuth())).status).toBe(413);
    expect(sent).toBeLessThan(80);
  });

  it('has a largest size, told apart before it is read', async () => {
    const env: DesktopEnv = { MEMORIA_R2: createMemoryR2(), DESKTOP_PUBLISH_TOKEN: 'made-up-publish-token' };
    const res = await handleDesktopRequest(
      new Request(`https://memoria.example/api/desktop/publish/windows/x86_64/0.1.0/abcdef0/Memoria.exe`, {
        method: 'PUT',
        headers: { 'X-Publish-Token': 'made-up-publish-token', 'X-Content-Sha256': 'a'.repeat(64), 'Content-Length': String(65 * 1024 * 1024) },
        body: 'x',
      }),
      env,
      await createAuth(),
    );
    expect(res.status).toBe(413);
  });
});

describe('a JSON body with no stated length', () => {
  it('is left unread past its limit', async () => {
    const env: DesktopEnv = { MEMORIA_R2: createMemoryR2(), DESKTOP_PUBLISH_TOKEN: 'made-up-publish-token' };
    let sent = 0;
    const piece = new Uint8Array(16 * 1024).fill(32);
    // Ends only after far more than the limit, so that a reader that takes it all shows it.
    const body = new ReadableStream<Uint8Array>({ pull(controller) { sent += 1; controller.enqueue(piece); if (sent > 200) controller.close(); } });
    const request = new Request('https://memoria.example/api/desktop/publish/activate', {
      method: 'POST',
      headers: { 'X-Publish-Token': 'made-up-publish-token', 'Content-Type': 'application/json' },
      body,
      duplex: 'half',
    } as RequestInit);
    expect((await handleDesktopRequest(request, env, await createAuth())).status).toBe(400);
    expect(sent).toBeLessThan(20);
  });
});

describe('installing from the page', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('names the version the banner showed, so that no other is installed', async () => {
    const invoke = vi.fn(async (command: string) => (command === 'update_check' ? { version: '0.3.0', body: null } : null));
    vi.stubGlobal('window', { __TAURI_INTERNALS__: { invoke, transformCallback: () => 7 } });
    const updater = createDesktopUpdater({ isOnline: () => true });
    await updater.checkSilently();
    await updater.downloadAndInstall();
    expect(invoke).toHaveBeenLastCalledWith('update_install', { version: '0.3.0', onEvent: '__CHANNEL__:7' });
  });
});
