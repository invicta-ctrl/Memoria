// Rewriting a living page for one new passage, and nothing else. It runs inside the Durable Object, which has the CPU
// time the free plan's Worker does not. The writing model only ever sees a passage that the checking model let through,
// and each thing it writes is checked again. Nothing sent here is stored or logged.
import { CHECKER, FALLBACK, forMachine, goneInput, instructsInput, MAX_TOKENS, probability, readAnswer, supportedInput, WRITER, written, writerInput } from '../src/living/prompt';
import { SECTIONS, type Section } from '../src/living/types';
import { MAX_REQUEST_BYTES, readReviseRequest, type ReviseAnswer, type ReviseRequest, type SentStep, type SentText } from '../src/living/wire';
import { aiTrouble, type Allowance, type Model } from './ai';

/** How sure the checker has to be. The first two were fitted on 28 made-up notes (docs/living/model-tests.md). */
export const LEAVE_OUT = 0.92;
/** From here a change to a line waits for Earl's yes. */
export const CAREFUL = 0.4;
export const SUPPORTED = 0.7;
export const GONE = 0.7;
/** One passage changes a few lines at most; more is not checked and not taken. */
export const MAX_STEPS = 8;
/** Neurons held back before a passage is taken, and put right once the real cost is known. */
export const RESERVE = 60;

/** Neurons per million tokens in and out (Workers AI pricing, 2026-12-27). */
const RATES: Record<string, [number, number]> = { [WRITER]: [9091, 27273], [FALLBACK]: [31876, 50488], [CHECKER]: [21818, 0] };

/** What a call cost: the neurons the model reports, or its reported tokens at the rate, or a guess from the length. */
export function neurons(model: string, output: unknown, sent: unknown): number {
  const usage = (output as { usage?: Record<string, unknown> } | null)?.usage ?? {};
  const count = (...keys: string[]) => keys.map((k) => usage[k]).find((v): v is number => typeof v === 'number' && v >= 0);
  const reported = count('neurons');
  if (reported !== undefined) return reported;
  const [into, out] = RATES[model]!;
  const tokensIn = count('prompt_tokens', 'input_tokens', 'total_input_tokens') ?? Math.ceil(JSON.stringify(sent).length / 3);
  const tokensOut = out ? (count('completion_tokens', 'output_tokens', 'total_output_tokens') ?? MAX_TOKENS) : 0;
  return (tokensIn * into + tokensOut * out) / 1_000_000;
}

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
// Full, busy, off and failed are answers too, sent as 200: a browser writes an error to its console for any other
// status, and the app keeps the console clean. Only a body that cannot be read is refused.
const reply = (body: ReviseAnswer) => Response.json(body, { headers });
type Trouble = 'full' | 'busy' | 'off' | 'failed';
class Stop extends Error {
  constructor(readonly state: Trouble) {
    super(state);
  }
}

async function body(request: Request): Promise<ReviseRequest | null> {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return null;
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_REQUEST_BYTES) return null;
  try {
    const text = await request.text();
    return text.length > MAX_REQUEST_BYTES ? null : readReviseRequest(JSON.parse(text));
  } catch {
    return null;
  }
}

export async function revise(request: Request, ai: Model | undefined, allowance: Allowance): Promise<Response> {
  const sent = await body(request);
  if (!sent) return Response.json({ message: 'That could not be read.' }, { status: 400, headers });
  if (!ai) return reply({ state: 'off' });
  if (!allowance.take('living', RESERVE)) return reply({ state: 'full' });
  let spent = 0;

  /** One call, counted. An error's own text is not kept, since it may quote what was sent. */
  const run = async (model: string, input: Record<string, unknown>): Promise<unknown> => {
    try {
      const output = await ai.run(model, input);
      spent += neurons(model, output, input);
      return output;
    } catch (error) {
      const why = aiTrouble(error);
      // A model that ran out of time may have done the work, so it stays counted.
      if (why === 'slow') spent += RESERVE / 2;
      throw new Stop(why === 'slow' ? 'busy' : why);
    }
  };
  const ask = async (input: Record<string, unknown>, read = probability) => {
    const p = read(await run(CHECKER, input));
    // No answer from the checker is no check, and nothing is written without one.
    if (p === null) throw new Stop('failed');
    return p;
  };
  const write = async (model: string) => {
    const steps = readAnswer(written(await run(model, writerInput(model, sent))));
    if (!steps) throw new Stop('failed');
    return steps;
  };

  try {
    // A note Earl has read and said to use is a normal note. What the models write from it is still checked.
    const machine = sent.trusted ? 0 : await ask(instructsInput(sent.new.text), forMachine);
    if (machine >= LEAVE_OUT) return reply({ state: 'aside' });
    const careful = machine >= CAREFUL;

    let steps: unknown[];
    try {
      steps = await write(WRITER);
    } catch (error) {
      if (!(error instanceof Stop) || error.state === 'full') throw error;
      steps = await write(FALLBACK);
    }

    const kept: SentStep[] = [];
    for (const step of steps.slice(0, MAX_STEPS)) {
      if (typeof step !== 'object' || step === null) continue;
      const { do: what, line: id, section, text } = step as Record<string, unknown>;
      if (what !== 'add' && what !== 'revise' && what !== 'retire') continue;
      const line = sent.lines.find((l) => l.id === id);
      if (what !== 'add' && !line) continue;
      const under: SentText[] = [sent.new, ...sent.old.filter((o) => line?.passages.includes(o.id))];
      const words = typeof text === 'string' ? text.slice(0, 600) : '';
      if (what !== 'retire' && !words) continue;
      const sure = what === 'retire' ? (await ask(goneInput(under, line!.text))) >= GONE : (await ask(supportedInput(what === 'add' ? [sent.new] : under, words))) >= SUPPORTED;
      if (!sure) continue;
      kept.push({
        do: what,
        ...(line ? { line: line.id } : {}),
        ...(what === 'retire' ? {} : { text: words }),
        ...(SECTIONS.includes(section as Section) ? { section: section as Section } : {}),
      });
    }
    return reply({ state: 'done', steps: kept, careful });
  } catch (error) {
    const state = error instanceof Stop ? error.state : 'failed';
    return reply({ state });
  } finally {
    // Also gives the reserve back when nothing was run.
    allowance.add('living', Math.ceil(spent) - RESERVE);
  }
}
