// The words shared by search and the grouping of notes, in English, Tagalog and the two mixed. All sentences made up.
import { describe, expect, it } from 'vitest';
import { textWords } from '../../src/core/names';
import { GLUE, likeness, SAME, stem, unprefixed } from '../../src/core/text';

const alike = (a: string, b: string) => likeness(textWords(unprefixed(a)).flat(), textWords(unprefixed(b)).flat());

describe('words that hold a sentence together', () => {
  it('are one list for both languages', () => {
    for (const word of ['the', 'and', 'with', 'yung', 'lang', 'naman', 'kasi', 'pero', 'dito', 'para']) expect(GLUE.has(word), word).toBe(true);
    for (const word of ['deploy', 'worker', 'sync', 'gym', 'bayad']) expect(GLUE.has(word), word).toBe(false);
  });
});

describe('a word with a Tagalog verb prefix', () => {
  it('goes back to the word after it, written with a hyphen or joined', () => {
    for (const [word, root] of [['nag-sync', 'sync'], ['mag-deploy', 'deploy'], ['pag-upload', 'upload'], ['pa-check', 'check'], ['naka-save', 'save'], ['maka-connect', 'connect'], ['pinag-usapan', 'usapan'], ['pag-aralan', 'aralan'], ['nagde-deploy', 'deploy'], ['mag-rereview', 'rereview'], ['nagsync', 'sync'], ['magdeploy', 'deploy'], ['pagbuild', 'build'], ['nakapagluto', 'pagluto'], ['pabili', 'bili'], ['pagbabasa', 'babasa']]) {
      expect(stem(word!), word).toBe(root);
    }
  });

  it('is left whole where fewer than four letters remain, or it is another kind of word', () => {
    for (const word of ['page-end', 'i-phone', 'i-pad', 'e-mail', 'co-op', 'pa-rent', 'parent', 'parents', 'magazine', 'magnet', 'magnetic', 'magmatic', 'magstripe', 'magdalena', 'pattern', 'paper', 'package', 'partner', 'password', 'payment', 'palace', 'paragraph', 'patient', 'nagging', 'pagan', 'pagoda', 'maganda', 'magulang', 'magkano', 'pamilya', 'nakikita', 'follow-up', 'in-app', 'set-up', 'ipad', 'napkin', 'sync', 'nag', 'mag', 'ma-ma', 'na-na']) {
      expect(stem(word), word).toBe(word);
    }
  });
});

describe('how nearly two texts say the same', () => {
  it('meets a Taglish line with its plain English one', () => {
    expect(alike('nag-deploy na ako ng worker sa CF', 'deploy worker')).toBeGreaterThanOrEqual(SAME);
    expect(alike('Nagsync na yung notes dito', 'sync notes')).toBeGreaterThanOrEqual(SAME);
  });

  it('counts three words in a row in longer plain English', () => {
    const line = 'Send the signed quotation to the supplier before the site visit on Friday morning';
    expect(alike(line, `${line}.`)).toBe(1);
    expect(alike(line, 'Send the signed quotation to the supplier before the site meeting on Friday morning')).toBeLessThan(SAME);
    expect(alike(line, 'Send the signed quotation to the supplier before the site visit on Friday afternoon')).toBeLessThan(SAME);
    expect(alike(line, 'Then send the signed quotation to the supplier before the site visit on Friday morning')).toBeGreaterThanOrEqual(SAME);
    expect(alike(line, 'The supplier visit moved, so the quotation waits until the morning after Friday')).toBeLessThan(SAME);
  });

  it('keeps different things apart', () => {
    expect(alike('nag-deploy na ako ng worker sa CF', 'bayad sa gym bukas')).toBeLessThan(0.2);
    expect(alike('deploy worker', 'deploy the new website tonight after dinner')).toBeLessThan(SAME);
    expect(alike('', '')).toBe(0);
  });
});

describe('numbers, days and times', () => {
  it('keep two lines apart, however alike the rest is', () => {
    const pairs = [['Pay Ben 500', 'Pay Ben 501'], ['Call Ana at 8', 'Call Ana at 9'], ['Plan the 2026 budget', 'Plan the 2027 budget'], ['Site visit Friday morning', 'Site visit Friday afternoon'], ['Gym sa Lunes', 'Gym sa Martes'], ['Send the report today', 'Send the report tomorrow'], ['Pay Ben', 'Pay Ben 500']];
    for (const [a, b] of pairs) expect(alike(a!, b!), `${a} / ${b}`).toBeLessThan(SAME);
  });

  it('and short lines must have every telling word in common', () => {
    expect(alike('Email Ana the plans', 'Email Ana the permit')).toBeLessThan(SAME);
    expect(alike('deploy the workers', 'deploy the worker')).toBeGreaterThanOrEqual(SAME);
  });
});

describe('words that only sometimes say when', () => {
  const line = 'Send the signed quotation to the supplier before the site visit';

  it('do not set two lines apart when used as ordinary words', () => {
    for (const word of ['week', 'year', 'night', 'month']) expect(alike(`${line} ${word}`, line), word).toBeGreaterThanOrEqual(SAME);
    expect(alike('I am going to the gym', 'I’m going to the gym')).toBeGreaterThanOrEqual(SAME);
  });

  it('still do where they are a time or a date', () => {
    for (const [a, b] of [['8 am', '8 pm'], ['Friday', 'Saturday'], ['2026', '2027'], ['morning', 'afternoon'], ['tonight', 'tomorrow']]) {
      expect(alike(`${line} ${a}`, `${line} ${b}`), `${a} / ${b}`).toBe(0);
    }
  });

  it('nor does an English name read as Tagalog', () => {
    const named = 'Kay approved the revised quotation for the concrete supplier before the site visit';
    expect(alike(`${named} again`, named)).toBeGreaterThanOrEqual(SAME);
    // Two words that only Tagalog puts together still do.
    expect(alike('kay Ben pa yung susi ng bodega', 'kay Ben pa yung susi ng bahay')).toBeLessThan(SAME);
    expect(alike(`mo pa ${named} again`, `mo pa ${named}`)).toBeLessThan(SAME);
  });
});

describe('a note that is one very long run of characters', () => {
  it('is read in good time: links and addresses are looked for without going over the run again and again', () => {
    const runs = ['a'.repeat(100_000), 'a.'.repeat(50_000), 'a@'.repeat(2000), '['.repeat(100_000)];
    const started = performance.now();
    for (const run of runs) textWords(run);
    // Each took many seconds where the patterns started again at every character.
    expect(performance.now() - started).toBeLessThan(2000);
  }, 180_000);

  it('still takes no words from links and addresses', () => {
    const words = (text: string) => textWords(text).flat().join(' ');
    expect(words('see [[Ana Cruz]] then mail ana.cruz+x@mail.example.org today')).toBe('see then mail today');
    expect(words('at https://example.com/a?b=1 or www.example.net or notes.example.io/page or example.ph ok')).toBe('at or or or ok');
    expect(words('(mailto:someone@host.example.org) [[x]]other@host.example.org end')).toBe('end');
    expect(words('wait.then a.b.c.dev and e.g. this')).toBe('wait then and e g this');
  });
});

describe('how nearly two very long notes say the same', () => {
  /** Made-up words of letters only, each different. */
  const made = (count: number) => Array.from({ length: count }, (_, i) => `q${(i + 1).toString(26).replace(/\d/g, (digit) => 'rstuvwxyzq'[Number(digit)]!)}`);

  it('is found in good time, word for word', () => {
    const words = ['yung', ...made(20_000)];
    const started = performance.now();
    expect(likeness(words, [...words])).toBe(1);
    // It took many seconds where each word was looked for among all the other’s, one by one.
    expect(performance.now() - started).toBeLessThan(2000);
  }, 180_000);

  it('still counts a plural as the word, from either side', () => {
    const line = (text: string) => textWords(text).flat();
    expect(likeness(line('yung deploys ng boxes'), line('yung deploy ng box'))).toBeGreaterThan(0.25);
    expect(likeness(line('yung deploy ng box'), line('yung deploys ng boxes'))).toBeGreaterThan(0.25);
    expect(likeness(line('yung deploy ng box'), line('yung deploy ng boxing'))).toBe(0);
  });

  it('compares runs of letters over the first 100,000 characters only', () => {
    const words = ['yung', ...made(20_000)];
    expect(words.join(' ').length).toBeGreaterThan(100_000);
    expect(likeness([...words, 'alpha', 'omega'], [...words, 'omega', 'alpha'])).toBe(1);
  });
});
