// Fails when a raw color value appears in src/ outside src/styles/theme.css. Run: node scripts/check-tokens.mjs [root]
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const TOKEN_FILE = 'src/styles/theme.css';
const NAMED = 'white|black|red|green|blue|yellow|orange|purple|violet|pink|brown|gray|grey|silver|gold|cyan|magenta|teal|navy|maroon|lime|olive|indigo|crimson|coral|salmon';

const PALETTE = 'slate|gray|zinc|neutral|stone|taupe|mauve|mist|olive|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const UTILITY = 'bg|text|border(?:-[trblxyse])?|outline|ring(?:-offset)?|fill|stroke|from|via|to|shadow|accent|caret|decoration|divide|placeholder';

const RULES = [
  { name: 'hex color', pattern: /(?<!&)#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi },
  { name: 'color function', pattern: /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\s*\(|(?<![\w-])color\(\s*(?:from|srgb|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz)/g },
  { name: 'numeric color', files: /\.[cm]?[jt]sx?$/, pattern: /\b0x[0-9a-f]{6}\b/gi },
  { name: 'named color', files: /\.css$/, pattern: new RegExp(`(?<![\\w-])(?:color|background(?:-color|-image)?|border(?:-[a-z]+)*|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color)\\s*:[^;{}]*?(?<![\\w-])(?:${NAMED})(?![\\w-])`, 'gi') },
  { name: 'named color', files: /\.[cm]?[jt]sx?$/, pattern: new RegExp(`(?<![\\w-])(?:color|background|backgroundColor|borderColor|fill|stroke|fillStyle|strokeStyle)\\s*[:=]\\s*\\{?\\s*["'\`](?:${NAMED})["'\`]`, 'gi') },
  { name: 'Tailwind palette class', pattern: new RegExp(`(?<![\\w-])(?:${UTILITY})-(?:(?:${PALETTE})-\\d{2,3}|white|black)(?![\\w-])`, 'g') },
];

/** `files` maps paths relative to the repository root to their text. */
export function violations(files) {
  const found = [];
  for (const [path, text] of files) {
    if (path === TOKEN_FILE) continue;
    for (const { name, pattern, files: only } of RULES) {
      if (only && !only.test(path)) continue;
      for (const match of text.matchAll(pattern)) {
        const line = text.slice(0, match.index).split('\n').length;
        found.push(`${path}:${line}: raw ${name} "${match[0].trim()}". Add a token in ${TOKEN_FILE} and use it.`);
      }
    }
  }
  return found;
}

function load(root) {
  const files = new Map();
  for (const entry of readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(css|[cm]?[jt]sx?|json|svg|html)$/i.test(entry.name)) continue;
    const full = join(entry.parentPath, entry.name);
    files.set(relative(root, full).replaceAll('\\', '/'), readFileSync(full, 'utf8'));
  }
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = load(resolve(process.argv[2] ?? '.'));
  const found = violations(files);
  if (found.length) { console.error(found.map((x) => `FAIL ${x}`).join('\n')); process.exitCode = 1; }
  else console.log(`PASS ${files.size} source files use tokens only`);
}
