// Repository checks that do not depend on the app's stack. Run: node scripts/check-repo.mjs
// In a pull request, BASE_SHA also turns on the changelog check.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

const REQUIRED = ['README.md', 'AGENTS.md', 'CLAUDE.md', 'CHANGELOG.md', 'docs/CURRENT.md', 'docs/PLAN.md', '.github/pull_request_template.md', '.github/workflows/ci.yml', '.github/workflows/prune-branches.yml'];
const MAX_BYTES = 5 * 1024 * 1024;
export const SECRET_FILE = /(^|\/)(\.env(?!\.example$)(\..+)?|\.dev\.vars|cloudflared[^/]*\.ya?ml|id_(rsa|ed25519)|[^/]+\.(pem|p12|pfx|key))$/;
export const SECRETS = [
  ['private key', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/],
  ['Anthropic or OpenAI key', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}/],
  ['Resend key', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/],
  ['Cloudflare token', /\bcf(?:ut|at)_[A-Za-z0-9_-]{30,}/],
  ['signing key', /untrusted comment: (?:rsign|minisign) (?:encrypted )?secret key/],
  // This project's own secrets written out. A reference to one ($NAME, ${{ }}, <...>) is not its value, and neither is
  // a value that says it is made up.
  ['named secret with its value', /\b(?:ASTRAL_TELEMETRY_TOKEN|RESEND_API_KEY|CLOUDFLARE_API_TOKEN|TAURI_SIGNING_PRIVATE_KEY(?:_PASSWORD)?)["']?\s*[=:]\s*["']?(?![A-Za-z0-9+/_-]*(?:made-up|mock|fake|dummy|example))[A-Za-z0-9+/_-]{16,}/],
];

/** The lines, counted from 1, on which `pattern` starts to match in `text`: the first few. */
export function linesOf(text, pattern, most = 5) {
  const every = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  const lines = [];
  for (const { index } of text.matchAll(every)) {
    const line = text.slice(0, index).split('\n').length;
    if (lines.at(-1) !== line) lines.push(line);
    if (lines.length === most) break;
  }
  return lines;
}
const APP_MANIFEST = /(^|\/)(package\.json|Cargo\.toml|pyproject\.toml|requirements\.txt|go\.mod|pubspec\.yaml|build\.gradle(\.kts)?|CMakeLists\.txt|[^/]+\.(csproj|sln))$/;

/** `files` maps each tracked path to its text, or to { bytes } when it is too big or binary. */
export function problems(files, changed = null) {
  const found = [];
  const text = (p) => (typeof files.get(p) === 'string' ? files.get(p) : '');
  for (const p of REQUIRED) if (!text(p).trim()) found.push(`${p}: required file is missing or empty`);

  for (const [p, body] of files) {
    if (SECRET_FILE.test(p)) found.push(`${p}: this kind of file can hold secrets, keep it out of Git`);
    if (typeof body !== 'string') {
      if (body.bytes > MAX_BYTES) found.push(`${p}: larger than 5 MB`);
      continue;
    }
    for (const [kind, pattern] of SECRETS) for (const line of linesOf(body, pattern)) found.push(`${p}:${line}: looks like it contains a ${kind}`);
    for (const line of linesOf(body, /^(<{7}|>{7}) /m)) found.push(`${p}:${line}: unresolved merge conflict`);

    if (p.endsWith('.md')) {
      // A fenced block leaves its line breaks behind, so that a hit still says the right line.
      const prose = body.replace(/^```[\s\S]*?^```/gm, (block) => block.replace(/[^\n]/g, '')).replace(/`[^`\n]*`/g, '');
      for (const { 1: raw, index } of prose.matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)) {
        const target = raw.split('#')[0];
        if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
        const path = posix.normalize(target.startsWith('/') ? target.slice(1) : posix.join(posix.dirname(p), decodeURIComponent(target))).replace(/\/$/, '');
        if (path !== '.' && !files.has(path) && ![...files.keys()].some((f) => f.startsWith(`${path}/`))) found.push(`${p}:${prose.slice(0, index).split('\n').length}: broken link`);
      }
    }
    if (/^\.github\/workflows\/.+\.ya?ml$/.test(p)) {
      if (!/^permissions:/m.test(body)) found.push(`${p}: set top-level permissions`);
      for (const [, use] of body.matchAll(/^\s*(?:-\s*)?uses:\s*["']?([^\s"'#]+)/gm)) {
        if (!use.startsWith('./') && !/@(?:sha256:)?[0-9a-f]{40,64}$/.test(use)) found.push(`${p}: pin ${use} to a full commit SHA`);
      }
    }
  }

  const manifest = [...files.keys()].find((p) => APP_MANIFEST.test(p));
  if (manifest && !/^ {2}app:/m.test(text('.github/workflows/ci.yml'))) found.push(`${manifest}: app code needs an "app" job in .github/workflows/ci.yml that tests and builds it`);
  if (changed?.some((p) => !p.endsWith('.md')) && !changed.includes('CHANGELOG.md')) found.push('CHANGELOG.md: add an entry for this change');
  return found;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const list = (out) => out.split('\0').filter(Boolean);

function load(path) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > MAX_BYTES) return { bytes: stat.size };
  const data = readFileSync(path);
  return data.includes(0) ? { bytes: stat.size } : data.toString('utf8');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(git('rev-parse', '--show-toplevel').trim());
  const files = new Map(list(git('ls-files', '-z')).filter((p) => existsSync(p)).map((p) => [p, load(p)]));
  const base = process.env.BASE_SHA;
  const found = problems(files, base ? list(git('diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`)) : null);
  if (found.length) { console.error(found.map((x) => `FAIL ${x}`).join('\n')); process.exitCode = 1; }
  else console.log(`PASS ${files.size} files checked`);
}
