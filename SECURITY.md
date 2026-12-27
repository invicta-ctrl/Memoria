# Security Policy

## Reporting a Vulnerability
Please report suspected security issues privately via **GitHub Security Advisories** on `invicta-ctrl/Memoria` instead of opening a public issue.

## Security Architecture
- **No Secrets or Personal Data in Git:** Enforced automatically on every PR by `scripts/check-repo.mjs` and `scripts/privacy-scan.mjs`.
- **Authenticated Edge Surface:** All requests to the Cloudflare Worker (`worker/`) are gated behind sign-in before serving app assets or touching the `OwnerObject` Durable Object.
- **Desktop IPC Boundary:** When connected to [Astral Cortex](https://github.com/invicta-ctrl/Astral-MCPs) on desktop, owner-only proposal approvals (`proposal_approve`, `proposal_reject`) run exclusively over local child-process `stdio` JSON-RPC (`cortex ipc`) with zero open localhost TCP ports.
- **CI Hardening:** All GitHub Actions are pinned to 40-character commit SHAs, run with minimal `contents: read` permissions and `persist-credentials: false`, and are linted with `zizmor`.
