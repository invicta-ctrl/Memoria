// Deletes remote branches whose work is already merged into the default branch.
// A branch goes only if its latest commit belongs to a pull request that was merged into the default branch.
// It stays if it is the default or a protected branch, an open pull request uses it (as source or target), it has
// commits added after the merge, or it is a new branch that still points at a commit on the default branch.
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Decides one branch. `pulls` are the pull requests that contain the branch's latest commit. */
export function decide(branch, { defaultBranch, openPulls, pulls }) {
  const { name, sha } = branch;
  if (name === defaultBranch) return { prune: false, reason: 'default branch' };
  if (branch.protected) return { prune: false, reason: 'protected branch' };
  const open = openPulls.find((p) => p.head.ref === name || p.base.ref === name);
  if (open) return { prune: false, reason: `used by open pull request #${open.number}` };
  const merged = pulls.filter((p) => p.merged_at && p.base.ref === defaultBranch);
  const own = merged.find((p) => p.head.ref === name && p.head.sha === sha);
  if (own) return { prune: true, reason: `merged in #${own.number}` };
  if (merged.some((p) => p.merge_commit_sha === sha)) return { prune: false, reason: 'new branch with no work of its own yet' };
  if (merged.length) return { prune: true, reason: `additional branch, its work was merged in #${merged[0].number}` };
  return { prune: false, reason: 'has work that is not merged' };
}

export async function run({ api, defaultBranch, dryRun, log }) {
  const all = async (path) => {
    const items = [];
    for (let page = 1; ; page += 1) {
      const batch = await api('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
      items.push(...batch);
      if (batch.length < 100) return items;
    }
  };
  const ref = (name) => name.split('/').map(encodeURIComponent).join('/');
  const branches = await all('/branches');
  const openPulls = await all('/pulls?state=open');
  for (const { name, commit, protected: isProtected } of branches) {
    const pulls = name === defaultBranch ? [] : await all(`/commits/${commit.sha}/pulls`);
    const { prune, reason } = decide({ name, sha: commit.sha, protected: isProtected }, { defaultBranch, openPulls, pulls });
    if (!prune) { log(`Kept ${name}: ${reason}`); continue; }
    if (dryRun) { log(`Would delete ${name} (${commit.sha}): ${reason}`); continue; }
    // Read it again, so that a push made since the listing is never lost.
    const now = await api('GET', `/git/ref/heads/${ref(name)}`, { allow404: true });
    if (!now) { log(`Already gone ${name}: ${reason}`); continue; }
    if (now.object.sha !== commit.sha) { log(`Kept ${name}: it changed during this run`); continue; }
    await api('DELETE', `/git/refs/heads/${ref(name)}`);
    log(`Deleted ${name} (${commit.sha}): ${reason}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_REPOSITORY, GH_TOKEN, GITHUB_API_URL = 'https://api.github.com', GITHUB_STEP_SUMMARY, DRY_RUN } = process.env;
  if (!GITHUB_REPOSITORY || !GH_TOKEN) throw new Error('GITHUB_REPOSITORY and GH_TOKEN are required');
  const api = async (method, path, { allow404 = false } = {}) => {
    const res = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
      method, headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' },
    });
    if (res.status === 404 && allow404) return null;
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  };
  const { default_branch: defaultBranch } = await api('GET', '');
  await run({
    api, defaultBranch, dryRun: DRY_RUN === 'true',
    log: (line) => { console.log(line); if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `- ${line}\n`); },
  });
}
