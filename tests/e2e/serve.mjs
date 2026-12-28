// Serves dist/ with the real Worker for the browser tests, always starting without an account.
// --local puts no model behind the AI binding, so no test can reach the real account or needs a Cloudflare sign-in.
// Email is in mock mode with an empty key, so no run can send anything or needs a secret.
// The telemetry token is made up, and --test-scheduled adds only /cdn-cgi/local/scheduled, which runs the timer once.
// Wrangler is started with node directly: a nested npm lookup fails under the command shim on some Windows setups.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';

const port = process.argv[2];
// Made up, like all sample data.
const draft = JSON.stringify({ name: 'Prepared', facts: [{ text: 'Likes tea' }, { text: 'Climbs on Sundays' }, { text: 'Not true' }] });
const state = `test-results/server-${port}`;
rmSync(state, { recursive: true, force: true });
const server = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--local', '--ip', '127.0.0.1', '--port', port, '--inspector-port', '0', '--persist-to', state, '--var', `PROFILE_DRAFT:${draft}`, '--var', 'MEMORIA_EMAIL_MODE:mock', '--var', 'RESEND_API_KEY:', '--var', 'ASTRAL_TELEMETRY_TOKEN:made-up-telemetry-token-for-tests-only', '--test-scheduled'], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));
