// What every use of Workers AI shares: a daily allowance by name, and what to make of a model that did not answer.
// Kept apart from the Durable Object, without a network, so it is unit tested. What is sent to a model is never
// stored or logged here.
import type { Store } from './owner';

/**
 * What one day may use. Our own limit, whatever the account's plan, and well under the account's free 10,000 neurons,
 * which another app shares. A new use of AI adds its name here.
 */
export const ALLOWANCES = {
  /** Seconds of audio. 60 minutes is about 2,800 neurons (46.63 a minute). */
  voice: 60 * 60,
  /** Neurons, for living notes. */
  living: 1_500,
  /** Neurons, for search by meaning. */
  search: 500,
} as const;
export type Use = keyof typeof ALLOWANCES;

interface Used { day: string; amount: number }

export class Allowance {
  constructor(private readonly store: Store, private readonly now: () => number = Date.now) {}

  /** What is left today. The day is UTC's, which is when the account's free neurons start again. */
  left(use: Use): number {
    return Math.max(0, ALLOWANCES[use] - this.used(use));
  }

  /** Takes it before the model runs, so that two requests cannot both have the last of it. False takes nothing. */
  take(use: Use, amount: number): boolean {
    if (!(amount >= 0) || amount > this.left(use)) return false;
    this.add(use, amount);
    return true;
  }

  /** Puts the count right once the real cost is known: negative gives back, positive may pass the limit. */
  add(use: Use, amount: number): void {
    this.store.put<Used>(`ai:${use}`, { day: this.today(), amount: Math.max(0, this.used(use) + amount) });
  }

  private used(use: Use): number {
    const saved = this.store.get<Used>(`ai:${use}`);
    return saved?.day === this.today() ? saved.amount : 0;
  }

  private today(): string {
    return new Date(this.now()).toISOString().slice(0, 10);
  }
}

/** The part of the AI binding that is used, so that tests can stand in for it. */
export interface Model {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

/**
 * Why a model did not answer: the account has used its free day ('full'), there is no room just now ('busy'), there is
 * no model behind the binding, as in local development ('off'), it ran out of time ('slow', and may have been charged
 * for), or it could not do this one ('failed'). The error's own text is not passed on, since it may quote what was sent.
 */
export function aiTrouble(error: unknown): 'full' | 'busy' | 'off' | 'slow' | 'failed' {
  const text = String((error as { message?: unknown } | null)?.message ?? error);
  if (/\b3036\b|daily free allocation/i.test(text)) return 'full';
  if (/\b(3007|3008)\b|timeout|aborted/i.test(text)) return 'slow';
  if (/needs to be run remotely/i.test(text)) return 'off';
  return /\b3040\b|capacity/i.test(text) ? 'busy' : 'failed';
}
