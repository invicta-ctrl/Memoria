// What a person reads in place of what a machine stored. Cortex sends a readable title, a space and a project when it
// has them; where it does not, a stored title that is only a code (an app, "session" and an id) is never shown.
import { monthName } from './months';

// a map, not an object: a value from outside must not reach anything an object has of its own
const APPS = new Map([['claude-code', 'Claude Code'], ['antigravity', 'Antigravity'], ['gemini-cli', 'Gemini CLI'], ['astral-router', 'Astral Router'], ['claude-duet', 'Claude Duet']]);
const SESSION = /^(claude-code|antigravity|gemini-cli|astral-router|claude-duet)\s+session\s+\S+(\s+#\d+)?$/i;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
// a bare id: a uuid, or eight or more hex signs with a digit among them, so that words like "deadbeef" are left alone
const BARE = new RegExp(`^(session\\s+)?(${UUID}|(?=[a-f]*\\d)[0-9a-f]{8,})(\\s+#\\d+)?$`, 'i');

export const isCode = (title: string): boolean => SESSION.test(title.trim()) || BARE.test(title.trim());

/** The app a record came from, by its own field (already cleaned, empty if none) or a stored session title. */
export function appName(sourceApp: string, title: string): string | undefined {
  const from = (sourceApp || (SESSION.exec(title.trim())?.[1] ?? '')).toLowerCase();
  return from ? (APPS.get(from) ?? titleCase(from)) || undefined : undefined;
}

// the app's own month names: the British short form of September is "Sept", which the time strip does not use
const day = (date: number) => `${new Date(date).getUTCDate()} ${monthName(new Date(date).getUTCMonth()).slice(0, 3)}`;
export const stampTitle = (app: string | undefined, date: number): string => [app ?? 'Conversation', ...(date > 0 && Number.isFinite(date) ? [day(date)] : [])].join(' · ');

const SHORT = new Map(['AI', 'UI', 'UX', 'PWA', 'API', 'CLI', 'MCP'].map((w) => [w.toLowerCase(), w]));
// a folder that was made by a machine: a scratch or local one with its stamp, a uuid, a bare id
const MADE_UP = new RegExp(`^(scratch|local)[-_].*\\d|${UUID}|^(?=[a-f]*\\d)[0-9a-f]{8,}$`, 'i');

/** A folder or app name as a name: Title Case, no hyphens, known short words as written. Empty for a code. */
export function titleCase(name: string): string {
  const text = name.trim();
  if (MADE_UP.test(text)) return '';
  return text
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => SHORT.get(word.toLowerCase()) ?? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}
