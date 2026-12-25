# Current state

- **Stage:** 1, launcher. On `feat/phase0-frontend-shell`: slices S0.1, S0.2 (Pulse, Notes, Rhythm, Focus) and S0.3 (Body), plus the Core sheet from S0.4. Nothing is merged or deployed, and no pull request is open.
- **Checks:** passed locally on 2026-12-26: `node --test scripts/*.test.mjs` (29), `check-repo`, `privacy-scan`, `typecheck`, `check:tokens`, `test` (120), `build`, `check:budget` (first load 83.9 kB of 95 kB JavaScript) and `test:e2e` (181). The build warns that the lazy 3D chunk is over 500 kB. CI has not run this work: it runs on a pull request.
- **Looked at:** screenshots of Focus, Body and the Core sheet at 390, 768 and 1440 in dark and at 390 in light, from desktop Chromium.
- **Not verified:** nothing was tried on a physical phone or in Safari, so keyboard anchoring, real microphone recording, 3D performance, sheet focus with a phone screen reader and installed-app behaviour are untested. No screen-reader pass.
- **Unfinished:** Network and Mind are stubs. The 3D Body figure is a placeholder built in code. A recorded cylinder strength can be changed but not cleared. Body has no editing or deleting of a logged workout, and no custom meal entry. Unsaved run fields are lost on a tab switch. Unsent note text, added thoughts and unsaved lift sets are kept while the app is open; a reload drops them.
- **Owner decision open:** finishing a priority linked to a task in Pulse leaves the Focus task open. Say whether it should finish the task too.
- **Next:** build Network in `src/regions/network/` (3D social web, flat view, Bloodlines filter, search, person profile, as in [SPEC.md](../SPEC.md)), then Mind. That completes S0.4.
- **To confirm:** the placeholders listed under "Assumptions to confirm" in the specification, and two from Body: a run's aim pace is the last run's pace times the heat factor (an already adjusted run is not adjusted twice), and the month picker shows the last three saved months plus this one. The Core sheet's reset deletes all data saved on this device after one confirmation.
- **Deferred:** `/api/*` and `/mcp` answer with the app page until the Phase 1 Worker exists. The privacy scan does not read Git history.
- **Known limit:** GitHub does not offer branch protection for this private repository on its current plan, so a red pull request can still be merged by hand.
