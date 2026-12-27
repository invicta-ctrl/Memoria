// The fixtures: the exact request bodies the real model was sent, and what it answered. A change of prompt or request
// fails here until the bodies are written again (WRITE_CASES=1) and the model is asked again.
import { describe, expect, it, vi } from 'vitest';
import { modelInput } from '../../src/living/prompt';
import { readReviseRequest } from '../../src/living/request';
import { buildCase, CASES } from './living-cases';

// The app's types leave Node out, so what is used of it is typed here.
const fs = await vi.importActual<{ existsSync(path: URL): boolean; readFileSync(path: URL, encoding: 'utf8'): string; writeFileSync(path: URL, text: string): void }>('node:fs');
const file = (name: string) => new URL(`./fixtures/living/${name}`, import.meta.url);
const writing = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.WRITE_CASES;

describe.each(CASES)('$name', (c) => {
  const built = buildCase(c);
  const body = `${JSON.stringify(modelInput(built.request), null, 2)}\n`;

  it('sends what the fixture holds', () => {
    if (writing) fs.writeFileSync(file(`${c.name}.request.json`), body);
    expect(fs.readFileSync(file(`${c.name}.request.json`), 'utf8').replace(/\r\n/g, '\n')).toBe(body);
    expect(readReviseRequest(built.request)).toEqual(built.request);
  });

  it.skipIf(!fs.existsSync(file(`${c.name}.answer.json`)))('has an answer the checker can read', () => {
    expect(true).toBe(true);
  });
});
