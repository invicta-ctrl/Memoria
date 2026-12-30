// Keeps personal data out of Git: people, their paths, their records. It reads check-repo.mjs's secrets too, so that a
// new file is caught before it is tracked. Every hit names a file and a line and never what was found there.
//
//   node scripts/privacy-scan.mjs                        the tracked files, and new ones Git would pick up
//   node scripts/privacy-scan.mjs --commits main..HEAD   what those commits added, said and were signed with
//
// Words that are private to one person, a name or an address, go in .privacy-local.txt at the top of the repository,
// one to a line. Git ignores that file: this one is public and holds none of them.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { linesOf, SECRET_FILE, SECRETS } from './check-repo.mjs';

const PRIVATE_PATHS = /(^|\/)(Plan|02-Areas|00-Inbox|MindCorpus|ChatGPT Archive|90-Imports|founder)\//i;
const DATABASES = /\.(sqlite3?|db|db-wal|db-shm|ldb)$/i;
/** The names Memoria gives the files that hold what a person saved, and what a locked copy is called. */
const COPIES = /(^|\/)memoria-(copy|kept-copy|unreadable-copy|set-aside|notes)-[^/]*$|\.(memoria-)?locked$/i;
const SKIP = /(^|\/)(package-lock\.json|LICENSE)$/;
/** Binary formats the app ships. Any other binary could carry text this scan cannot read, so it is refused. */
const BINARY_OK = /\.(png|jpe?g|webp|woff2|glb|ico)$/i;
const ADDRESS = 'an email address';
const CONTENT = [
  [ADDRESS, /(?<![A-Za-z0-9._%+-])(?!no-?reply@)[A-Za-z0-9._%+-]+@(?!(?:[A-Za-z0-9-]+\.)*(?:example\.(?:com|org|net)|invalid|test|users\.noreply\.github\.com)\b)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/],
  ['a Philippine mobile number', /(?<![\w.+-])(?:\+63[ -]?|0)9\d{2}[ -]?\d{3}[ -]?\d{4}(?![\w.-])/],
  ['a government ID number', /(?<![\w-])(?:\d{4}-\d{4}-\d{4}-\d{4}|\d{2}-\d{7}-\d|\d{3}-\d{3}-\d{3}-\d{3,5})(?![\w-])/],
  ['a home folder path with a user name', /(?:\b[A-Za-z]:[\\/]+Users[\\/]+|(?<![\w.])\/[a-z]\/Users\/|(?<![\w.])\/(?:home|Users)\/)(?!(?:you|name|user|Public|runner|runneradmin)(?![\w.-]))[A-Za-z][\w.-]*/],
  // No Windows path is read past 260 characters: without a limit, a long line of drive letters takes for ever.
  ['a path into a private vault', /\b[A-Za-z]:[\\/]+[^\n"'`<>|]{0,260}?(?:Knowledge Vault|02-Areas|00-Inbox|90-Imports)/],
  // These two span lines. They start at any line: in a file, and among the lines a commit added.
  ['a saved copy of data', /^(?:\{\s*"version"\s*:\s*\d+\s*,\s*"savedAt"|MEMORIA-LOCKED-COPY\r?\n\{)/m],
  // A match does not run past another rule, so the line named is the front matter's own and not an earlier rule.
  ['a person note from the vault', /^---\r?\n(?:(?!---[ \t]*\r?\n).*\r?\n)*?[ \t]*type:\s*person\b/m],
  ['a web address that names a person', /https:\/\/[A-Za-z0-9-]+\.[A-Za-z0-9-]+\.workers\.dev/],
];

/**
 * The one exception the owner has allowed, and no wider than this: the app's own web address holds his name, and these
 * two files must hold the address. (tauri.conf.json did until the calls moved into Rust; older commits have it.)
 * The address is pinned by its digest, so that this file does not hold the name and no other host passes.
 */
const ALLOWED = { files: /^src-tauri\/(src\/net\.rs|tauri\.conf\.json)$/, address: /https:\/\/[A-Za-z0-9-]+\.[A-Za-z0-9-]+\.workers\.dev/g };
const PINNED = '3a8e2596bf414a0dc72a43d38e4a54338e0a7a9cbb8c67a1c7bae672b40e10be';
const isOurs = (address) => createHash('sha256').update(address.toLowerCase()).digest('hex') === PINNED;
/** The same address in the one older commit that held it elsewhere. History is not rewritten. */
const ALLOWED_THEN = new Set(['5aef04863180ea58e7f886408e9e66a9472994f6786a636cc22b5c985ff4b1ed:src/desktop/DesktopHost.tsx']);
const excused = (path, text, commit) =>
  ALLOWED.files.test(path) || ALLOWED_THEN.has(`${commit}:${path}`) ? text.replace(ALLOWED.address, (address) => (isOurs(address) ? 'https://the-address' : address)) : text;

const escaped = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = (listed) => [...CONTENT, ...SECRETS, ...listed.map((word) => ['a word listed as private', new RegExp(escaped(word), 'i')])];

const named = (path) => [
  [PRIVATE_PATHS, 'this folder is private and must not be committed'],
  [DATABASES, 'a database must not be committed'],
  [COPIES, 'a saved copy of data must not be committed'],
  [SECRET_FILE, 'this kind of file can hold secrets'],
].flatMap(([pattern, why]) => (pattern.test(path) ? [`${path}: ${why}`] : []));

/** `files` maps each path to its text, or to null when it is binary. `listed`: the words of the local list. */
export function problems(files, listed = []) {
  const found = [];
  for (const [path, text] of files) {
    found.push(...named(path));
    if (text === null && !BINARY_OK.test(path) && !DATABASES.test(path)) found.push(`${path}: is a binary file this scan cannot read`);
    if (text === null || SKIP.test(path)) continue;
    const read = excused(path, text);
    for (const [kind, pattern] of patterns(listed)) for (const line of linesOf(read, pattern)) found.push(`${path}:${line}: looks like it contains ${kind}`);
  }
  return found;
}

/** Where the allowed exception is used, so that a run never says there was nothing. */
export const exceptions = (files) =>
  [...files].flatMap(([path, text]) =>
    text !== null && ALLOWED.files.test(path) ? text.split('\n').flatMap((line, i) => (line.match(ALLOWED.address)?.some(isOurs) ? [`${path}:${i + 1}`] : [])) : []);

const personal = (address) => !/^no-?reply@|@(users\.noreply\.github\.com|github\.com|example\.(com|org|net))$/i.test(address);

const ESCAPES = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };

/** A path git has put in quotes, the C way: it does so for a quote, a backslash or a control character in a name. */
function unquoted(path) {
  const bytes = [];
  for (const [, octal, escaped, plain] of path.matchAll(/\\([0-7]{3})|\\(.)|([^\\]+)/g)) {
    if (octal) bytes.push(Buffer.from([parseInt(octal, 8)]));
    else bytes.push(Buffer.from(plain ?? ESCAPES[escaped] ?? escaped));
  }
  return Buffer.concat(bytes).toString('utf8');
}

/** Lines added side by side, as one text each: two places in a file are never read as one. */
function runs(lines) {
  const found = [];
  for (const [number, text] of lines) {
    const last = found.at(-1);
    if (last && number === last.from + last.lines.length) last.lines.push(text);
    else found.push({ from: number, lines: [text] });
  }
  return found;
}

/** The added lines of a diff, each file with the number each line has in it. */
function added(diff) {
  const files = new Map();
  let path = null;
  let line = 0;
  // Inside a hunk every "+" is an added line; before the first one, "+++" is the file's own header.
  let hunk = false;
  for (const row of diff.split('\n')) {
    if (row.startsWith('diff --git ')) {
      const quoted = / "b\/((?:[^"\\]|\\.)*)"$/.exec(row);
      path = quoted ? unquoted(quoted[1]) : row.slice(row.lastIndexOf(' b/') + 3);
      hunk = false;
      files.set(path, { lines: [], binary: false });
    } else if (path === null) continue;
    else if (row.startsWith('Binary files ')) files.get(path).binary = !row.endsWith('/dev/null differ');
    else if (row.startsWith('@@')) {
      line = Number(/\+(\d+)/.exec(row)?.[1] ?? 0);
      hunk = true;
    } else if (hunk && row.startsWith('+')) files.get(path).lines.push([line++, row.slice(1)]);
  }
  return files;
}

/** `log` is what `git log` printed with the format in the run below: one record for each commit. */
export function commitProblems(log, listed = []) {
  const found = [];
  for (const record of log.split('\u0001').slice(1)) {
    const [head, diff = ''] = record.split('\u0002');
    const [hash, author, committer, message = ''] = head.split('\u001f');
    const say = (what) => found.push(`${hash.slice(0, 7)}: ${what}`);
    if ([author, committer].some(personal)) say('its author or committer address is a personal one');
    for (const [kind, pattern] of patterns(listed)) if (pattern.test(message)) say(`its message looks like it contains ${kind}`);
    for (const [path, file] of added(diff)) {
      for (const why of named(path)) say(why);
      if (file.binary && !BINARY_OK.test(path) && !DATABASES.test(path)) say(`${path}: is a binary file this scan cannot read`);
      if (SKIP.test(path)) continue;
      // Each run of added lines is read as one text, so that what spans lines is seen.
      for (const { from, lines } of runs(file.lines)) {
        const read = excused(path, lines.join('\n'), hash);
        for (const [kind, pattern] of patterns(listed)) for (const at of linesOf(read, pattern)) say(`${path}:${from + at - 1}: looks like it contains ${kind}`);
      }
    }
  }
  return found;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });

function load(path) {
  if (!lstatSync(path).isFile()) return null;
  const data = readFileSync(path);
  return data.includes(0) ? null : data.toString('utf8');
}

function localList() {
  const file = '.privacy-local.txt';
  return existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')) : [];
}

function report(found, passed) {
  if (found.length) {
    console.error(found.map((x) => `FAIL ${x}`).join('\n'));
    process.exitCode = 1;
  } else console.log(passed);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(git('rev-parse', '--show-toplevel').trim());
  const listed = localList();
  if (process.argv[2] === '--commits') {
    const range = process.argv[3] ?? 'HEAD';
    // quotepath off: a name that is not plain ASCII comes as it is.
    const log = git('-c', 'core.quotepath=false', 'log', '--no-color', '--no-renames', '--diff-merges=off', '--unified=0', '--patch', '--format=%x01%H%x1f%ae%x1f%ce%x1f%B%x02', range, '--');
    report(commitProblems(log, listed), `PASS ${log.split('\u0001').length - 1} commits hold no personal data or secret patterns (the address in two files is the allowed exception)`);
  } else {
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
    const allowed = exceptions(files);
    for (const at of allowed) console.log(`EXCEPTION ${at}: the web address holds the owner's name (allowed by the owner)`);
    report(problems(files, listed), `PASS ${files.size} current files: ${allowed.length ? `${allowed.length} allowed exception, nothing else` : 'no personal data patterns'} (history: --commits)`);
  }
}
