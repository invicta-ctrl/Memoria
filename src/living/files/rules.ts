// What of a folder or an import may be read, and how a file's bytes become the words that are quoted.

export const MAX_FILE = 1024 * 1024;
export const MAX_FILES = 5000;
export const MAX_BYTES = 60 * 1024 * 1024;

/** The folder directly inside the connected one that a file is under, or '' for a file at the top. */
export const topOf = (path: string): string => path.slice(0, Math.max(0, path.indexOf('/')));

export const isTextName = (name: string): boolean => /\.(md|markdown|txt)$/i.test(name);

/** Hidden, installed code, or a name that says it holds a secret or a key. Holds for folders and files alike. */
export function isKeptOut(name: string): boolean {
  return (
    name.startsWith('.') ||
    /^node_modules$/i.test(name) ||
    /secret|token|password|credential/i.test(name) ||
    /\.(env|pem|key|crt|cer|csr|der|p7b|p12|pfx|jks|keystore|ppk|asc|gpg|pgp|kdbx|ovpn)(\.|$)/i.test(name) ||
    /(^|[^a-z])(id_(rsa|dsa|ecdsa|ed25519)|(private|api|ssh|signing)[ _-]?keys?)($|[^a-z])/i.test(name)
  );
}

/** The file's text, or null when it is not text, or is a key or a certificate under another name. */
export function decodeText(buffer: ArrayBuffer): string | null {
  const [a, b] = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  const encoding = a === 0xff && b === 0xfe ? 'utf-16le' : a === 0xfe && b === 0xff ? 'utf-16be' : 'utf-8';
  let text: string;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(buffer);
  } catch {
    return null;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000e-\u001f]/.test(text)) return null;
  return /-----BEGIN [A-Z0-9 ]*(PRIVATE KEY|CERTIFICATE)/.test(text) ? null : text;
}

/** A leading block between "---" lines that opens with a "key:" line, or is empty. */
const FRONT = /^---[ \t]*\n(?:([\w.-]+[ \t]*:[\s\S]*?)\n)?(?:---|\.\.\.)[ \t]*(?:\n|$)/;

function realDate(front: string): string | undefined {
  const found = /^date[ \t]*:[ \t]*["']?(\d{4})-(\d{2})-(\d{2})(?:[T ][^"'#\n]*)?["']?[ \t]*(?:#.*)?$/im.exec(front);
  if (!found) return undefined;
  const [, y, m, d] = found;
  const day = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return day.toISOString().slice(0, 10) === `${y}-${m}-${d}` ? `${y}-${m}-${d}` : undefined;
}

/** Marks inside a line that only change how it looks. Code between backticks is left as it is. */
const inline = (line: string): string =>
  line
    .split(/(`[^`]*`)/)
    .map((part) =>
      part.length > 1 && part.startsWith('`') && part.endsWith('`')
        ? part.slice(1, -1)
        : part
            .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
            // A web address is kept beside its words, since a line may rest on it.
            .replace(/(?<!\[)\[([^[\]]+)\]\(\s*<?([^)\s>]*)>?[^)]*\)/g, (_, words: string, to: string) => (/^https?:/i.test(to) && to !== words ? `${words} (${to})` : words))
            .replace(/<(https?:[^>\s]+)>/g, '$1')
            .replace(/(?<![\p{L}\p{N}*])(\*{1,3})(?=\S)([^*]*?\S)\1(?![\p{L}\p{N}*])/gu, '$2')
            .replace(/(?<![\p{L}\p{N}_])(_{1,3})(?=\S)([^_]*?\S)\1(?![\p{L}\p{N}_])/gu, '$2')
            .replace(/==(?=\S)([^=]*?\S)==/g, '$1')
            .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, '$1'),
    )
    .join('');

/**
 * A file's words, and the date its front matter gives when that is a real one. Headings, lists and task boxes stay,
 * because the copy rules read them; #tags and [[links]] stay as typed.
 */
export function clean(raw: string): { text: string; date?: string } {
  let text = raw.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const front = FRONT.exec(text);
  const date = front?.[1] ? realDate(front[1]) : undefined;
  if (front) text = text.slice(front[0].length);
  let fence = '';
  const lines: string[] = [];
  for (const line of text.replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    const mark = /^\s*(```|~~~)/.exec(line)?.[1];
    if (mark && (!fence || fence === mark)) {
      fence = fence ? '' : mark;
      continue;
    }
    if (fence) lines.push(line);
    // Rules, underlines of headings and the row under a table's head.
    else if (/^\s*([-*_])(\s*\1){2,}\s*$|^\s*=+\s*$|^\s*\|?\s*:?-{2,}:?\s*(\|[\s:|-]*)$/.test(line)) lines.push('');
    else lines.push(inline(line));
  }
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), ...(date ? { date } : {}) };
}
