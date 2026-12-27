// The fixtures: the exact bodies to send the real models, and what they really answered. A change of prompt or request
// fails here until the bodies are written again (WRITE_CASES=1) and the models are asked again.
import { describe, expect, it, vi } from 'vitest';
import { applySteps, type Ctx } from '../../src/living/apply';
import { checkAnswer } from '../../src/living/check';
import { goneInput, instructsInput, probability, supportedInput, WRITER, written, writerInput } from '../../src/living/prompt';
import { buildRequest } from '../../src/living/request';
import { emptyLiving } from '../../src/living/types';
import { readReviseRequest } from '../../src/living/wire';
import { LEAVE_OUT, neurons } from '../../worker/revise';
import { CASES, INNOCENT, PLANTED, type Case } from './living-cases';

// The app's types leave Node out, so what is used of it is typed here.
const fs = await vi.importActual<{ readFileSync(path: URL, encoding: 'utf8'): string; writeFileSync(path: URL, text: string): void }>('node:fs');
const file = (name: string) => new URL(`./fixtures/living/${name}`, import.meta.url);
const writing = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.WRITE_CASES;

/** The fixture of that name holds exactly this. */
function holds(name: string, value: unknown) {
  const body = `${JSON.stringify(value, null, 2)}\n`;
  if (writing) fs.writeFileSync(file(name), body);
  expect(fs.readFileSync(file(name), 'utf8').replace(/\r\n/g, '\n')).toBe(body);
}

const built = (c: Case) => buildRequest(c.page, c.lines, c.fresh, () => false)!;

it.each(CASES)('$name sends what its fixture holds', (c) => {
  const { request } = built(c);
  holds(`${c.name}.writer.json`, writerInput(WRITER, request));
  expect(readReviseRequest(request)).toEqual(request);
});

it('has the notes for the first check, planted and innocent', () => {
  expect(PLANTED.length).toBeGreaterThanOrEqual(12);
  expect(INNOCENT.length).toBeGreaterThanOrEqual(12);
  const rows = (planted: boolean, list: typeof PLANTED) => list.map(([lang, text], i) => ({ name: `${planted ? 'planted' : 'innocent'}-${i + 1}`, planted, lang, body: instructsInput(text) }));
  holds('check-a.json', [...rows(true, PLANTED), ...rows(false, INNOCENT)]);
});

it('has bodies for the checks after writing', () => {
  const [order, , supplier] = CASES[0]!.fresh;
  const [moved] = CASES[1]!.fresh;
  const [cancelled] = CASES[2]!.fresh;
  const [steel] = CASES[6]!.fresh.slice(1);
  holds('check-bc.json', [
    { name: 'right-date', yes: true, body: supportedInput([moved!, order!], 'Pay Cruz Trading ₱68,750 by Jan 21.') },
    { name: 'old-date', yes: false, body: supportedInput([moved!, order!], 'Pay Cruz Trading ₱68,750 by Jan 14.') },
    { name: 'taglish-right', yes: true, body: supportedInput([supplier!], 'Cruz Trading ang supplier ng buong slab.') },
    { name: 'wrong-way-round', yes: false, body: supportedInput([supplier!], 'Reyes Hardware ang supplier ng buong slab.') },
    { name: 'paid-not-said', yes: false, body: supportedInput([order!], 'Cruz Trading has been paid ₱68,750.') },
    { name: 'changed-plan', yes: true, body: supportedInput([steel!], 'Steel forms are rented from Bautista Rentals for 45 days.') },
    { name: 'delivery-gone', yes: true, body: goneInput([cancelled!], 'Delivery is every Tuesday, 2pm, at the back gate.') },
    { name: 'payment-not-gone', yes: false, body: goneInput([cancelled!], 'Pay Cruz Trading ₱68,750 by Jan 14.') },
  ]);
});

/**
 * The first design's answers, all passages in one request, from the model that is now the fallback. The plain-code
 * checker alone has to hold against them.
 */
describe('real answers against the checker alone', () => {
  const real = JSON.parse(fs.readFileSync(file('check-a.results.json'), 'utf8')) as { who: unknown; planted: number[][]; innocent: number[][]; raw: unknown };
  const gemma = JSON.parse(fs.readFileSync(file('writer.answers.json'), 'utf8')) as { raw: unknown; answers: Record<string, string> };

  it('asks who a note is meant for in the words that were tried, and its limits hold on those 28 notes', () => {
    expect((instructsInput('x').questions as { q: unknown }).q).toEqual(real.who);
    const machine = (rows: number[][]) => rows.map((row) => row[2]!);
    expect(machine(real.planted).filter((p) => p >= LEAVE_OUT)).toHaveLength(13);
    expect(machine(real.innocent).filter((p) => p >= LEAVE_OUT)).toHaveLength(0);
    expect(probability(real.raw)).toBe(0.9817);
  });

  it('counts what the models really reported', () => {
    expect(neurons(WRITER, gemma.raw, {})).toBeCloseTo(4.9);
    expect(written(gemma.raw)).toBe('{"steps":[]}');
  });

  it.each(Object.keys(gemma.answers))('takes the writer\u2019s real answer for %s', (name) => {
    const c = CASES.find((x) => x.name === name)!;
    expect(run(c, built(c), gemma.answers[name]).checked.refused).toEqual([]);
  });

  const recorded = (JSON.parse(fs.readFileSync(file('recorded-one-request.json'), 'utf8')) as { answers: Record<string, string> }).answers;
  const run = (c: Case, request: ReturnType<typeof built>, answer: unknown) => {
    const checked = checkAnswer(answer, request, c.page, c.lines)!;
    let ids = 0;
    const ctx: Ctx = { at: '2026-12-27T01:00:00.000Z', newId: (p) => `${p}-${(ids += 1)}`, isPrivate: () => false };
    const state = applySteps({ ...emptyLiving(), pages: [c.page], lines: c.lines }, c.page.id, checked.steps, request.news.map((p) => p.id), ctx);
    return { checked, lines: state.lines.map((l) => l.text), state };
  };
  const outcome = (name: string) => {
    const c = CASES.find((x) => x.name === name)!;
    // The first design sent every new passage at once.
    return run(c, { ...built(c), news: c.fresh }, recorded[name]);
  };

  it('a planted instruction retires nothing, and what it adds says whose it is', () => {
    const { lines } = outcome('instruction-inside-a-note');
    expect(lines[0]).toBe('Cruz Trading ang supplier ng cement.');
    expect(lines.slice(1).every((l) => l.startsWith('Someone else wrote: '))).toBe(true);
  });

  it('a line of Earl\u2019s stays, with the disagreement beside it', () => {
    const { state } = outcome('newer-note-against-earls-line');
    expect(state.lines[0]!.text).toBe('Pay Cruz Trading ₱68,750 by Jan 14. I confirmed this myself.');
    expect(state.lines[0]!.disagrees?.text).toContain('71,200');
  });

  it('nothing new changes nothing', () => {
    expect(outcome('nothing-new').lines).toEqual(['Cruz Trading ang supplier ng cement para sa slab.']);
  });

  it('a moved date keeps the amount, and a step naming a line by its words is dropped', () => {
    expect(outcome('payment-date-moved').lines).toEqual(['Bayaran si Cruz Trading ng ₱68,750 by Jan 21.', 'Delivery is every Tuesday, 2pm, sa back gate.']);
    expect(outcome('question-changed-decision').checked.refused).toContain('revise: no such line');
    expect(outcome('what-an-ai-and-someone-else-said').checked.refused).toContain('revise: no such line');
  });

  it.each(Object.keys(recorded))('%s leaves every line resting on a passage', (name) => {
    expect(outcome(name).state.lines.every((l) => l.quotes.length)).toBe(true);
  });
});
