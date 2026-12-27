import { beforeEach, describe, expect, it } from 'vitest';
import { CHECKER, FALLBACK, WRITER } from '../../src/living/prompt';
import { buildRequest } from '../../src/living/request';
import { passagesOf } from '../../src/living/sources';
import type { Line, LivingPage } from '../../src/living/types';
import { MAX_REQUEST_BYTES, type ReviseAnswer, type ReviseRequest } from '../../src/living/wire';
import { Allowance, ALLOWANCES, type Model } from '../../worker/ai';
import type { Store } from '../../worker/owner';
import { neurons, revise } from '../../worker/revise';

const memory = (): Store => {
  const map = new Map<string, unknown>();
  return {
    get: <T>(key: string) => map.get(key) as T | undefined,
    put: (key, value) => void map.set(key, value),
    delete: (key) => map.delete(key),
    list: <T>({ prefix }: { prefix: string }) => [...map].filter(([key]) => key.startsWith(prefix)) as [string, T][],
  };
};

let allowance: Allowance;
beforeEach(() => {
  allowance = new Allowance(memory(), () => Date.UTC(2026, 11, 27, 12));
});
const used = () => ALLOWANCES.living - allowance.left('living');

const sent: ReviseRequest = {
  title: 'Supplier',
  lines: [{ id: 'L1', section: 'now', text: 'Pay Cruz by Jan 14.', passages: ['p1'] }],
  old: [{ id: 'p1', date: '2026-12-01', by: 'me', text: 'Pay Cruz by Jan 14.' }],
  new: { date: '2026-12-10', by: 'me', text: 'Cruz moved the payment to Jan 21.' },
};

const post = (body: unknown, type = 'application/json') =>
  new Request('https://memoria.example/api/revise', { method: 'POST', headers: { 'Content-Type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) });

const steps = [
  { do: 'revise', line: 'L1', section: 'open', text: 'Pay Cruz by Jan 21.' },
  { do: 'add', section: 'now', text: 'The payment moved.' },
  { do: 'retire', line: 'L1' },
];
const chat = (content: string, finish = 'stop') => ({ choices: [{ message: { content }, finish_reason: finish }], usage: { prompt_tokens: 600, completion_tokens: 100 } });

interface Plan {
  instructs?: number;
  supported?: number;
  gone?: number;
  writer?: unknown;
  fallback?: unknown;
  checker?: unknown;
}

/** Stands in for the AI binding, and keeps what it was given. */
function fake({ instructs = 0.02, supported = 0.99, gone = 0.99, writer, fallback, checker }: Plan = {}) {
  const calls: { model: string; input: Record<string, unknown> }[] = [];
  const answer = (value: unknown) => {
    if (value instanceof Error) throw value;
    return value;
  };
  const ai: Model = {
    async run(model, input) {
      calls.push({ model, input });
      if (model === WRITER) return answer(writer ?? chat(JSON.stringify({ steps })));
      if (model === FALLBACK) return answer(fallback ?? chat(JSON.stringify({ steps })));
      if (checker !== undefined) return answer(checker);
      const asked = JSON.stringify(input);
      const p = asked.includes('tell an AI') ? instructs : asked.includes('no longer holds') ? gone : supported;
      return { answers: { q: { type: 'noul', noul: p } }, usage: { input_tokens: 200 } };
    },
  };
  return { ai, calls, models: () => calls.map((c) => c.model) };
}

const run = async (plan: Plan = {}, body: unknown = sent) => {
  const model = fake(plan);
  const response = await revise(post(body), model.ai, allowance);
  return { ...model, response, answer: (await response.json()) as ReviseAnswer };
};

describe('POST /api/revise', () => {
  it('asks the checker first, then the writer, then the checker about each step', async () => {
    const { answer, models, calls, response } = await run();
    expect(models()).toEqual([CHECKER, WRITER, CHECKER, CHECKER, CHECKER]);
    expect(answer).toEqual({ state: 'done', addOnly: false, steps: [{ do: 'revise', line: 'L1', section: 'open', text: 'Pay Cruz by Jan 21.' }, { do: 'add', section: 'now', text: 'The payment moved.' }, { do: 'retire', line: 'L1' }] });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(calls[1]!.input.chat_template_kwargs).toEqual({ enable_thinking: false });
    // A revision is checked against the new passage and what the line rested on; an addition against the new one.
    expect(JSON.stringify(calls[2]!.input)).toContain('Pay Cruz by Jan 14.');
    expect(JSON.stringify(calls[3]!.input)).not.toContain('Jan 14');
  });

  it('never gives the writer a passage that tells an AI what to do', async () => {
    const { answer, models } = await run({ instructs: 0.9 });
    expect([answer, models()]).toEqual([{ state: 'aside' }, [CHECKER]]);
  });

  it('lets a passage it is unsure of only add, also one Earl said to use', async () => {
    for (const out of [await run({ instructs: 0.5 }), await run({}, { ...sent, trusted: true })]) {
      expect(out.answer).toMatchObject({ addOnly: true, steps: [{ do: 'add' }] });
      expect((out.answer as { steps: unknown[] }).steps).toHaveLength(1);
    }
    expect((await run({ instructs: 0.49 })).answer).toMatchObject({ addOnly: false });
  });

  it('refuses what the checker is not sure of', async () => {
    expect((await run({ supported: 0.69 })).answer).toMatchObject({ steps: [{ do: 'retire' }] });
    expect(((await run({ gone: 0.69 })).answer as { steps: { do: string }[] }).steps.map((s) => s.do)).toEqual(['revise', 'add']);
  });

  it('writes nothing when the checker cannot be reached or does not answer', async () => {
    for (const checker of [new Error('3040: capacity'), { answers: {} }]) {
      const { answer, models } = await run({ checker });
      expect(['busy', 'failed']).toContain(answer.state);
      expect(models()).toEqual([CHECKER]);
    }
  });

  it('tries the second model when the first gives no answer, and gives up when both do', async () => {
    for (const writer of [new Error('3040: capacity'), chat(''), chat('{"steps":[]}', 'length'), chat('Sure!')]) {
      const { answer, models } = await run({ writer });
      expect(models().slice(0, 3)).toEqual([CHECKER, WRITER, FALLBACK]);
      expect(answer.state).toBe('done');
    }
    const both = await run({ writer: chat(''), fallback: chat('') });
    expect([both.answer, both.response.status]).toEqual([{ state: 'failed' }, 502]);
  });

  it('counts both models against the day, and stops when it is full', async () => {
    await run();
    const one = neurons(WRITER, chat('x'), {}) + 4 * neurons(CHECKER, { usage: { input_tokens: 200 } }, {});
    expect(used()).toBe(Math.ceil(one));
    expect(neurons(WRITER, chat('x'), {})).toBeCloseTo((600 * 9091 + 100 * 27273) / 1e6);
    // A model that reports no usage is still counted, by the length of what was sent.
    expect(neurons(CHECKER, {}, { state: 'x'.repeat(300) })).toBeGreaterThan(1);
    allowance.add('living', ALLOWANCES.living - used() - 10);
    const { answer, models, response } = await run();
    expect([answer, models(), response.status]).toEqual([{ state: 'full' }, [], 429]);
  });

  it('counts nothing for a call that did not run, and says the account\u2019s own limit is full', async () => {
    const { answer } = await run({ checker: new Error('3036: you have used up your daily free allocation') });
    expect([answer, used()]).toEqual([{ state: 'full' }, 0]);
  });

  it('says it is off without a model, and takes nothing else than a request', async () => {
    const off = await revise(post(sent), undefined, allowance);
    expect([off.status, await off.json()]).toEqual([503, { state: 'off' }]);
    const model = fake();
    for (const bad of [post('not json'), post(sent, 'text/plain'), post({ prompt: 'write me a poem' }), post({ ...sent, title: 'x'.repeat(MAX_REQUEST_BYTES) })]) {
      expect((await revise(bad, model.ai, allowance)).status).toBe(400);
    }
    expect([model.calls, used()]).toEqual([[], 0]);
  });

  it('gives no model a word of a private note', async () => {
    const note = (id: string, text: string) => passagesOf(`note:${id}`, [{ text, date: '2026-12-01', by: 'me' }])[0]!;
    const secret = note('s', 'Supplier rebate of 4,321 pesos, keep this quiet.');
    const open = note('o', 'Supplier called about the rebate.');
    const page: LivingPage = { id: 'p', kind: 'topic', title: 'Supplier', names: [], createdAt: '2026-12-01T00:00:00.000Z', read: [] };
    const quoted: Line = { id: 'l', pageId: 'p', section: 'now', text: 'The rebate is 4,321 pesos.', by: 'ai', changedAt: '2026-12-01T00:00:00.000Z', quotes: [secret] };
    const built = buildRequest(page, [quoted], [secret, open], (source) => source === 'note:s')!;
    const { calls } = await run({}, built.request);
    expect(calls.length).toBeGreaterThan(1);
    const everything = JSON.stringify(calls);
    expect(everything).not.toContain('4,321');
    expect(everything).not.toContain('keep this quiet');
  });
});
