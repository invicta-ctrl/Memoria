# Current state

- **Stage:** 1, launcher. Slice S0.1 (shell and foundations) is built and hardened on `feat/phase0-frontend-shell`. It is not merged or deployed.
- **Done:** the review findings are fixed with regression tests, and the shared surface the region screens need is in place and documented under "Contracts for region writers" in [SPEC.md](../SPEC.md). The full check set passed locally. Every region screen is still a stub.
- **Next:** build S0.2 (Pulse, Notes, Rhythm, Focus), S0.3 (Body) and S0.4 (Network, Mind, Core). The regions can be written in parallel; each writer stays inside its own region folder and region-named tests, in its own checkout, with its own `E2E_PORT`. After they are combined, run the whole check set once, including the browser test still owed: a logged workout reaches Rhythm, Body and Mind.
- **To confirm:** the placeholders listed under "Assumptions to confirm" in the specification, three of them new (when "Fuel to target" counts, the heat-adjust formula, what Bloodlines follows).
- **Deferred:** `/api/*` and `/mcp` answer with the app page until the Phase 1 Worker exists. The privacy scan does not read Git history.
- **Known limit:** GitHub does not offer branch protection for this private repository on its current plan, so a red pull request can still be merged by hand.
