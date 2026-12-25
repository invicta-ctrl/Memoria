# Current state

- **Stage:** 1, launcher. Slice S0.1 and three of the four S0.2 screens (Pulse, Notes, Rhythm) are built on `feat/phase0-frontend-shell`. Nothing is merged or deployed, and no pull request is open.
- **Checks:** passed locally on 2026-12-26: `node --test scripts/*.test.mjs`, `check-repo`, `privacy-scan`, `typecheck`, `check:tokens`, `test`, `build`, `check:budget` and `test:e2e`. CI has not run this work: it runs on a pull request.
- **Looked at:** screenshots of the three new screens at 390, 768 and 1440 in dark and at 390 in light, from desktop Chromium.
- **Not verified:** nothing was tried on a physical phone or in Safari, so keyboard anchoring, real microphone recording and installed-app behaviour are untested. No screen-reader pass.
- **Unfinished:** Focus is still a stub, so S0.2 is not complete. Body, Network and Mind are stubs and the Core sheet holds appearance only. In Pulse, finishing a priority linked to a task leaves the task open, and the fuel link opens Body, not a Fuel tab. Unsent note text and added thoughts are kept while the app is open; a reload drops them.
- **Next:** build Focus in `src/regions/focus/` (Projects with the four-task Kawing limit and `delegate_to`, and the Calendar tab, as in [SPEC.md](../SPEC.md)). That completes S0.2. Then S0.3 (Body) and S0.4 (Network, Mind, Core), including the browser test still owed: a logged workout reaches Rhythm, Body and Mind.
- **To confirm:** the placeholders listed under "Assumptions to confirm" in the specification, three of them new (when "Fuel to target" counts, the heat-adjust formula, what Bloodlines follows).
- **Deferred:** `/api/*` and `/mcp` answer with the app page until the Phase 1 Worker exists. The privacy scan does not read Git history.
- **Known limit:** GitHub does not offer branch protection for this private repository on its current plan, so a red pull request can still be merged by hand.
