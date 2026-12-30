# Memoria Windows desktop (Tauri v2)

The desktop app is the built web app (`dist/`, inside the installer) in a WebView2 window, with a tray icon, a sign-in kept in Windows Credential Manager, a bridge to Astral Cortex and a signed updater. Its own code is `src-tauri/` and `src/desktop/`. The web build holds none of it.

## Window, tray and quick capture

- **Tray:** Show / Hide (also a left click), Monitor mode, Quick capture key, Quit, and a line saying how the PC stands. Closing the window ends the app.
- **Monitor mode** (tray): Pulse, full screen, without the window's frame or the app's navigation. Esc, the button at the top right and the tray leave it; an open sheet takes Esc first.
- **Quick capture:** Ctrl+Alt+Shift+M from any program shows the window and opens Add. The tray offers Ctrl+Alt+Space, Ctrl+Shift+Space or off instead. The pick is kept in the app's config folder. When another program holds the key, the tray says so and everything else works.
- **Drawing while hidden:** before the window goes to the tray the page is told, and calls `setAppShown(false)` (`src/core/frames.ts`). Only loops made with `createLoop()` stop for it.

Rust tells the page these things as events of the page's own (`src-tauri/src/shell.rs`, `src/desktop/shell.ts`).

## How it reaches the server

The app's page runs at `http://tauri.localhost` and the server sends no CORS headers, so the page cannot call it. `src-tauri/src/bridge.js`, which runs before the page's own scripts, hands every request for `/api/…` to Rust (`net.rs`). Rust:

- sends it to the one address compiled into the build (`SERVER` in `net.rs`), over HTTPS, with `X-Memoria-Client: desktop` and no Cookie or Origin;
- lets the page set only `Content-Type` and `X-Audio-Seconds`, allows only paths under `/api/`, follows no redirect, and limits size (12 MB out, 16 MB back) and time (120 s);
- adds `Authorization: Bearer` from Credential Manager, takes the token out of the sign-in answer before the page sees it, and deletes it on sign-out or when the server says the session is over.

There is no live connection: sync looks every 30 seconds, and about 0.3 s after a change made on this PC. There is no service worker. With no token the app opens on the sign-in page. It counts as a PC: its heartbeat, sent with the token, makes a phone's "Set up your PC first" screen go on, as a PC's first sync does.

A development build (`tauri build --debug`) never uses the live address: it uses `MEMORIA_DEV_SERVER`, or `http://127.0.0.1:8800`. A release build ignores that setting.

## What the page may do

Only Memoria's own commands (`capabilities/default.json`), none of Tauri's: the request above, check for and install an update, Cortex status, choose, ask and decide, the tray line and monitor mode. The content security policy allows only the app's own files and Tauri's own channel.

- The request above goes only to the routes and methods the app's pages use (`ROUTES` in `net.rs`); a new one is added there.
- Installing an update, and anything that changes Cortex's records or switches, is asked about first in a Windows box that Rust writes, with OK and Cancel, Cancel being the default and neither having a letter key. The page cannot answer it, and another box waits two seconds after one closes; asking sooner, or while one is up, is answered with its own message and no box. A note from the page is shown as text from Memoria, and sent, as one line of at most 160 characters with hidden and direction-changing characters removed.

## Cortex

`cortex ipc` runs as a child process, newline-delimited JSON-RPC 2.0 over stdio, with no open port. The program is the file chosen in Windows' own dialog (`cortex_choose_cli`), else `ASTRAL_CORTEX_CLI`, else `cortex` on `PATH`. It must be named `cortex.exe`, `cortex.cmd` or `cli.js` (run with `node`) and be on a drive of this PC. Without one, the app works and reports Cortex as unavailable. The page is told the file's name, not its folder. Each answer must carry its request's id; Cortex's notifications, which carry none, are passed over. A Cortex that does not answer within 15 seconds, whose answer is over 8 MB, that sends over 16 MB before it has answered, or that writes anything else is stopped with everything it started, and the next request starts another. A decision that got no answer may still have been applied, and the message says to check. A request over 64 KB is not sent. Quitting the app, or closing it to install an update, stops Cortex with everything it started, also in the middle of a read. A decision already sent is first given 2 seconds at most to be answered, so that Cortex is not cut off while writing it; the command that stops it is given 3. If the installer does not start, the app stays open and Cortex can be asked again.

By itself the page may only read the graph and move the view (`READS` in `cortex.rs`). `proposal_approve`, `proposal_reject` and `toggle_reading_off` go through `cortex_decide`, which asks first; other methods are refused. The contract has no way to read a proposal back, so the question names it by its id, with the note that goes with it: a yes confirms the id, not the proposal's text. `node` for a `cli.js` is taken by its full path from the usual install folders or a PATH folder written in full, never from the working folder.

## Updates

The app asks the server on opening and when the connection returns, offers what it finds, and downloads only after "Install…" and then "OK" in the Windows box that names the version. Only that version is installed; signing out or a later check that finds none drops it. The installer must be signed with the key whose public half is in `tauri.conf.json`, for the same version the server announces, and come from the same server.

## Releases

`.github/workflows/release-desktop.yml` runs on a `desktop-v*` tag or by hand, and refuses a commit that is not on `main`. That refusal is written in the workflow, and a branch or tag carries its own copy of the workflow, so what holds against someone who can push is the owner's limits below. It tests and builds with no secret in reach, signs in a separate step with the CLI that `package-lock.json` pins, verifies that signature against the public key in `tauri.conf.json` (`scripts/verify-desktop-signature.mjs`), uploads to private R2 and keeps one installer there. Releases run one at a time.

### Owner's steps for the first release

1. Signing key. If you do not hold the private half of the `pubkey` in `src-tauri/tauri.conf.json`, make a pair outside the repository (`npx tauri signer generate -w <file>`), and commit the new public key in its place. Keep a copy of the private key and its password: without them no installed app can be updated.
2. Cloudflare: `npx wrangler r2 bucket create memoria-releases`, then `npx wrangler secret put DESKTOP_PUBLISH_TOKEN` with a long random value. Deploy `main`.
3. GitHub, Settings, Environments: make one named `desktop-release`. Without these limits a branch with its own copy of the workflow could use the key:
   - **Deployment branches and tags:** "Selected branches and tags", with the branch `main` and the tag pattern `desktop-v*`.
   - **Required reviewers:** yourself.
   - **Environment secrets:** `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `DESKTOP_PUBLISH_TOKEN` (the same value), `MEMORIA_WORKER_URL` (the live address). Keep them there only: delete any repository secret of the same name.
4. GitHub, Settings, Rules, Rulesets: a **tag ruleset** for `desktop-v*` that restricts creations, updates and deletions, with only you on its bypass list. Keep the environment's required reviewer as well.
5. First installer. The server gives installers only to a signed-in app, so build the first one on the PC: `npm ci`, then `npx tauri build --bundles nsis --config '{"bundle":{"createUpdaterArtifacts":false}}' -- --locked`. Run the `.exe` in `src-tauri/target/release/bundle/nsis/`.
6. Every release after: raise `version` in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, merge, then `git tag desktop-v<version>` and `git push origin desktop-v<version>`.

## Not done

- On one PC, a signed-out debug build has been driven by script: its window, offline opening, the tray, monitor mode from the tray, the hotkey and Quit. Setup, sign-in, sync with a second device, sign-out, updates and the Windows boxes' Yes have not been seen in the app, and no pictures exist.
- No screen offers the Cortex file dialog or shows Cortex data.
- **Cortex's live events are not connected** (contract 1.2.1, `subscribe_synapses` and `synapse_fired`; read on 2026-12-30, Cortex `main` 7866950). Two things stand in the way. In Cortex: `cortex ipc` subscribes to the event bus of its own process, and the only thing that fires it is the MCP policy, which agents reach through `cortex mcp`, another process; the IPC handler never calls it. Subscribing would answer `subscribed: true` and nothing would ever arrive. The events have to cross processes (a shared log or pipe that `cortex ipc` reads). In Memoria: events name Cortex ids (`eng_…`), and Memoria holds no record with such an id, so there would be nothing to light until it shows Cortex's records. Notifications that arrive anyway are passed over, as before.
- Closing the window ends the app; only the tray's Show / Hide keeps it running.
- The quick capture key is one of three; there is no way to type another.
- The 2D graph, Network and the figure do not stop for the tray by themselves; the web view may or may not stop them.
- No live connection, so changes from other devices arrive within 30 seconds.
- The release workflow has never run, and no update has been downloaded or installed.
- The app cannot pass a second lock in front of the server, such as Cloudflare Access.
- The contract's text says JSON-RPC 2.0, which the app sends; its `ipc.schema.json` describes another envelope. Settle which before relying on Cortex.
