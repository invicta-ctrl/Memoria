// Keys, tokens, passwords and other credentials are never sent. A copy of Cortex's src/secrets.ts at 885dae2: the same
// rules and the same test cases (tests/unit/secrets*.test.ts). Change both together. The app and the Worker both use it.
//
// Sure: the shape, or the name beside it, says it is a credential. It is replaced by a mark that keeps none of it; the
// rest of the text stays.
// Unsure: it may be one. The text is left as it is, and whoever would send or show it keeps it back and lists it.
//
// Every pattern here must stay linear on a long text: match a plain run first and test it after, never look ahead over
// an unbounded run from each place it could start.

export interface Secrets {
  text: string;
  /** The kinds taken out. */
  removed: string[];
  /** The kinds it may hold. */
  unsure: string[];
}

const mark = (kind: string) => `[key removed: ${kind}]`;

/**
 * A whole private key block, or a header with key material after it where the end was cut off. The line ends may be
 * written out ("\n"), as they are inside JSON.
 */
const PEM_KEY = String.raw`[A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----`;
const KEY_BLOCK = new RegExp(String.raw`-----BEGIN ${PEM_KEY}(?:[\s\S]{0,20000}?-----END ${PEM_KEY}|(?:(?:\s|\\[nr])*[A-Za-z0-9+/=]{16,})+)`, "g");
const PUTTY = /\b(Private-Lines:[ \t]*\d+)(?:\s+[A-Za-z0-9+/=]{16,})+/g;

/** Where a key may start: not inside a word, but right after a written-out line end ("\n") too. */
const START = String.raw`(?:(?<![A-Za-z0-9])|(?<=\\[nrt]))`;
/** Shapes their makers give their own keys. The third part, where there is one, must also hold for the whole match. */
const PROVIDER: ReadonlyArray<readonly [string, RegExp, ((found: string) => boolean)?]> = ([
  ["anthropic-key", "sk-ant-[A-Za-z0-9_-]{20,}"],
  // What tells a key from a made-up name that starts with "sk-": the prefix its maker gives it, or an unbroken run of
  // 16 that has a digit or both cases in it.
  ["openai-key", "sk-[A-Za-z0-9_-]{20,}", (found) => /^sk-(?:proj|live|test)-/.test(found)
    || (/[A-Za-z0-9]{16}/.test(found) && (/\d/.test(found) || (/[a-z]/.test(found) && /[A-Z]/.test(found))))],
  ["mapbox-token", "sk\\.eyJ[A-Za-z0-9_-]{16,}\\.[A-Za-z0-9_-]{16,}"],
  ["github-token", "(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})"],
  ["aws-key", "(?:AKIA|ASIA)[0-9A-Z]{16}(?![0-9A-Za-z])"],
  ["google-key", "(?:AIza[0-9A-Za-z_-]{35}|AQ\\.Ab[0-9A-Za-z_-]{30,})"],
  ["google-token", "(?:ya29\\.[0-9A-Za-z_-]{30,}|1//0[0-9A-Za-z_-]{30,})"],
  ["google-secret", "GOCSPX-[0-9A-Za-z_-]{20,}"],
  ["slack-token", "(?:xox[a-z](?:\\.xox[a-z])?-[0-9A-Za-z-]{10,}|xapp-\\d-[0-9A-Za-z-]{20,})"],
  ["slack-webhook", "hooks\\.slack\\.com/(?:services|workflows|triggers)/[0-9A-Za-z/_-]{20,}"],
  ["discord-webhook", "discord(?:app)?\\.com/api/(?:v\\d+/)?webhooks/\\d{15,}/[0-9A-Za-z_-]{40,}"],
  ["discord-token", "[MNO][A-Za-z0-9_-]{22,27}\\.[A-Za-z0-9_-]{6}\\.[A-Za-z0-9_-]{27,}"],
  ["stripe-key", "(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{16,}"],
  ["elevenlabs-key", "sk_[0-9a-f]{40,}"],
  ["npm-token", "npm_[A-Za-z0-9]{36}"],
  ["pypi-token", "pypi-AgE[A-Za-z0-9_-]{30,}"],
  ["docker-token", "dckr_(?:pat|oat)_[A-Za-z0-9_-]{20,}"],
  ["huggingface-token", "hf_[A-Za-z0-9]{30,}"],
  ["replicate-token", "r8_[A-Za-z0-9]{30,}"],
  ["groq-key", "gsk_[A-Za-z0-9]{40,}"],
  ["xai-key", "xai-[A-Za-z0-9]{40,}"],
  ["perplexity-key", "pplx-[A-Za-z0-9]{32,}"],
  ["nvidia-key", "nvapi-[A-Za-z0-9_-]{40,}"],
  ["linear-key", "lin_(?:api|oauth)_[A-Za-z0-9]{30,}"],
  ["notion-token", "(?:ntn_[A-Za-z0-9]{30,}|secret_[A-Za-z0-9]{40,})"],
  ["figma-token", "figd_[A-Za-z0-9_-]{30,}"],
  ["airtable-token", "pat[A-Za-z0-9]{14}\\.[0-9a-f]{40,}"],
  ["atlassian-token", "AT[AC]TT3[A-Za-z0-9_=-]{40,}"],
  ["postman-key", "PMAK-[A-Za-z0-9]{20,}-[A-Za-z0-9]{30,}"],
  ["sentry-token", "sntry[su]_[A-Za-z0-9+/=_-]{30,}"],
  ["databricks-token", "dapi[0-9a-f]{32}"],
  ["supabase-key", "(?:sbp_[0-9a-f]{40}|sb_secret_[A-Za-z0-9_-]{20,})"],
  ["vercel-token", "vc[pkair]_[A-Za-z0-9]{24,}"],
  ["tailscale-key", "tskey-[a-z]+-[A-Za-z0-9-]{20,}"],
  ["resend-key", "re_[A-Za-z0-9]{8}_[A-Za-z0-9]{20,}"],
  ["age-key", "AGE-SECRET-KEY-1[0-9A-Z]{50,}"],
  ["mailgun-key", "key-[0-9a-f]{32}(?![0-9a-f])"],
  ["twilio-key", "SK[0-9a-f]{32}(?![0-9a-f])"],
  ["square-token", "sq0(?:atp|csp|idp)-[A-Za-z0-9_-]{22,}"],
  ["doppler-token", "dp\\.(?:pt|st|ct|sa|scim|audit)\\.[A-Za-z0-9._-]{40,}"],
  ["vault-token", "hvs\\.[A-Za-z0-9_-]{24,}"],
  ["grafana-token", "gl(?:sa|c)_[A-Za-z0-9+/=_]{32,}"],
  ["fly-token", "fm\\d_[A-Za-z0-9+/=_-]{40,}"],
  ["planetscale-token", "pscale_(?:tkn|pw|oauth)_[A-Za-z0-9._-]{30,}"],
  ["sendgrid-key", "SG\\.[A-Za-z0-9_-]{20,}\\.[A-Za-z0-9_-]{30,}"],
  ["telegram-token", "\\d{8,10}:AA[A-Za-z0-9_-]{32,}"],
  ["cloudflare-token", "cf(?:k|ut|at|ast)_[A-Za-z0-9]{40,}"],
  ["gitlab-token", "(?:glpat|gldt|glrt|glptt|glcbt|glft|glimt|glagent|gloas)-[A-Za-z0-9_-]{20,}(?:\\.[A-Za-z0-9_-]+)*"],
  ["shopify-token", "shp(?:at|ca|pa|ss|ua|tka)_[A-Za-z0-9]{32,}"],
  ["digitalocean-token", "do[opr]_v1_[A-Za-z0-9]{40,}"],
  ["webhook-secret", "whsec_[A-Za-z0-9+/=]{24,}"],
  ["fal-key", "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}:[0-9a-f]{32}(?![0-9a-f])"],
  ["jwt", "eyJ[A-Za-z0-9_-]{8,}\\.eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}"],
  ["jwt", "eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}"],
] as Array<[string, string, ((found: string) => boolean)?]>).map(([kind, shape, holds]) => [kind, new RegExp(START + shape, "g"), holds] as const);

const BEARER = /\b(Bearer[ \t]+)([A-Za-z0-9._~+/=-]{20,})/gi;
const BASIC = /\b(Authorization["'\\]{0,3}[ \t]*[:=][ \t]*["'\\]{0,3}Basic[ \t]+)([A-Za-z0-9+/]{16,}={0,2})/gi;
/** Any other value of the header, with or without a scheme before it. */
const AUTHORIZATION = /\b(Authorization["'\\]{0,3}[ \t]*[:=][ \t]*["'\\]{0,3}(?:[A-Za-z][A-Za-z-]{2,20}[ \t]+)?)([^\s"'\\,;<>{}$[\]()]{16,})/gi;
const COOKIE = /\b((?:set-)?cookie["'\\]{0,3}[ \t]*:[ \t]*)([^\r\n]{8,8000})/gi;
/** `curl -u name:password` */
const CURL_USER = /(\bcurl\b[^\r\n]{0,400}?[ \t](?:-u|--user|--proxy-user)[ \t=]+["']?[^\s:"']{1,80}:)([^\s"']{4,200})/gi;
/** scheme://user:password@host, and scheme://token@host */
const CONNECTION = /\b([a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@"']{0,100}:)([^\s/@"'<>{}]{3,200})@/gi;
/** A link that carries its own permission. */
const SIGNED = /([?&](?:sig|signature|x-amz-signature|x-amz-security-token|code)=)([A-Za-z0-9%+/_.~-]{24,})/gi;
const TOKEN_AT = /\b([a-z][a-z0-9+.-]{1,20}:\/\/)([A-Za-z0-9_-]{20,200})@/gi;

// A name such as "API key", what ties a value to it, and the value. Each part is matched where the one before it ended.

const WORD = /(?:key|token|secret|password|passwd|passphrase|passcode|pwd|credential|pass|pw|pin|otp)s?(?![a-z])/gi;
/** What stands before "key", "token" or "secret" and makes it a credential. */
const QUALIFIER = /(?:^|[^a-z])(?:[a-z0-9]*[_.-])*(?:api|access|private|secret|client|auth|refresh|session|webhook|signing|encryption|bearer|master|deploy(?:ment)?|account|admin|root|jwt|ssh|bot|hmac|consumer|subscription|license|licence|activation|product|security|recovery|wifi|service[ _-]?role|shared[ _-]?access|personal[ _-]?access)[ _-]?$/i;
const GLUED = /(?:api|access|private|secret|client|auth|refresh|session|webhook|signing|encryption|bearer|master|account|admin|jwt)$/i;
/** Keys that open nothing. */
const ORDINARY = /(?:^|[^a-z])(?:public|publishable|anon|primary|foreign|cache|sort|partition|idempotency|hot|shortcut|map|object|dict|dictionary|translation|i18n|row|group|react|unique|index|composite|natural|surrogate|lookup|registry|storage|query|arrow|enter|escape|pub|hash|config|setting|settings|json|meta|metadata|data|event|item|list|node|route|state|parent|child|field|column|col|dedupe|sync|bucket|s3|design|csrf|xsrf|next[ _-]?page|page|max|min|total|input|output|prompt|completion|cached|reasoning)[ _-]?$|(?:public|publishable|anon|primary|foreign|cache|idempotency)[ _-]?(?:api|access|client|session)?[ _-]?$/i;
/** After the name: what kind of it, as in SECRET_KEY_BASE or API_KEY_2. Not a count, a limit or a file of it. */
const SUFFIX = /(?:[_-][A-Za-z0-9]{1,20}){1,3}(?=[*_`"'\\]{0,3}[ \t]*[:=])/y;
const NOT_THE_VALUE = /(?:^|[_-])(?:hash|hashes|count|counts|limit|limits|id|ids|name|names|type|types|length|len|url|uri|path|file|files|dir|expiry|expires|expiration|at|ttl|usage|max|min|size|index|budget|prefix|field|policy|placeholder|label|ref|env|var|required|enabled|used|left|total|cost|price|per|sha|sha256|fingerprint|algorithm|alg|kind|status|version)(?:$|[_-])/i;
/** Markdown, a quote or a tag that may close around a name, and a word or two on it: "API key (production)". */
const CLOSE = /[*_`"'\\\]]{0,4}(?:<\/(?!t[dh]\b)[a-z0-9]{1,10}>){0,2}(?:[ \t]*\([^()\r\n]{1,40}\))?(?:[ \t]+for[ \t]+[A-Za-z0-9 ._-]{1,30}(?=[:=]))?/iy;
const TIES: ReadonlyArray<readonly [Tie, RegExp]> = [
  ["assign", /[ \t]*(?:=>|->|\u2192|:=|[:\uFF1A\uFF1D]|={1,3})[*_]{0,3}[ \t]*(?:(?:\r?\n|\\n)[ \t]*){0,2}/y],
  ["cell", /[ \t]*\|[ \t]*|<\/t[dh]>\s{0,20}<t[dh][^<>]{0,80}>/iy],
  ["is", /(?:[ \t]+(?:ko|mo|niya|namin|natin|nila|ninyo))?[ \t]+(?:is|was|are|ay)(?:[ \t]+now)?[ \t]*:?[ \t]+(?:(?:\r?\n)[ \t]*)?/iy],
  ["dash", /[ \t]+[-\u2013\u2014][ \t]+/y],
  ["line", /[ \t]*(?:\r?\n[ \t]*){1,2}/y],
];
type Tie = "assign" | "cell" | "is" | "dash" | "line" | "flag";
const SPACES = /[ \t]+/y;
/** What may stand before the value: a quote mark, a list dash, a code fence, a YAML block, a bracket or a tag. */
const LEAD = /(?:(?:[>+*\u2022]|-)[ \t]+)?(?:```[a-z]{0,12}\r?\n[ \t]*)?(?:\|[-+]?[ \t]*\r?\n[ \t]*)?(?:\([ \t]*(?:\r?\n[ \t]*)?)?(?:<(?:code|b|strong|span|input|pre)[^<>]{0,80}>){0,2}/iy;
const OPEN = /[*`"'\\]{0,4}/y;
const PLAIN = /[^\s"'`<]{1,8192}/y;
const QUOTED: Record<string, RegExp> = { '"': /[^"\r\n]{1,4096}/y, "'": /[^'\r\n]{1,4096}/y, "`": /[^`\r\n]{1,4096}/y };
const LINE_REST = /[A-Za-z -]{1,160}(?=["'`]?[ \t]*(?:[\r\n]|\\n|$))/y;
/** What people write in place of a password. */
const REMARK = /^(?:nakalimutan|nakalimot|nawala|binago|pinalitan|forgot(?:ten)?|unknown|missing|expired|changed|rotated|protected|encrypted|stored|disabled|enabled|invalid|incorrect|correct|needed|empty|saved|private|secure|prompt|value|field|input|hashed|unchanged)$/i;
/** What ends a sentence, a list or a table cell rather than a value. */
const TAIL = /(?:[\\,;.)\]}|]|\*{2,}|__)+$/;

/** "key is x", with no word before "key" to say what kind: only a value that can be nothing else is taken. */
const BARE_KEY = /\b(key[*_`"']{0,3}[ \t]+(?:is|was|ay)[ \t]+[*`"']{0,3})([A-Za-z0-9_-]{24,200})(?![A-Za-z0-9_\/\\-]|\.[A-Za-z0-9])/gi;
/** A long run that stands alone: not part of a path, a link or a dotted name. A written-out line end may stand beside it. */
const RUN = /(?:(?<![A-Za-z0-9_.\/\\-])|(?<=\\[nrt]))[A-Za-z0-9_-]{24,}(?![A-Za-z0-9_\/-]|\\(?![nrt"'\\])|\.[A-Za-z0-9])/g;
const KEY_WORD = /(?<![a-z])(?:key|token|secret|credential|password|bearer|cloudflare)s?(?![a-z])|(?:api|access|auth|secret|client|private)[ _-]?(?:key|token)/i;
/** Before a hex run, which is otherwise a hash. */
const NAMED = /(?<![a-z])(?:(?:api|access|auth|secret|client|private|bearer|refresh)[ _-]?(?:key|token|secret)|token|secret|password)s?(?![a-z])/i;
const HASHED = /(?<![a-z])(?:commit|sha\d*|hash|checksum|digest|md5|etag|blob|tree|revision|rev|head|id)s?(?![a-z])/i;
/** Ids, hashes and public keys, which are long and random and no secret. */
const NOT_A_KEY = /^(?:(?:eng|fol|prop|sess|session|msg|req|toolu|chatcmpl|resp|run|call|file|asst|thread|cmsg|cse)_|sha(?:256|384|512)-)/;
/** A file or a link rather than a value. */
const PATH = /^(?:[A-Za-z]:[\\/]|\.{0,2}[\\/]|~[\\/]|[a-z][a-z0-9+.-]*:\/\/)|[\\/][^\\/]*\.[A-Za-z0-9]{1,5}$/i;
/** "login: name / password" */
const LOGIN = /\b(?:log-?in|credentials?|creds|username|user)[*_`"']{0,3}[ \t]*[:=][ \t]*[^\s/|:]{2,60}[ \t]*(?:\/|\||:)[ \t]*([^\s"'`]{6,60})/gi;
/** Without the list of seed words this can only be a guess: a label, then a line of twelve or more short plain words. */
const SEED = /\b(?:seed|recovery|mnemonic|backup)[ \t-]{0,3}(?:phrase|words)\b[^\n:=]{0,20}[:=\n][ \t\n]*(?:[a-z]{3,8}[ \t,]+){11,23}[a-z]{3,8}(?=[ \t]*(?:[.\n"']|$))/gi;
/** The mark an older build left, with the start of the key still in it. */
// A kind that only stands in for one ("TYPE") is text about the mark, not a mark.
const OLD_MARK = /\[REDACTED:(?!(?:TYPE|KIND|NAME):)([A-Z_]+):[^\]\n]{0,40}\]/g;
/** Characters that show nothing and can stand inside a name or a key. */
const HIDDEN = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;

/** A value that stands for a key without being one. */
const STAND_IN = /^(?:\$(?:[{(]|[A-Za-z_][\w:.]*$)|[<{[]|%\w+%|\*+$|x{4,}$|\.{3}|change[_-]?me|(?:example|sample|dummy|placeholder|redacted|removed|hidden|masked)(?![A-Za-z0-9])|your[_-]|(?:string|number|boolean|undefined|null|true|false|password|secret|token|required|optional|none)\b[^A-Za-z0-9]*$)|process\.env|^[\w.$]+\(/i;
const DOTTED = /^[a-z_]\w*(?:\.[a-z_]\w*)+$/i;
/** A count, an amount or a date. */
const FIGURE = /^[~<>=+]*[\d.,:/-]+(?:[kmb%]|ms|s|px|kb|mb|gb)?(?:[/-][\d.,]+[kmb%]?)*$/i;
const HEX = /^[0-9a-f]{32,}$/i;
const ROOTED = /^(?:\.{0,2}\/|~\/)/;
const FOLDER = /(?:^|\/)(?:etc|usr|var|home|opt|tmp|temp|bin|sbin|lib|mnt|srv|root|proc|dev|sys|run|users|windows|programdata|documents|downloads|desktop|keys?|secrets?|certs?|config|configs|conf|src|app|apps|data|logs?|www|public|private|static|assets|node_modules|\.ssh|\.config|\.aws|api|auth|v\d{1,2}|docs|tests?|dist|build|projects|workspace)(?=\/|$)/i;
/** A key's fingerprint, which is public. */
const FINGERPRINT = /^(?:SHA(?:1|256|384|512)|MD5):/i;
/** A table: the line under its header, and the headers whose column holds a secret. */
const RULER = /^[ \t|:]*-{2,}[ \t|:-]*\r?$/;
const SECRET_HEAD = /(?<![a-z])(?:pass(?:word|code|phrase)|pwd|pin|secret|token|(?:api|access|private|client)[ _-]?(?:key|secret|token))s?(?![a-z])/i;

/** Whether a row below a header such as "Password" holds what may be one. */
function inTable(text: string): boolean {
  if (!text.includes("|")) return false;
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/^[*`_"']+|[*`_"']+$/g, ""));
  const lines = text.split("\n");
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]!.includes("|") || !RULER.test(lines[i]!)) continue;
    const columns = cells(lines[i - 1]!).flatMap((head, n) => (SECRET_HEAD.test(head) ? [n] : []));
    if (!columns.length) continue;
    for (let row = i + 1; row < lines.length && lines[row]!.includes("|"); row++) {
      const values = cells(lines[row]!);
      if (columns.some((n) => {
        const value = values[n] ?? "";
        return !STAND_IN.test(value) && !FINGERPRINT.test(value) && (random(value) || (value.length >= 6 && passwordLike(value) && !FIGURE.test(value)));
      })) return true;
    }
  }
  return false;
}

function entropy(value: string): number {
  const counts = new Map<string, number>();
  for (const c of value) counts.set(c, (counts.get(c) ?? 0) + 1);
  let bits = 0;
  for (const n of counts.values()) bits -= (n / value.length) * Math.log2(n / value.length);
  return bits;
}
const random = (value: string) => value.length >= 16 && /\d/.test(value) && /[A-Za-z]/.test(value) && !/\s/.test(value) && entropy(value) >= 3.3;
/** Mixed case and digits with no long word in it: a made-up name or a hash does not look like this. */
const scattered = (value: string) =>
  value.length >= 24 && !NOT_A_KEY.test(value) && !value.startsWith("AAAA") && !/[a-z]{8}/.test(value) && (value.match(/\d/g)?.length ?? 0) >= 2
  && (value.match(/[A-Z]/g)?.length ?? 0) >= 2 && /[a-z]/.test(value) && entropy(value) >= 3.5;
/** A long value of both cases with no word in it, which needs no digit to be a key. */
const letterKey = (value: string) =>
  value.length >= 24 && /^[A-Za-z0-9+/=_-]+$/.test(value) && /[a-z]/.test(value) && /[A-Z]/.test(value) && !/[a-z]{8}/.test(value) && entropy(value) >= 4;
const passwordLike = (value: string) => /[\d!@#$%^&*]/.test(value) && /[A-Za-z]/.test(value) && !/\s/.test(value);

/** How much a name says: a credential, a password, a bare "token", some "x key", or a short word that may mean either. */
type Strength = "strong" | "password" | "bare" | "key" | "short" | "doubt";

function strengthOf(word: string, before: string): Strength | null {
  const w = word.toLowerCase().replace(/s$/, "");
  const glued = /[A-Za-z]$/.test(before) && !/\\[nrt]$/.test(before);
  const camel = glued && /[a-z0-9]$/.test(before) && /^[A-Z]/.test(word);
  // Whatever word stands before "password", it is one.
  if (/^pas(?:swor|sw|sphras|scod)|^pwd/.test(w)) return "password";
  if (w === "pas" || w === "pw" || w === "pin" || w === "otp") return glued ? null : "short";
  if (glued && !camel && !GLUED.test(before)) return null;
  if (/(?:public|publishable)[ _-]?(?:api|access|ssh)?[ _-]?$/i.test(before)) return null;
  // Before "key" an ordinary word says it opens nothing. A "config token" or a "cache secret" may: held back, not taken.
  if (ORDINARY.test(before)) return w === "key" ? null : "doubt";
  if (GLUED.test(before) || QUALIFIER.test(before)) return "strong";
  if (w !== "key") return "bare";
  if (/[A-Z0-9]_$/.test(before) && /^KEY/.test(word)) return "strong";
  return camel || /[?&]$/.test(before) || /[A-Za-z0-9][_-]$/.test(before) || (/[A-Za-z0-9]{2,}[ ]$/.test(before) && !/\b(?:the|this|that|a|an|one|each|every|same|new|old|and|or|of|is|no|with|by|on|in|to)[ ]$/i.test(before)) ? "key" : null;
}

/** Whether what stands beside a name is its value: taken out, held back, or nothing. */
function judge(strength: Strength, tie: Tie, value: string): "out" | "unsure" | null {
  // What starts with "/", "./" or "~/" is a path only if it looks like one: a file extension, or a folder's usual name.
  const rest = value.replace(ROOTED, "");
  const path = rest === value ? PATH.test(value) : /\.[A-Za-z0-9]{1,5}$/.test(rest) || FOLDER.test(rest);
  if (value.length < 4 || STAND_IN.test(value) || FINGERPRINT.test(value) || path) return null;
  const told = tie === "assign" || tie === "flag";
  if (strength === "doubt") return told && value.length >= 8 && passwordLike(value) && !FIGURE.test(value) ? "unsure" : null;
  if (NOT_A_KEY.test(value)) return strength === "strong" && told && random(value.replace(NOT_A_KEY, "")) ? "unsure" : null;
  if (DOTTED.test(value)) return strength === "password" && told && /\d{2}/.test(value) ? "unsure" : null;
  if (strength === "strong" || strength === "password") {
    if (random(value) || (told && letterKey(value))) return "out";
    if (told && value.length >= 24 && /^[a-z]+$/.test(value)) return "unsure";
    if (!told && !(strength === "password" && tie === "is")) return null;
    if (strength === "password" && /^\d{6,}$/.test(value)) return "unsure";
    return value.length >= (strength === "password" ? 4 : 6) && passwordLike(value) && !FIGURE.test(value) ? "unsure" : null;
  }
  if (strength === "bare") {
    if (told ? random(value) || letterKey(value) : scattered(value)) return "out";
    if (told && value.length >= 24 && /^[a-z]+$/.test(value)) return "unsure";
    if (tie === "is" && HEX.test(value)) return "unsure";
    return told && value.length >= 6 && passwordLike(value) && !FIGURE.test(value) ? "unsure" : null;
  }
  if (strength === "key") {
    if (scattered(value)) return told || tie === "is" ? "out" : "unsure";
    return (told || tie === "is") && random(value) ? "unsure" : null;
  }
  if (!told && tie !== "is") return null;
  return /^\d{4,8}$/.test(value) || (value.length >= 8 && /\d/.test(value) && passwordLike(value) && !FIGURE.test(value)) ? "unsure" : null;
}

const at = (pattern: RegExp, text: string, from: number): string | null => {
  pattern.lastIndex = from;
  return pattern.exec(text)?.[0] ?? null;
};

/** Every value that a name says is a credential. */
function named(text: string, out: (kind: string) => string, unsure: string[]): string {
  let built = "";
  let done = 0;
  WORD.lastIndex = 0;
  for (let m = WORD.exec(text); m; m = WORD.exec(text)) {
    const before = text.slice(Math.max(0, m.index - 60), m.index);
    const strength = strengthOf(m[0], before);
    if (!strength) continue;
    let end = m.index + m[0].length;
    const next = end;
    const suffix = at(SUFFIX, text, end);
    if (suffix) {
      if (NOT_THE_VALUE.test(suffix)) continue;
      end += suffix.length;
    }
    const flag = /(?:^|\s)--?[A-Za-z0-9-]*$/.test(before) || /\b(?:setx|export|set)[ \t]+[A-Za-z0-9_]*$/i.test(before);
    let tie: Tie | null = null;
    let from = end;
    const spaces = flag ? at(SPACES, text, end) : null;
    if (spaces && !/[=:]/.test(text[end + spaces.length] ?? "")) {
      tie = "flag";
      from = end + spaces.length;
    } else {
      const closed = end + (at(CLOSE, text, end) ?? "").length;
      for (const [name, pattern] of TIES) {
        const found = at(pattern, text, closed);
        if (found === null) continue;
        tie = name;
        from = closed + found.length;
        break;
      }
    }
    if (!tie) continue;
    from += (at(LEAD, text, from) ?? "").length;
    const open = at(OPEN, text, from) ?? "";
    from += open.length;
    const quote = /["'`](?=\\?$)/.exec(open.replace(/[*\\]+$/, ""))?.[0];
    let found = quote ? at(QUOTED[quote]!, text, from) : null;
    if (!found || text[from + found.length] !== quote || /\s/.test(found)) found = at(PLAIN, text, from);
    if (!found) continue;
    let value = found.replace(TAIL, "");
    // One of several on a line: "token=x&page=2", "token: x, other: y".
    const first = value.split(/[,;&]/, 1)[0]!;
    if (first !== value && judge(strength, tie, first) === "out") value = first;
    let verdict = judge(strength, tie, value);
    // A password of letters alone, or one of several words, cannot be told from a remark: held back if it ends its line.
    if (!verdict && strength === "password" && tie === "assign") {
      const rest = at(LINE_REST, text, from) ?? "";
      if (/^[A-Za-z]{6,40}$/.test(rest) && !STAND_IN.test(rest) && !REMARK.test(rest)) verdict = "unsure";
      if (/phrase/i.test(m[0]) && /^[A-Za-z]{3,12}(?:[ -][A-Za-z]{3,12}){3,11}$/.test(rest)) verdict = "unsure";
    }
    // A password-like value alone on the line below the word: held back.
    if (!verdict && tie === "line" && value.length >= 6 && passwordLike(value) && !FIGURE.test(value) && !STAND_IN.test(value) && !PATH.test(value)
      && /^[ \t*`"']*(?:\r?\n|$)/.test(text.slice(from + value.length, from + value.length + 12))) verdict = "unsure";
    if (verdict === "unsure") unsure.push("password-or-short-secret");
    if (verdict !== "out") {
      // The value may itself hold a name.
      WORD.lastIndex = next;
      continue;
    }
    built += text.slice(done, from) + out("assigned-secret");
    done = from + value.length;
    WORD.lastIndex = done;
  }
  return done ? built + text.slice(done) : text;
}

/** Every text in a value, with its keys taken out. A field whose name says it holds a credential is read with its name. */
export function withoutSecrets<T>(value: T): T {
  if (typeof value === "string") return removeSecrets(value).text as T;
  if (Array.isArray(value)) return value.map((item) => withoutSecrets(item)) as T;
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, typeof item === "string" ? field(name, item) : withoutSecrets(item)])) as T;
}

function field(name: string, value: string): string {
  const cleaned = removeSecrets(value).text;
  if (cleaned !== value || !/(?:key|token|secret|pass|pwd|credential)/i.test(name)) return cleaned;
  const lead = `${name}: `;
  const whole = removeSecrets(lead + value);
  return whole.removed.length && whole.text.startsWith(lead) ? whole.text.slice(lead.length) : cleaned;
}

export function removeSecrets(input: string): Secrets {
  const found = search(input);
  if (input.search(HIDDEN) === -1) return found;
  // A name or a key split by characters that do not show: seen only without them, so the text is held back as it is.
  const plain = search(input.replace(HIDDEN, ""));
  const more = plain.removed.length > found.removed.length || plain.unsure.length > found.unsure.length;
  return more ? { ...found, unsure: [...found.unsure, "hidden-characters"] } : found;
}

function search(input: string): Secrets {
  const removed: string[] = [];
  const unsure: string[] = [];
  const out = (kind: string) => {
    removed.push(kind);
    return mark(kind);
  };
  let text = input.replace(OLD_MARK, (_, type: string) => out(type.toLowerCase().replace(/_/g, "-")));
  text = text.replace(KEY_BLOCK, () => out("private-key"));
  text = text.replace(PUTTY, (_, lead: string) => `${lead} ${out("private-key")}`);
  for (const [kind, pattern, holds] of PROVIDER) text = text.replace(pattern, (found: string) => (!holds || holds(found) ? out(kind) : found));
  text = text.replace(BEARER, (all: string, lead: string, value: string) => {
    if (/\d/.test(value) || (/[a-z]/.test(value) && /[A-Z]/.test(value))) return lead + out("bearer-token");
    unsure.push("bearer-words");
    return all;
  });
  text = text.replace(BASIC, (_, lead: string) => lead + out("basic-auth"));
  text = text.replace(AUTHORIZATION, (all: string, lead: string, value: string) => (random(value) && !DOTTED.test(value) ? lead + out("authorization") : all));
  text = text.replace(COOKIE, (_, lead: string, line: string) =>
    lead + line.replace(/([\w.-]{1,80}=)([^;\s"'\\]{16,})/g, (all: string, name: string, value: string) => (random(value) ? name + out("cookie") : all)));
  text = text.replace(CURL_USER, (all: string, lead: string, value: string) => (STAND_IN.test(value) ? all : lead + out("basic-auth")));
  text = text.replace(CONNECTION, (all: string, lead: string, password: string) => (STAND_IN.test(password) ? all : `${lead}${out("connection-password")}@`));
  text = text.replace(TOKEN_AT, (all: string, lead: string, value: string) => (random(value) ? `${lead}${out("connection-password")}@` : all));
  // A code or a signature in a link may be nothing secret, and taking it out on saving cannot be undone: held back.
  text = text.replace(SIGNED, (all: string, lead: string, value: string) => {
    if (!random(value)) return all;
    if (/security-token/i.test(lead)) return lead + out("signed-link");
    unsure.push("signed-link");
    return all;
  });
  text = named(text, out, unsure);
  if (inTable(text)) unsure.push("secret-in-table");
  text = text.replace(BARE_KEY, (all: string, lead: string, value: string) => (scattered(value) ? lead + out("assigned-secret") : all));
  for (const login of text.matchAll(LOGIN)) if (!STAND_IN.test(login[1]!) && !PATH.test(login[1]!) && /\d/.test(login[1]!) && passwordLike(login[1]!) && !FIGURE.test(login[1]!)) unsure.push("password-in-words");
  if (text.match(SEED)) unsure.push("seed-phrase");
  // A token with no shape of its own, such as an older Cloudflare one, is caught only by the words around it.
  for (const run of text.matchAll(RUN)) {
    const hex = HEX.test(run[0]);
    if (!hex && !scattered(run[0])) continue;
    if (/(?:SHA\d{1,3}|MD5):$/i.test(text.slice(Math.max(0, run.index - 8), run.index))) continue;
    const lead = text.slice(Math.max(0, run.index - 120), run.index);
    const near = lead.slice(-40);
    if (hex ? NAMED.test(near) && !HASHED.test(lead) : KEY_WORD.test(`${lead} ${text.slice(run.index + run[0].length, run.index + run[0].length + 40)}`)) {
      unsure.push("random-near-key-word");
      break;
    }
  }
  return { text, removed, unsure };
}

/** Whether any text in a value may be a key that cannot be told, and so cannot be taken out either. */
export function mayBeKey(value: unknown): boolean {
  if (typeof value === "string") return removeSecrets(value).unsure.length > 0;
  return !!value && typeof value === "object" && Object.values(value).some(mayBeKey);
}
