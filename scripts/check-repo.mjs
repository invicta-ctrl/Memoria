// Repository checks that do not depend on the app's stack. Run: node scripts/check-repo.mjs
// In a pull request, BASE_SHA also turns on the changelog check.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

const REQUIRED = ['README.md', 'AGENTS.md', 'CLAUDE.md', 'CHANGELOG.md', 'docs/CURRENT.md', 'docs/ROADMAP.md', '.github/pull_request_template.md', '.github/workflows/ci.yml', '.github/workflows/prune-branches.yml'];
const MAX_BYTES = 5 * 1024 * 1024;
const SECRET_FILE = /(^|\/)(\.env(?!\.example$)(\..+)?|\.dev\.vars|id_(rsa|ed25519)|[^/]+\.(pem|p12|pfx|key))$/;
const SECRETS = [
  ['private key', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/],
  ['Anthropic or OpenAI key', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}/],
];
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
    for (const [kind, pattern] of SECRETS) if (pattern.test(body)) found.push(`${p}: looks like it contains a ${kind}`);
    if (/^(<{7}|>{7}) /m.test(body)) found.push(`${p}: unresolved merge conflict`);

    if (p.endsWith('.md')) {
      const prose = body.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '');
      for (const [, raw] of prose.matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)) {
        const target = raw.split('#')[0];
        if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
        const path = posix.normalize(target.startsWith('/') ? target.slice(1) : posix.join(posix.dirname(p), decodeURIComponent(target))).replace(/\/$/, '');
        if (path !== '.' && !files.has(path) && ![...files.keys()].some((f) => f.startsWith(`${path}/`))) found.push(`${p}: broken link to ${raw}`);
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
