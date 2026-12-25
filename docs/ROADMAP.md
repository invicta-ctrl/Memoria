# Roadmap

| Stage | State | Starts when |
|---|---|---|
| 1. Launcher | In progress: every Phase 0 slice (S0.1 to S0.4) is built on a branch; not merged or deployed | The repository setup is merged |
| 2. Launcher hardening | Not started | The launcher works |
| 3. Brain | Not started | The launcher is hardened |

## Stage 1: the launcher

- **What it does:** one home screen for seven areas of a life (Pulse, Mind, Notes, Body, Rhythm, Focus, Network) and a Core sheet, with sample data kept on the device.
- **Platform:** a web app that installs on iPhone, iPad and PC, hosted as static files on Cloudflare Workers.
- **Stack:** Vite, React and TypeScript.
- **Detail:** [SPEC.md](../SPEC.md).

## Stage 2: what counts as hardened

- Every check in [SPEC.md](../SPEC.md) passes in CI, including a browser test that a logged workout reaches Rhythm, Body and Mind.
- It installs and opens offline on the owner's iPhone, and an update never loses data.
- Saved data survives a schema change, and there is a way to export and restore it.
- A security review of headers, storage and dependencies has no open finding.
