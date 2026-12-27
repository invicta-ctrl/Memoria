# Sync, step 2: connection, Core and browser tests

Not started, and needs [step 1](step-1-data.md). Written as a brief for one code writer; the lead reviews, commits and pushes. It connects what step 1 built (`src/core/{shared,sync}.ts`, `worker/sync.ts`, the adapter's `sync`), shows it in Core and proves it in browsers. Edit existing screens only where listed here, and never `theme.css`.

A. Worker (worker/index.ts)
- OwnerObject makes a Shared over ctx.storage.sql and transactionSync, in the constructor. `POST /api/sync` and `GET /api/sync/live` go to the object with `stub.fetch`, so the heavy work is not in the Worker, which has 10 ms on the free plan. The Worker keeps the Origin rule for writes; the session is checked inside the same call in the object (pass the session's hash in a header that the Worker always overwrites, never one the browser sent). No session: 401. Answers are JSON with no-store and nosniff like the others. A body over 4 MB or one readRequest refuses: 400 with a message.
- `GET /api/sync/live`: needs `Upgrade: websocket` (else 426), a valid session, and an Origin equal to the site's own (a WebSocket is a GET, so check it here). Use the hibernation API: ctx.acceptWebSocket(server, [session hash as tag]), setWebSocketAutoResponse for 'ping' and 'pong'. No timers in the object. After a taken push, send the new head as text to every socket except those of the sending device (the device id is a query parameter `?device=`, kept with serializeAttachment and validated); a send that throws is ignored. Signing out closes the sockets of that session; a recovery closes all. Messages from a client are ignored. webSocketClose and webSocketError do nothing more than needed.
- An error inside gives 500 with a plain message and logs no content.
- wrangler.jsonc needs no change: same class, same migration. Check it.

B. The connection: src/core/sync-client.ts, loaded with import() after the first data, started from src/main.tsx or data-context (whichever is smaller), only in production builds or when a server answers, never when the choice is off.
- One round at a time per browser: navigator.locks 'memoria-sync' with ifAvailable, when locks exist. Rounds that are asked for while one runs become one more round after it.
- When: 300 ms after a change on this device (subscribe to the adapter), at start, on visibilitychange to visible, on online, on a socket message with another head than the one known, and every 30 s while visible if the socket is not open. Not while offline (navigator.onLine false) or hidden, except to send what is waiting when the page is being hidden (one try with fetch keepalive only if it is under 60 KB; the lost-answer rule makes that safe).
- fetch: same origin, no-store, redirect 'manual'. An opaque redirect, 401 or 403 is 'signed-out': stop until the next opening, return or online event. 5xx, network errors: try again after 5 s, then doubling to 5 min, reset by any success or by online/visible.
- Socket: opened after the first good round while visible, closed when hidden, opened again on visible and after a drop with the same doubling wait. Send 'ping' every 25 s and drop it when no 'pong' came by the next one, because phones keep dead sockets.
- State in a small external store like src/session.ts: `useSync(): { state: 'off' | 'starting' | 'ok' | 'working' | 'offline' | 'signed-out' | 'update' | 'full' | 'trouble'; at: number | null; waiting: number; lost: number }`. Nothing here may slow the first screen: check:budget must stay green, first load at most about 1.5 kB over main.
- The choice: `memoria:sync` = 'on' in localStorage, off when absent (changed on 2026-12-28: it was the other way round). `setSync(on)`. reset() and restore() in the adapter or data context set it to off and stop the connection BEFORE the data is replaced. A round under way at that moment must not put the old data back or send the new.
- When the 'update' state comes, look for a new version (registration.update()) so that the existing "A new version is ready" banner shows.

C. Core (src/regions/core-hub): a group "Sync", directly above "Your data", from the shared components: one row, title "Your devices", with a subtitle in few words: "Up to date, 2:41 PM", "Sending your changes", "3 changes waiting. They go when you are online.", "Offline. Changes are kept here.", "Sign in to sync", "Update Memoria to sync", "Paused until tomorrow. Changes are kept here.", "Could not sync. Trying again.", "Off on this device"; and a Switch "Sync this device" (description: "Same notes, tasks and logs on every device you sign in to"). Footer: "People stay on each device." When `lost` is over 0 add one line: "1 older change was replaced by a newer one. A copy is kept on this device." role="status" for the row, without announcing every round. No technical words, no em dashes, sentence case.
- Turning it on after a reset or restore joins again; no extra question.
- Text that is no longer true: Copies footer ("Saved on this device only. Keep a copy somewhere else." becomes "Keep a copy somewhere else too."), the restore question (add "Sync turns off on this device, and your other devices keep what they have."), the reset warning (same sentence), Home's note (drop "and saves on this device only"), the setup's last lead (drop "It stays on this device for now."). After a restore or reset, say in the same place that sync is off on this device. Undo of a restore keeps working and leaves sync off.
- The sample "Devices", "Storage" and "Telemetry" lists stay.

D. Tests
- tests/unit: the client's timing and states with fake timers and a fake fetch and socket: one round at a time, debounce, backoff, signed out, dead socket, choice off, reset during a round.
- tests/e2e/owner.setup.ts: the signed-in state used by all existing projects leaves `memoria:sync` unset, which is off, so tests that run side by side do not share data. Existing tests stay as they are apart from changed texts.
- tests/e2e/sync.spec.ts in its own Playwright project `sync` with its own server on port + 2 and its own signed-in state without that key (size 390x844; one test may open a second context of 1440x900 as the PC). Put it in ALONE and add it to the matrix in .github/workflows/ci.yml. Run its tests in order in one worker, on one server, with separate browser contexts as devices:
  1. the first device has a note of its own; a second device with a note of its own joins; both have both notes, and one set of sample tasks;
  2. a note saved on one shows on the other without touching it; measure the time from pressing Save to the note being visible on the other, 10 times, and print median and worst; expect under 5 s;
  3. both offline (context.setOffline), each saves a note and finishes a task, then both come back: everything on both;
  4. a deleted task stays deleted on both after the other edited it offline;
  5. reload with a change waiting sends it; closing the page right after saving and opening it later sends it too;
  6. reset on one device leaves the other as it was, says that sync is off, and turning it on brings everything back;
  7. signed out (DELETE the session through the API): the row says so, saving still works, signing in again sends it; the socket of that session is closed;
  8. POST /api/sync without a session 401, with another Origin 403; the live address without a session 401, with another Origin 403, without Upgrade 426; answers are no-store; and the service worker never answers for them;
  9. no request body of the whole run holds a person's name from the sample as a `people` row (collect with page.on('request'));
  10. Core with the row: overflow, tap targets and accessibility in both themes.
  The browser logs refused requests itself; filter only those exact ones, as session.spec.ts does.
- Unit test for the Worker part that can be tested without Cloudflare; the rest is in 8.

CHECKS with E2E_PORT=8820: npm run typecheck, npm run check:tokens, npm test, npm run build, npm run check:budget, node scripts/check-repo.mjs, node --test scripts/*.test.mjs, and the whole browser suite with node node_modules/@playwright/test/cli.js test --trace off (all projects, sync and update included). Do not edit SPEC.md, CHANGELOG.md, docs/CURRENT.md or docs/PLAN.md. Take two pictures of Core with the new row at 390 wide, 2x, dark and light, into sync-shots/ (the lead removes it), look at them and fix what is broken.

Finish with a short report: what was built, files changed, each check with its numbers, the measured delay, anything not run or not done, decisions the spec left open, and the skills line.
