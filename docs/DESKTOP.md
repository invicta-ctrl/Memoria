# Memoria Windows Desktop (Tauri v2)

Memoria's Windows desktop app wraps the existing built web core (`dist/`) in a thin Tauri v2 WebView2 shell (~10 MB) with:

- **System tray** (`Show / Hide Memoria`, live `PC: ...` connection status, `Quit Memoria`).
- **Windows Credential Manager** storage (`keyring` crate) for the Memoria session Bearer token — never `localStorage`.
- **Astral Cortex `v1.2.0` stdio IPC bridge** (`cortex ipc`, newline-delimited JSON-RPC 2.0 over child-process `stdio`, zero open localhost TCP ports).
- **Private Cloudflare R2 single-installer auto-updater** (prompt-before-download, Ed25519 signature verification, deterministic pruning to strictly 1 active `.exe` + `latest.json`).

## Architecture & First-Load Budget

All desktop code lives under `src/desktop/` and is loaded dynamically behind `isDesktopRuntime()` (`window.__TAURI_INTERNALS__`). Web and iPhone builds import `0 B` of desktop or Cortex code in their initial bundle.

## Worker Mount Snippet (`worker/index.ts`)

To avoid merge conflicts with active sync work, `worker/desktop.ts` is self-contained. Mount it in `worker/index.ts` **before** the browser `Origin` check (Tauri desktop and GitHub Actions do not send a browser `Origin` header):

```ts
import { handleDesktopRequest } from './desktop';

// Inside fetch() in worker/index.ts, before api() / Origin guard:
if (path.startsWith('/api/desktop/')) {
  return handleDesktopRequest(request, env, owner);
}
```

Add `MEMORIA_R2?: R2Bucket;` and `DESKTOP_PUBLISH_TOKEN?: string;` to `Env` in `worker/index.ts`.

## Cortex CLI Configuration

The Rust bridge resolves the Cortex CLI without hardcoded user paths:

1. Runtime path set via `cortex_set_cli_path` (validated to `.js`/`.mjs`/`.cjs`/`.exe`/`.cmd`).
2. `ASTRAL_CORTEX_CLI` environment variable.
3. `cortex` on `PATH`.

If none is found, `cortex_status` reports `{ available: false }` cleanly without crashing the app.

## Release Workflow

`.github/workflows/release-desktop.yml` runs on `workflow_dispatch` or `desktop-v*` tags:

1. Verifies `src-tauri/tauri.conf.json` version matches the tag.
2. Builds and verifies the web core (`typecheck`, `check:tokens`, `test`, `build`, `check:budget`).
3. Builds and signs the Windows NSIS `.exe` + `.sig` using `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
4. Uploads the installer to `/api/desktop/publish/windows/x86_64/<version>/<sha>/<filename>` with `X-Publish-Token` and `X-Content-Sha256`.
5. Calls `/api/desktop/publish/activate` to atomically update `desktop-releases/windows-x86_64/latest.json` and prune older installers.
