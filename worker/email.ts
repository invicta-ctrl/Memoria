// The emails Memoria sends, through Resend's HTTP API with a plain fetch. Nothing here is logged: not an address,
// not a code, not the key and not what Resend answers.
import type { DeviceKind } from '../src/core/account-api';

export interface EmailEnv {
  /** A secret. */
  RESEND_API_KEY?: string;
  /** The verified sender, such as "Memoria <memoria@example.com>". */
  MEMORIA_EMAIL_FROM?: string;
  /** 'mock' on this machine and in the tests: nothing is sent and the code is always the same. */
  MEMORIA_EMAIL_MODE?: string;
}

export interface Mail { subject: string; text: string; html: string }

const HERE = ['127.0.0.1', 'localhost'];
const TIMEOUT = 10_000;

/**
 * How mail goes from the host this request came to; null when email is off. Mock needs all three: the mode, no key,
 * and this machine. So a real host never takes the mock code, and this machine never sends while the mode says mock.
 */
export function mailMode(env: EmailEnv, hostname: string): 'mock' | 'live' | null {
  if (env.MEMORIA_EMAIL_MODE === 'mock' && HERE.includes(hostname)) return env.RESEND_API_KEY ? null : 'mock';
  return env.RESEND_API_KEY && env.MEMORIA_EMAIL_FROM ? 'live' : null;
}

/** One try, within a time limit. False when it was not taken. */
export async function sendMail(env: EmailEnv, to: string, mail: Mail): Promise<boolean> {
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
        'User-Agent': 'memoria',
      },
      body: JSON.stringify({ from: env.MEMORIA_EMAIL_FROM, to: [to], ...mail }),
      signal: AbortSignal.timeout(TIMEOUT),
      redirect: 'manual',
    });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

/** Every word here is our own, so nothing in it needs escaping. */
const written = (subject: string, lines: string[]): Mail => ({ subject, text: lines.join('\n\n'), html: lines.map((line) => `<p>${line}</p>`).join('') });

export const codeMail = (code: string, minutes: number): Mail =>
  written('Your Memoria code', [`Your code is ${code}`, `It works once, for ${minutes} minutes.`, 'If you did not ask for it, you can ignore this email.']);

const DEVICES: Record<DeviceKind, string> = { pc: 'A computer', phone: 'A phone', tablet: 'A tablet' };
const when = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });

/** To the address that was there before. The new one is not said. */
export const changedMail = (now: Date): Mail =>
  written('Your Memoria email address was changed', [`The email address of your Memoria was changed on ${when.format(now)} (UTC). Codes no longer come here.`, 'If that was not you, sign in with your passphrase or your recovery code and set a new passphrase.']);

export const codesOffMail = (): Mail =>
  written('Memoria codes are off until tomorrow', ['Too many wrong codes were tried for your Memoria, so codes are off until tomorrow (UTC).', 'Sign in with your passphrase. Your recovery code works too.']);

export const erasedMail = (now: Date): Mail =>
  written('Your Memoria was erased', [`Someone signed in to your Memoria erased it on ${when.format(now)} (UTC): the account and everything on the server.`, 'If that was not you, set it up again with the claim code, or tell whoever looks after it, at once.']);

export const deviceMail = (kind: DeviceKind | null, now: Date): Mail =>
  written('A new sign-in to Memoria', [`${kind ? DEVICES[kind] : 'A device'} signed in to your Memoria on ${when.format(now)} (UTC).`, 'If that was not you, set a new passphrase now. That signs every other device out.']);


/** An alert says what stopped and when, and nothing of the PC itself. */
export const outageMail = (silent: boolean, now: Date): Mail =>
  written(silent ? 'Memoria: your PC has stopped reporting' : 'Memoria: your PC Bridge is down', [
    silent ? `Memoria has not heard from your PC for over 3 minutes, as of ${when.format(now)} (UTC). It may be off or without internet.` : `Your PC reports that its PC Bridge is down, as of ${when.format(now)} (UTC).`,
    'Open Memoria, then Core, to see how it stands.',
  ]);

export const recoveryMail = (now: Date): Mail =>
  written('Memoria: your PC is back', [`Your PC is reporting again and its PC Bridge is up, as of ${when.format(now)} (UTC).`]);
