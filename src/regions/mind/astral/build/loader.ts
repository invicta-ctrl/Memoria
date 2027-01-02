// The page's side of building the map. It fetches, hands pages to the worker, and puts together what comes back.
// Only the note records stay here (for names, search and the panel); everything slow happens in the worker.
import type { Graph } from '../data/graph';
import type { NoteRecord, NoteSource } from '../data/types';
import type { Layout, LayoutKind } from '../layout/layouts';
import type { Prepared } from './prepare';
import type { FromWorker, ToWorker } from './session';

export interface Built { graph: Graph; prepared: Prepared; hidden: number; done: boolean }
export interface Port {
  terminate?(): void;
  postMessage(message: ToWorker, transfer?: Transferable[]): void;
  onmessage: ((e: { data: FromWorker }) => void) | null;
}
export interface LoadOptions { kind: LayoutKind; others: boolean; /** read again: keep every place that can be kept */ keep?: boolean }

/** How often a map still coming in is redrawn, at most. */
const GROW_EVERY_MS = 2500;

export class Loader {
  private job = 0;
  private notes: NoteRecord[] = [];
  private at = new Map<string, number>();
  private publish: (built: Built) => void = () => {};
  private settle: { done: () => void; fail: (e: Error) => void } | null = null;
  private building = false;
  onLayouts: (layouts: Partial<Record<LayoutKind, Layout>>) => void = () => {};

  /** The app is gone, and its worker with it. */
  end() {
    this.job = -1;
    this.port.terminate?.();
  }

  constructor(private readonly port: Port) {
    port.onmessage = (e) => this.hear(e.data);
  }

  private add(notes: NoteRecord[]) {
    for (const n of notes) {
      const i = this.at.get(n.id);
      if (i === undefined) this.at.set(n.id, this.notes.push(n) - 1);
      else this.notes[i] = n;
    }
  }

  private hear(reply: FromWorker) {
    if (reply.job !== this.job) return;
    if (reply.type === 'layouts') return this.onLayouts(reply.layouts);
    this.building = false;
    if (reply.type === 'failed') {
      this.settle?.fail(new Error(reply.message));
      this.settle = null;
      return;
    }
    if (reply.type === 'built') {
      const { order, dots, ...plain } = reply.graph;
      const notes = [...Array.from(order, (i) => this.notes[i]!), ...dots];
      const index = new Map<string, number>();
      for (let i = 0; i < notes.length; i++) index.set(notes[i]!.id, i);
      // a growing map is not drawn until it has something in it
      if (reply.final || notes.length) this.publish({ graph: { ...plain, notes, index }, prepared: reply.prepared, hidden: reply.hidden, done: reply.final });
      if (!reply.final) return;
    }
    this.settle?.done();
    this.settle = null;
  }

  private build(options: LoadOptions, final: boolean) {
    this.building = true;
    this.port.postMessage({ type: 'build', job: this.job, kind: options.kind, others: options.others, final, keep: !!options.keep });
  }

  /** Resolves once the whole map is built, or found unchanged. */
  async load(source: NoteSource, options: LoadOptions, publish: (built: Built) => void, stop?: AbortSignal) {
    const job = ++this.job;
    this.notes = [];
    this.at = new Map();
    this.publish = publish;
    this.settle = null;
    this.building = false;
    this.port.postMessage({ type: 'start', job });
    const current = () => job === this.job && !stop?.aborted;
    const whole = () =>
      new Promise<void>((done, fail) => {
        this.settle = { done, fail };
        this.build(options, true);
      });
    // the first pages get a moment to arrive together, so the map opens in one piece
    let last = performance.now() - GROW_EVERY_MS + 150;
    try {
      for await (const page of source.pages()) {
        if (!current()) return;
        this.add(page.notes ?? []);
        this.port.postMessage({ type: 'page', job, page });
        // a map being read again stays as it is until the new one is whole
        if (!options.keep && !this.building && performance.now() - last >= GROW_EVERY_MS) {
          this.build(options, false);
          last = performance.now();
        }
      }
    } catch (error) {
      // what did arrive is still shown
      if (current() && !options.keep) await whole().catch(() => undefined);
      throw error;
    }
    if (current()) await whole();
  }

  /** The same records again, with tool activity shown or not: nothing is fetched. */
  rebuild(options: LoadOptions) {
    this.build({ ...options, keep: true }, true);
  }

  layouts(kinds: LayoutKind[]) {
    this.port.postMessage({ type: 'layouts', job: this.job, kinds });
  }
}
