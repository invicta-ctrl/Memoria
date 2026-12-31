# Memoria

A personal second brain that installs like an app and serves as the visual & capture front end of the **Astral Ecosystem**.

All seven regions (Pulse, Mind, Notes, Body, Rhythm, Focus, Network) and the Core sheet are built. It runs locally and on Cloudflare Workers behind a single-owner sign-in, with zero AI required for core organization, search, and graph views.

See the [specification](SPEC.md), the [plan](docs/PLAN.md), the [current state](docs/CURRENT.md), and [SECURITY.md](SECURITY.md).

## How Memoria Fits Into the Astral Ecosystem

```text
   +---------------------------------------------------------------+
   |  Astral MCPs (invicta-ctrl/Astral-MCPs)                       |
   |  - Indexed catalog, registry manifest & launch/health control |
   +--------+------------------------+--------------------+--------+
            |                        |                    |
            v                        v                    v
   +-----------------+    +---------------------+   +--------------------+
   | Astral Router   |--->| Astral Cortex       |   | Astral Bridge      |
   | (skills + proxy)|    | (3-way ledger, FTS5)|   | (PRIVATE PC mesh)  |
   +-----------------+    +----------+----------+   +--------------------+
                                     | governed by Astral-Contracts (v1.2.1)
                                     | Desktop: cortex ipc (stdio, 0 TCP ports)
                                     v
                          +---------------------+
                          | Memoria (this repo: |
                          | PWA + Worker + 3D)  |
                          +---------------------+
```

- **Two Shelves (`kept` vs. `saved`):** Explicit captures, pinned notes, and *"research & save"* results (Scenario A) land on the **`kept`** shelf and appear in Memoria's 3D Brainstem & Pulse. Auto-ingested AI conversations (Scenario B) land on the **`saved`** shelf—searchable everywhere in milliseconds without cluttering the 3D graph.
- **Strict Authorship & Zero-AI Mode:** Every record separates `self`, `ai`, and `other` authorship. Core notes, linking, search, and views work deterministically offline with zero AI calls.

## Working on it

[AGENTS.md](AGENTS.md) has the workflow for people and agents. After cloning, turn on the local hook once and install:

```sh
git config core.hooksPath .githooks
npm ci
npx playwright install chromium
```

Node 22.19 or newer; CI uses the version in `.node-version`.

| Command | What it does |
|---|---|
| `npm run dev` | Development server, without the service worker |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serves `dist/` on `127.0.0.1:8800` with the local Worker, sign-in and headers included |
| `npm run typecheck` | TypeScript, strict |
| `npm test` | Unit tests |
| `npm run test:e2e` | Builds, then browser tests at phone, tablet and desktop sizes |
| `npm run check:tokens` | No raw colors outside the theme |
| `npm run check:privacy` | No personal data in the repository |
| `npm run check:budget` | The first load stays small and free of 3D libraries |

The repository checks, as in CI:

```sh
node --test scripts/*.test.mjs
node scripts/check-repo.mjs
node scripts/privacy-scan.mjs
```

App icons are rendered from `public/icons/mark.svg` with `node scripts/make-icons.mjs`.

## Hosting

`wrangler.jsonc` describes a Cloudflare Worker (`worker/`) that checks the sign-in and then serves `dist/`. Cloudflare builds and deploys every push to `main`. `npm run preview` starts with an account of its own, kept in `.wrangler/`; delete that folder to see the first-time setup again. It and the browser tests run Wrangler with `--local`, which puts no model behind the Workers AI binding (`AI` in `wrangler.jsonc`): without that flag, a signed-in Wrangler would call the real account from your computer.

## License

[Apache 2.0](LICENSE). The screen that scans a link code uses [jsQR](https://github.com/cozmo/jsQR) 1.4.0 (Apache 2.0), unchanged.
