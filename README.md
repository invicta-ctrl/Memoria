# Memoria

A personal second brain that installs like an app. Phase 0 is the launcher: it runs in the browser with made-up sample data, behind a sign-in. The brain comes after the launcher is hardened.

All seven regions (Pulse, Mind, Notes, Body, Rhythm, Focus, Network) and the Core sheet are built. It is deployed for its owner only, and nothing has been tried on a physical phone.

See the [specification](SPEC.md), the [plan](docs/PLAN.md) and the [current state](docs/CURRENT.md).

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
| `npm run preview` | Serves `dist/` on `127.0.0.1:8788` with the local Worker, sign-in and headers included |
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

[Apache 2.0](LICENSE)
