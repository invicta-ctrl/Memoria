# Current state

## Redesign in progress (branch `feat/redesign`)

Looks and choices are approved ([decisions](looks/home-pulse/decisions.md), shots in `looks/home-pulse/shots/`). One commit and push per step:

- [x] 0. Branch, approved shots, this list
- [x] 1. `theme.css` tokens
- [x] 2. Phosphor icons
- [x] 3. Navigation
- [x] 4. Shared components
- [x] 5. Home
- [x] 6. Pulse (Today rail, usual meals, mark done finishes the task)
- [x] 6b. shadcn/ui as the base of the shared pieces (`src/components/ui`)
- [ ] 7. Focus, Body, Notes, Rhythm, Mind, Network, Core sheet (one commit each)
- [ ] 8. Full gate, screenshots, CHANGELOG, SPEC, this file

**Exact next step:** step 7, Focus first: its own area color and one hero element, the biggest thing on the screen; then Body, Notes, Rhythm, Mind, Network and the Core sheet. Open for step 8: two browser tests (focus, rhythm) report axe target-size for rows lying under the floating tab bar.

## Before the redesign

- **Stage:** 1, launcher. Every Phase 0 slice is built and merged into `main`: S0.1 (shell), S0.2 (Pulse, Notes, Rhythm, Focus), S0.3 (Body) and S0.4 (Network, Mind, Core sheet). `checks` passed on the merged pull request. Nothing is deployed.
- **Redesign:** new [Home](looks/home-pulse/home.html) and [Pulse](looks/home-pulse/pulse.html) looks are on the `docs/redesign-looks` branch with the [decisions to settle](looks/home-pulse/decisions.md). They are static pages; the app is unchanged.
- **Checks:** passed locally on 2026-12-26: `node --test scripts/*.test.mjs` (29), `check-repo`, `privacy-scan`, `typecheck`, `check:tokens`, `test` (137), `build`, `check:budget` (first load 84.6 kB of 95 kB JavaScript, 4.3 kB of 12 kB CSS) and `test:e2e` (232). The browser tests cover every region and the Core sheet at 390x844, 768x1024 and 1440x900 (overflow, console errors, WCAG 2.2 AA with axe, 44 px targets), that the launcher and Pulse ask for no 3D library, and that a logged workout raises the Mind screen's node count. The build warns that two lazy 3D chunks are over 500 kB. CI has not run this work: it runs on a pull request.
- **Looked at:** screenshots from desktop Chromium of Network and Mind at the three sizes in dark and at 390 in light. Focus, Body and the Core sheet were looked at the same way in an earlier wave.
- **Not verified:** nothing was tried on a physical phone or in Safari, so keyboard anchoring, real microphone recording, 3D performance and battery use, touch turning of the 3D views, installed-app behaviour and sheet focus with a phone screen reader are untested. No screen-reader pass. No design audit (Impeccable, Hallmark or sloplint) was run.
- **Unfinished:**
  - The 3D Body figure is a placeholder built in code; no model files.
  - Network cannot add or edit a person. On a 390 px screen some names in the 3D view overlap. A ring with more than about a dozen people would crowd its circle. The 3D view keeps drawing while open, and its 1.1 MB chunk imports a WebGPU build of three that the app does not use.
  - Mind forgets the chosen quality and shape on reload. Small Treemap pillars are drawn larger than their share, as the screen says.
  - A recorded cylinder strength can be changed but not cleared. Body has no editing or deleting of a logged workout, and no custom meal entry. Unsaved run fields are lost on a tab switch. Unsent note text, added thoughts and unsaved lift sets are kept while the app is open; a reload drops them.
- **To confirm:** the placeholders listed under "Assumptions to confirm" in [SPEC.md](../SPEC.md), and two from Body: a run's aim pace is the last run's pace times the heat factor (an already adjusted run is not adjusted twice), and the month picker shows the last three saved months plus this one. The Core sheet's reset deletes all data saved on this device after one confirmation.
- **Deferred:** `/api/*` and `/mcp` answer with the app page until the Phase 1 Worker exists. The privacy scan does not read Git history.
- **Known limit:** GitHub does not offer branch protection for this private repository on its current plan, so a red pull request can still be merged by hand.
