# Memoria Windows desktop (Tauri v2)

The desktop app is the built web app (`dist/`, inside the installer) in a WebView2 window, with a tray icon, a sign-in kept in Windows Credential Manager, a bridge to Astral Cortex and a signed updater. Its own code is `src-tauri/` and `src/desktop/`. The web build holds none of it.

## How it reaches the server

The app's page runs at `http://tauri.localhost` and the server sends no CORS headers, so the page cannot call it. `src-tauri/src/bridge.js`, which runs before the page's own scripts, hands every request for `/api/…` to Rust (`net.rs`). Rust:

- sends it to the one address compiled into the build (`SERVER` in `net.rs`), over HTTPS, with `X-Memoria-Client: desktop` and no Cookie or Origin;
- lets the page set only `Content-Type` and `X-Audio-Seconds`, allows only paths under `/api/`, follows no redirect, and limits size (12 MB out, 16 MB back) and time (120 s);
- adds `Authorization: Bearer` from Credential Manager, takes the token out of the sign-in answer before the page sees it, and deletes it on sign-out or when the server says the session is over.

There is no live connection: sync looks every 30 seconds, and about 0.3 s after a change made on this PC. There is no service worker. With no token the app opens on the sign-in page. It counts as a PC, so its first sync makes a phone's "Set up your PC first" screen go on.

A development build (`tauri build --debug`) never uses the live address: it uses `MEMORIA_DEV_SERVER`, or `http://127.0.0.1:8800`. A release build ignores that setting.

## What the page may do

Only Memoria's own commands (`capabilities/default.json`), none of Tauri's: the request above, check for and install an update, Cortex status, choose and ask, and the tray line. The content security policy allows only the app's own files and Tauri's own channel.

## Cortex

`cortex ipc` runs as a child process, newline-delimited JSON-RPC 2.0 over stdio, with no open port. The program is the file chosen in Windows' own dialog (`cortex_choose_cli`), else `ASTRAL_CORTEX_CLI`, else `cortex` on `PATH`. It must be named `cortex.exe`, `cortex.cmd` or `cli.js` (run with `node`) and be on a drive of this PC. Without one, the app works and reports Cortex as unavailable.

## Updates

The app asks the server on opening and when the connection returns, offers what it finds, and downloads only on "Download & Install". The installer must be signed with the key whose public half is in `tauri.conf.json`, for the same version the server announces, and come from the same server.

## Releases

`.github/workflows/release-desktop.yml` runs on a `desktop-v*` tag or by hand. It tests and builds with no secret in reach, signs in a separate step with the CLI that `package-lock.json` pins, uploads to private R2 and keeps one installer there.

### Owner's steps for the first release

1. Signing key. If you do not hold the private half of the `pubkey` in `src-tauri/tauri.conf.json`, make a pair outside the repository (`npx tauri signer generate -w <file>`), and commit the new public key in its place. Keep a copy of the private key and its password: without them no installed app can be updated.
2. Cloudflare: `npx wrangler r2 bucket create memoria-releases`, then `npx wrangler secret put DESKTOP_PUBLISH_TOKEN` with a long random value. Deploy `main`.
3. GitHub repository secrets: `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `DESKTOP_PUBLISH_TOKEN` (the same value), `MEMORIA_WORKER_URL` (the live address).
4. First installer. The server gives installers only to a signed-in app, so build the first one on the PC: `npm ci`, then `npx tauri build --bundles nsis --config '{"bundle":{"createUpdaterArtifacts":false}}' -- --locked`. Run the `.exe` in `src-tauri/target/release/bundle/nsis/`.
5. Every release after: raise `version` in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, merge, then `git tag desktop-v<version>` and `git push origin desktop-v<version>`.

## Not done

- The app has not been run on a PC. Its Rust and page parts are tested on their own; first opening, setup, restart, sync with a second device and sign-out have not been seen in the app, and no pictures exist.
- No screen offers the Cortex file dialog or shows Cortex data.
- Closing the window ends the app; only the tray's Show / Hide keeps it running.
- No live connection, so changes from other devices arrive within 30 seconds.
- The release workflow has never run, and no update has been downloaded or installed.
- The app cannot pass a second lock in front of the server, such as Cloudflare Access.
- The contract's text says JSON-RPC 2.0, which the app sends; its `ipc.schema.json` describes another envelope. Settle which before relying on Cortex.
