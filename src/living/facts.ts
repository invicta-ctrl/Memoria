// What a line claims that plain code can check: numbers, dates, times, amounts, links, codes and names, in English
// and Tagalog. A line may hold one only when it is in one of its passages. Where in doubt, the line is refused.
// shortcut: it reads claims, not meaning, so "paid" for "not yet paid" passes. Only the passages shown beside a line catch that.
import { fold } from '../core/recall';

/** A passage as far as the check cares: its words and the day it was written (YYYY-MM-DD). */
export interface Told {
  text: string;
  date: string;
}

interface DateFact { m: number; d?: number; y?: number }
interface TimeFact { h: number; m: number; half: '' | 'am' | 'pm' }
interface Facts {
  numbers: { n: number; unit: string }[];
  dates: DateFact[];
  weekdays: number[];
  times: TimeFact[];
  money: Set<string>;
  codes: string[];
  links: string[];
  marks: string[];
  /** The text with all of the above taken out, where names are looked for. */
  rest: string;
}

const MONTH_NAMES = [
  'january|jan|enero', 'february|feb|pebrero', 'march|mar|marso', 'april|apr|abril', 'may|mayo', 'june|jun|hunyo',
  'july|jul|hulyo', 'august|aug|agosto', 'september|sept|sep|setyembre', 'october|oct|oktubre', 'november|nov|nobyembre', 'december|dec|disyembre',
].map((names) => names.split('|'));
const MONTH = MONTH_NAMES.flat().sort((a, b) => b.length - a.length).join('|');
const monthOf = (name: string) => MONTH_NAMES.findIndex((names) => names.includes(name.toLowerCase())) + 1;
const WEEKDAYS: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  lunes: 1, martes: 2, miyerkules: 3, huwebes: 4, biyernes: 5, sabado: 6,
};

const ONES: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, dalawa: 2, tatlo: 3, apat: 4, lima: 5, anim: 6, pito: 7, walo: 8, siyam: 9, sampu: 10,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  dalawampu: 20, tatlumpu: 30, apatnapu: 40, limampu: 50, animnapu: 60, pitumpu: 70, walumpu: 80, siyamnapu: 90,
};
const TIMES_OVER: Record<string, number> = { hundred: 100, thousand: 1000, million: 1_000_000, libo: 1000, milyon: 1_000_000 };

const UNITS: [string, string][] = [
  ['day', 'days?|araw'], ['week', 'weeks?|wks?|linggo'], ['month', 'months?|buwan'], ['year', 'years?|yrs?|taon'],
  ['hour', 'hours?|hrs?|oras'], ['minute', 'minutes?|mins?|minuto'], ['kg', 'kg|kgs|kilos?|kilograms?'], ['g', 'g|grams?|gramo'],
  ['km', 'km|kilometers?|kilometro'], ['cm', 'cm'], ['mm', 'mm'], ['m', 'meters?|metro'], ['%', '%|percent|porsyento'], ['mpa', 'mpa'],
  ['piece', 'pcs|pieces?|piraso'], ['box', 'box(?:es)?|kahon'],
];
const UNIT = new RegExp(`^(?:[ -]?(?:na |ng )?)(${UNITS.map(([, words]) => words).join('|')})(?![\\p{L}\\p{N}])`, 'iu');
const unitOf = (word: string) => UNITS.find(([, words]) => new RegExp(`^(?:${words})$`, 'i').test(word))![0];

const amount = (digits: string) => Number(digits.replace(/,(?=\d{3}(?!\d))/g, '').replace(/,/g, '.'));

/** Number words as digits, so "tatlong araw", "three days" and "3 days" are the same. */
function spelled(text: string): string {
  const word = (map: Record<string, number>) => Object.keys(map).join('|');
  return text
    .replace(new RegExp(`\\b(${word(TENS)})(?:ng)?(?:[- ](${word(ONES)}|one)(?:ng)?)?\\b`, 'gi'), (_, ten: string, one?: string) => String(TENS[ten.toLowerCase()]! + (one ? (ONES[one.toLowerCase()] ?? 1) : 0)))
    .replace(new RegExp(`\\b(${word(ONES)})(?:ng)?\\b`, 'gi'), (_, one: string) => String(ONES[one.toLowerCase()]))
    .replace(new RegExp(`(\\d[\\d,.]*)[ -]?(${word(TIMES_OVER)})(?:s)?\\b`, 'gi'), (_, n: string, over: string) => String(amount(n) * TIMES_OVER[over.toLowerCase()]!))
    .replace(/(\d[\d,.]*) ?(?:k(?![\p{L}\p{N}])|K(?![\p{L}\p{N}]))/gu, (_, n: string) => String(amount(n) * 1000))
    .replace(/(\d[\d,.]*)M(?![\p{L}\p{N}])/gu, (_, n: string) => String(amount(n) * 1_000_000));
}

export function readFacts(text: string): Facts {
  const facts: Facts = { numbers: [], dates: [], weekdays: [], times: [], money: new Set(), codes: [], links: [], marks: [], rest: '' };
  let rest = text.normalize('NFC').replace(/[’‘]/g, "'");
  /** Finds, records and blanks out, so nothing is read twice. */
  const take = (pattern: RegExp, record: (match: RegExpExecArray) => boolean | void) => {
    rest = rest.replace(pattern, (...args) => {
      const groups = args.slice(0, -2) as string[];
      return record(groups as unknown as RegExpExecArray) === false ? groups[0]! : ' ~ ';
    });
  };
  const date = (m: number, d?: number, y?: number) => {
    if (m < 1 || m > 12 || (d !== undefined && (d < 1 || d > 31))) return false;
    facts.dates.push({ m, ...(d === undefined ? {} : { d }), ...(y === undefined ? {} : { y }) });
    return true;
  };

  take(/\bhttps?:\/\/[^\s<>"')\]]+|\bwww\.[^\s<>"')\]]+|[\p{L}\p{N}_.+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+|\b[\p{L}\p{N}-]+\.(?:com|net|org|io|dev|ph|edu|gov|co|app|info|me|ai)\b(?:\/[^\s<>"')\]]*)?/giu, (m) => {
    facts.links.push(fold(m[0].replace(/[.,;:!?]+$/, '')));
  });
  take(/[@#](?=[\p{N}_-]*\p{L})[\p{L}\p{M}\p{N}_-]+/gu, (m) => void facts.marks.push(fold(m[0])));
  rest = spelled(rest.replace(/\bika-(?=\d)/gi, ''));

  take(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m) => date(Number(m[2]), Number(m[3]), Number(m[1])));
  // "may 5" in Tagalog is "there are 5", so May is a month only with its capital.
  take(new RegExp(`\\b(${MONTH})\\b\\.? *(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])(?:(?:,| )? *((?:19|20)\\d{2}))?`, 'gi'), (m) =>
    m[1] === 'may' ? false : date(monthOf(m[1]!), Number(m[2]), m[3] ? Number(m[3]) : undefined));
  take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: +(?:ng|of))? +(${MONTH})\\b\\.?(?:,? *((?:19|20)\\d{2}))?`, 'gi'), (m) =>
    m[2] === 'may' ? false : date(monthOf(m[2]!), Number(m[1]), m[3] ? Number(m[3]) : undefined));
  take(/(?<![\d/.])(\d{1,2})\/(\d{1,2})(?:\/((?:20)?\d{2}))?(?![\d/])/g, (m) =>
    date(Number(m[1]), Number(m[2]), m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : undefined));
  take(new RegExp(`\\b(${MONTH})\\b\\.?(?:,? *((?:19|20)\\d{2}))?`, 'gi'), (m) => {
    const name = m[1]!;
    // Alone, a month needs its capital, and "May" or "Mar" also a word or a year that shows it is a date.
    if (name[0] !== name[0]!.toUpperCase()) return false;
    const before = (m as unknown as string[])[0]!;
    if (!m[2] && /^(may|mar)$/i.test(before) && !new RegExp(`\\b(?:in|by|until|since|of|next|last|this|sa|ng|noong) +${before}\\b`, 'i').test(text)) return false;
    return date(monthOf(name), undefined, m[2] ? Number(m[2]) : undefined);
  });
  take(new RegExp(`\\b(${Object.keys(WEEKDAYS).join('|')})s?\\b`, 'gi'), (m) => void facts.weekdays.push(WEEKDAYS[m[1]!.toLowerCase()]!));
  // "Linggo" is Sunday; "linggo" after a number is a week, and is read as a unit below.
  take(/(?<!\d(?:ng| na)? ?)\bLinggo\b/g, () => void facts.weekdays.push(0));

  const time = (h: number, m: number, half: string) => {
    if (h > 23 || m > 59) return false;
    const given = half ? (half[0]!.toLowerCase() === 'p' ? 'pm' : 'am') : h > 12 ? 'pm' : h === 0 ? 'am' : '';
    facts.times.push({ h: h % 12, m, half: given });
    return true;
  };
  take(/(?<![\d:])(\d{1,2}):(\d{2})(?![\d:]) *([ap]\.?m\.?(?![\p{L}]))?/giu, (m) => time(Number(m[1]), Number(m[2]), m[3] ?? ''));
  take(/(?<![\d:.,])(\d{1,2}) *([ap]\.?m\.?)(?![\p{L}])/giu, (m) => time(Number(m[1]), 0, m[2]!));

  take(/₱|\bPhp\.?(?=[ \d])|\bP(?=\d)|\bpesos?\b|\bpiso\b/gi, () => void facts.money.add('php'));
  take(/\$|\bUSD\b|\bdollars?\b|\bdolyar\b/gi, () => void facts.money.add('usd'));
  take(/€|\bEUR\b|\beuros?\b/gi, () => void facts.money.add('eur'));

  // Codes: a letter and a digit in one word, such as PO-4471, A4 or V1.16.
  take(/(?<![\p{L}\p{N}])\p{L}+-?\p{N}(?:[\p{L}\p{N}.-]*[\p{L}\p{N}])?/gu, (m) => void facts.codes.push(fold(m[0])));
  rest = rest.replace(/(?<![\p{N}.,])(\d(?:[\d,]*\d)?(?:\.\d+)?)(?:st\b|nd\b|rd\b|th\b)?/gu, (whole, digits: string, at: number, all: string) => {
    const unit = UNIT.exec(all.slice(at + whole.length))?.[1];
    facts.numbers.push({ n: amount(digits), unit: unit ? unitOf(unit) : '' });
    return ' ~ ';
  });
  facts.rest = rest;
  return facts;
}

/** Words that may start a line, in English and Tagalog, without being a name. */
const PLAIN = new Set(
  ('a about above according across action add added after again against agreed all almost already also although always am an and another answer any approval approved are around as ask asked at available '
  + 'awaiting back based be because been before being below best between both budget build but buy by call can cannot cash change changed check chosen class client close closed confirm confirmed contact copy cost could current currently '
  + 'daily data date dates day days deadline decided decision delay delayed delivery deposit design did discussed do document does done down draft due during each earlier early either else email end enough even event every exam '
  + 'expected few file final finish first fix follow followed for form found friday from full further future get give goal going good got group had half has have he help her here hers him his hold how however '
  + 'i idea if in includes including info instead into is issue it item its just keep kept key last late later latest lead least left less let like likely limit list location log long made main make many material may maybe me meet meeting '
  + 'member message might money month months more most moved moving much must my need needed needs never new news next no none nor not note noted nothing now number of off offer office often old on once one only onto open option or order '
  + 'other others our out over owner page paid part partial past pay payment pending people per person phone place plan planned please point possible prefers previous price progress project proposed pushed put question quote quoted '
  + 'raised rather reached ready reason received recorded remaining reminder replaced report request requested required requires research result review revised right room run said same saw say says schedule scheduled second see seen send sent set several '
  + 'she should show signed since site size small so some someone something soon source space spent stage start started starting status still stopped study submit submitted such suggested summary supplier sure switch switched '
  + 'take taken task team tell term terms test than thank that the their them then there these they thing things think this those though three through time to today told tomorrow tonight too took topic total tried try turn two '
  + 'under unknown until up update updated upon us use used usual via visit wait waiting wants was way we week weekly weeks were what when where whether which while who whole whom whose why will with within without work would wrote yes yesterday yet you your '
  + 'ako aking akin alin ang ano araw at ay ayaw ayon baka bago balak bakit bawat bayad bayaran buwan dahil dapat din dito doon gagawin ganito ginawa gusto hanggang hindi hinihintay iba ibang ikaw ilang inaasahan isa isang ito iyan iyon '
  + 'kailan kailangan kanila kanina kanino kanya kapag kasama kasi kay kaya kina ko kulang kumpirmado kung lahat lang linggo lima maaari mas may mayroon meron mga mula muna na naging namin napagkasunduan napagpasyahan napili nasa natin ng ngayon nila ninyo nito niya '
  + 'noong o oo paano pa pang para pero petsa po pwede sa saan sabi sana si sila sino siya sobra subalit tapos tayo tungkol ulit una upang wala walang yung').split(' '),
);
/** Capitals that are not names wherever they stand. */
const ANYWHERE = new Set('i ok ai am pm me you earl po'.split(' '));
/** How many letters two forms of one word share, as "deliver" and "delivery". */
const STEM = 5;

const wordsOf = (text: string) => fold(text).replace(/'s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** A year that the passage's own day gives: its own, or the next or last one for a month that has to be there. */
const yearFits = (y: number, m: number | undefined, written: string): boolean => {
  const [own = 0, month = 0] = written.split('-').map(Number);
  return y === own || (m !== undefined && ((y === own + 1 && m < month) || (y === own - 1 && m > month)));
};

/**
 * The first claim of a line that none of its passages hold, as words for a test or a log, or null when all are held.
 * `names` are the page's own names and the owner's, which a line may use without a passage saying them.
 */
export function unsupported(line: string, passages: Told[], names: string[] = []): string | null {
  const said = readFacts(line);
  const held = passages.map((p) => ({ ...readFacts(p.text), text: fold(p.text.replace(/[’‘]/g, "'")), written: p.date }));
  const owned = held.map((h) => ({ ...h, on: h.written.split('-').map(Number) as [number, number, number] }));
  const link = said.links.find((l) => !held.some((h) => h.text.includes(l)));
  if (link) return `link ${link}`;
  const mark = said.marks.find((m) => !held.some((h) => h.marks.includes(m)));
  if (mark) return `tag or handle ${mark}`;
  const code = said.codes.find((c) => !held.some((h) => h.codes.includes(c) || h.text.includes(c)));
  if (code) return `code ${code}`;

  for (const { m, d, y } of said.dates) {
    const there = owned.some((h) => {
      const [own, month, day] = h.on;
      if (h.dates.some((other) => other.m === m && (d === undefined || other.d === d) && (y === undefined || (other.y === undefined ? yearFits(y, m, h.written) : other.y === y)))) return true;
      // The passage's own day, or for a month alone, its month.
      return month === m && (d === undefined || day === d) && (y === undefined || y === own);
    });
    if (!there) return `date ${[y, m, d].filter(Boolean).join('-')}`;
  }
  const weekday = said.weekdays.find((w) => !held.some((h) => h.weekdays.includes(w)));
  if (weekday !== undefined) return `weekday ${weekday}`;
  const time = said.times.find((t) => !held.some((h) => h.times.some((o) => o.h === t.h && o.m === t.m && (!t.half || !o.half || o.half === t.half))));
  if (time) return `time ${time.h}:${time.m}`;
  for (const { n, unit } of said.numbers) {
    const same = held.flatMap((h) => h.numbers.filter((o) => o.n === n));
    if (same.length) {
      if (unit && !same.some((o) => !o.unit || o.unit === unit)) return `${n} ${unit}`;
      continue;
    }
    // A day or a year that a passage's date holds, or a year worked out from the day it was written.
    const inDate = owned.some((h) => h.dates.some((o) => o.d === n || o.y === n) || (n >= 1900 && n <= 2100 && (n === h.on[0] || h.dates.some((o) => yearFits(n, o.m, h.written)))));
    if (!inDate || unit) return `number ${n}`;
  }
  // Pesos are what an amount without a sign already is, unless the passages speak of other money.
  const money = [...said.money].find((c) => !held.some((h) => h.money.has(c)) && (c !== 'php' || held.some((h) => h.money.size)));
  if (money) return `money ${money}`;

  const known = new Set(held.flatMap((h) => wordsOf(h.text)));
  const stems = new Set([...known].filter((w) => w.length >= STEM).map((w) => w.slice(0, STEM)));
  const allowed = new Set(names.flatMap(wordsOf));
  const tokens = [...said.rest.matchAll(/[\p{L}][\p{L}\p{M}'-]*|[.!?:;()"“”\n|•]/gu)].map((m) => m[0]);
  let first = true;
  let after = '';
  for (const token of tokens) {
    if (!/\p{L}/u.test(token)) {
      first = true;
      continue;
    }
    const opening = first;
    // "si mara" names someone even without a capital.
    const marked = /^(si|ni|kay|sina|nina|kina)$/.test(after);
    first = false;
    after = token.toLowerCase();
    if (!(marked || /^\p{Lu}/u.test(token))) continue;
    for (const word of wordsOf(token)) {
      if (known.has(word) || allowed.has(word) || ANYWHERE.has(word)) continue;
      if (opening && !marked && (PLAIN.has(word) || (word.length >= STEM && stems.has(word.slice(0, STEM))) || /^(?:nag|mag|naka|maka|ipina|pina|napag|nakapag)\p{L}{4,}/u.test(word))) continue;
      if (marked && PLAIN.has(word)) continue;
      return `name ${token}`;
    }
  }
  return null;
}
