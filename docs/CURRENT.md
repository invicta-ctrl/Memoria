# Current state

## Body rebuild

The owner picked the timeline layout for Today ([decisions](looks/body/decisions.md)). The [spec change](looks/body/spec-change.md) is not accepted into [SPEC.md](../SPEC.md) yet. No app screen has changed.

The foundation is built below the screens: saved data is now version 2 with a tested upgrade from version 1, `DataAdapter` has `backup()` and `restore()`, and there are commands to edit and delete workouts and meals and to manage the exercise list. **Next:** the Body screens, following the shell redesign's card and token contract (`docs/redesign/contract.md` on `feat/shell-redesign`), with buttons for all of these.

A build from before version 2 that is still open reads upgraded data as unknown, copies it aside and loads the sample. Close other tabs when updating.

## Finding notes again (branch `feat/quieter-brain`)

Better note search, related notes, notes beside the next deadline, and unsent words that survive a reload. No new data, dependency or service. All checks passed locally on 2026-12-26 (155 unit and 262 browser tests; first load 90.4 kB of 95 kB JavaScript). Not tried on a real iPhone.

Merged into `main` in pull request #4. The brain itself still waits for an accepted specification and stage 2.

## Redesign (branch `feat/redesign`)

Every step of the approved redesign ([decisions](looks/home-pulse/decisions.md), shots in `looks/home-pulse/shots/`) is built, committed and pushed: theme, icons, navigation, shadcn/ui shared controls (`src/components/ui`), Home, Pulse, a hero for each area and the Core sheet. [SPEC.md](../SPEC.md) describes the result.

Merged into `main` in pull request #3 (38e9e10). **Next:** try it on a real iPhone. Nothing is deployed.

- **Stage:** 1, launcher. Phase 0 and the redesign are merged into `main`.
- **Checks:** passed locally on 2026-12-26: `node --test scripts/*.test.mjs` (29), `check-repo`, `privacy-scan`, `typecheck`, `check:tokens`, `test` (141), `build`, `check:budget` (first load 90.1 kB of 95 kB JavaScript, 6.8 kB of 12 kB CSS) and `test:e2e` (247). The browser tests run at 390x844, 768x1024 and 1440x900 (overflow, console errors, WCAG 2.2 AA with axe, 44 px targets). CI has not run this branch: it runs on a pull request.
- **Test changes:** expectations follow the approved decisions (greeting instead of "Memoria", theme following the device, radio groups). The accessibility check now waits for fades to finish, and a `target-size` hit is checked again with the element in the middle of the screen, because a row can lie under the floating tab bar at one scroll position.
- **Looked at:** desktop Chromium screenshots of every screen at the three sizes in light and dark.
- **Not verified:** nothing was tried on a physical phone or in Safari, so the floating tab bar, the loop swipe, keyboard anchoring, microphone recording, 3D performance, installed-app behaviour and sheet focus with a phone screen reader are untested. No screen-reader pass. No design audit (Impeccable, Hallmark or sloplint) was run.
- **Budget:** 4.9 kB of JavaScript is left in the first load.
- **Unfinished:**
  - The 3D Body figure is a placeholder built in code; no model files.
  - Network cannot add or edit a person. On a 390 px screen some names in the 3D view overlap. A ring with more than about a dozen people would crowd its circle. The 3D view keeps drawing while open, and its 1.1 MB chunk imports a WebGPU build of three that the app does not use.
  - Mind forgets the chosen quality and shape on reload. Small Treemap pillars are drawn larger than their share, as the screen says.
  - A recorded cylinder strength can be changed but not cleared. Body has no screen yet for editing or deleting a logged workout or meal (the commands exist), and no custom meal entry. Unsaved run fields are lost on a tab switch. Unsaved lift sets are kept while the app is open; a reload drops them.
- **To confirm:** the placeholders listed under "Assumptions to confirm" in [SPEC.md](../SPEC.md), and two from Body: a run's aim pace is the last run's pace times the heat factor (an already adjusted run is not adjusted twice), and the month picker shows the last three saved months plus this one. The Core sheet's reset deletes all data saved on this device after one confirmation.
- **Deferred:** `/api/*` and `/mcp` answer with the app page until the Phase 1 Worker exists. The privacy scan does not read Git history.
- **Known limit:** GitHub does not offer branch protection for this private repository on its current plan, so a red pull request can still be merged by hand.
