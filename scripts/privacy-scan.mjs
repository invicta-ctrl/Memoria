// Keeps personal data out of Git. check-repo.mjs already covers secrets and large files; this covers people.
// Run: node scripts/privacy-scan.mjs
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PRIVATE_PATHS = /(^|\/)(Plan|02-Areas|00-Inbox|MindCorpus|ChatGPT Archive|90-Imports|founder)\//i;
const SKIP = /(^|\/)(package-lock\.json|LICENSE)$/;
/** Binary formats the app ships. Any other binary could carry text this scan cannot read, so it is refused. */
const BINARY_OK = /\.(png|jpe?g|webp|woff2|glb)$/i;
const CONTENT = [
  ['an email address', /[A-Za-z0-9._%+-]+@(?!(?:[A-Za-z0-9-]+\.)*(?:example\.(?:com|org|net)|invalid|test|users\.noreply\.github\.com)\b)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/],
  ['a Philippine mobile number', /(?<![\w.+-])(?:\+63[ -]?|0)9\d{2}[ -]?\d{3}[ -]?\d{4}(?![\w.-])/],
  ['a home folder path with a user name', /\b[A-Za-z]:[\\/]+Users[\\/]+(?!(?:you|name|user|Public|runneradmin)[\\/])[^\\/\s<>"'`]+[\\/]|(?<![\w.])\/(?:home|Users)\/(?!(?:you|name|user|runner)\/)[A-Za-z][\w.-]*\//],
  ['a person note from the vault', /^---\r?\n(?:.*\r?\n)*?type:\s*person\b/],
];

/** `files` maps each path to its text, or to null when it is binary. */
export function problems(files) {
  const found = [];
  for (const [path, text] of files) {
    if (PRIVATE_PATHS.test(path)) found.push(`${path}: this folder is private and must not be committed`);
    if (text === null && !BINARY_OK.test(path)) found.push(`${path}: is a binary file this scan cannot read`);
    if (text === null || SKIP.test(path)) continue;
    for (const [kind, pattern] of CONTENT) if (pattern.test(text)) found.push(`${path}: looks like it contains ${kind}`);
  }
  return found;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function load(path) {
  if (!lstatSync(path).isFile()) return null;
  const data = readFileSync(path);
  return data.includes(0) ? null : data.toString('utf8');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(git('rev-parse', '--show-toplevel').trim());
  // Tracked files and new ones that Git would pick up, so the check works before a commit too.
  const paths = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean);
  const files = new Map();
  for (const path of paths) {
    try {
      files.set(path, load(path));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const found = problems(files);
  if (found.length) { console.error(found.map((x) => `FAIL ${x}`).join('\n')); process.exitCode = 1; }
  else console.log(`PASS ${files.size} current files hold no personal data patterns (Git history is not scanned)`);
}
