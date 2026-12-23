import { runTask, type ResultOf, type Task } from "./tasks.ts";

/**
 * Spreads drawing and encoding over the machine's cores.
 *
 * Two cores are left for the page and the browser's own work, and the count
 * stops at six: every worker holds decoded pictures and a full-size canvas, so
 * more of them costs memory faster than it saves time.
 */
export function poolSize(cores = globalThis.navigator?.hardwareConcurrency ?? 4): number {
  return Math.max(1, Math.min(6, cores - 2));
}

interface Waiting { id: number; task: Task; transfer: Transferable[]; urgent: boolean; onPage: boolean; resolve: (v: unknown) => void; reject: (e: Error) => void }
interface Slot { worker: Worker; busy: Waiting | null }

let size = poolSize();
let slots: Slot[] = [];
let queue: Waiting[] = [];
let seq = 0;
let broken = typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined";
let idle: ReturnType<typeof setTimeout> | undefined;
/** Work done on the page shares one canvas, so it goes strictly one at a time. */
let pageWork: Promise<unknown> = Promise.resolve();
function onPage(w: Waiting) {
  pageWork = pageWork.then(() => runTask(w.task)).then(w.resolve, w.reject);
}

/** 0 draws on the page itself; used to measure what the workers are worth. */
export function setPoolSize(n: number | null) {
  size = n ?? poolSize();
  for (const s of slots) if (!s.busy) s.worker.terminate();
  slots = slots.filter((s) => s.busy);
}
export const workersInUse = () => (broken ? 0 : size);

function spawn(): Slot | null {
  try {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "open-canva" });
    const slot: Slot = { worker, busy: null };
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const w = slot.busy;
      if (!w || w.id !== e.data.id) return;
      slot.busy = null;
      if (e.data.error !== undefined) w.reject(new Error(e.data.error)); else w.resolve(e.data.result);
      next();
    };
    worker.onerror = (e) => {
      e.preventDefault();
      // The script itself failed, or the browser killed it for memory. Finish on
      // the page rather than lose the download.
      worker.terminate();
      slots = slots.filter((s) => s !== slot);
      if (!slots.length) broken = true;
      const w = slot.busy;
      slot.busy = null;
      if (w) onPage(w);
      next();
    };
    slots.push(slot);
    return slot;
  } catch { broken = true; return null; }
}

function next() {
  clearTimeout(idle);
  while (queue.length) {
    const slot = slots.find((s) => !s.busy) ?? (slots.length < size && !broken ? spawn() : null);
    if (!slot) {
      if (broken || size === 0) { onPage(queue.shift()!); continue; }
      return;
    }
    const at = Math.max(0, queue.findIndex((w) => w.urgent));
    const [w] = queue.splice(at, 1);
    slot.busy = w;
    try { slot.worker.postMessage({ id: w.id, task: w.task }, w.transfer); } catch (e) { slot.busy = null; w.reject(e as Error); }
  }
  // Each idle worker still holds its canvases, so let them go after a while.
  if (slots.every((s) => !s.busy)) {
    idle = setTimeout(() => { for (const s of slots) s.worker.terminate(); slots = []; }, 20_000);
  }
}

export interface RunOptions {
  transfer?: Transferable[];
  /** ahead of whatever is already waiting */
  urgent?: boolean;
  /** fonts could not be handed over, so only the page can draw this */
  onPage?: boolean;
}

export function run<T extends Task>(task: T, opts: RunOptions = {}): Promise<ResultOf<T>> {
  return new Promise((resolve, reject) => {
    const w: Waiting = { id: ++seq, task, transfer: opts.transfer ?? [], urgent: !!opts.urgent, onPage: !!opts.onPage, resolve: resolve as (v: unknown) => void, reject };
    if (w.onPage) { onPage(w); return; }
    queue.push(w);
    next();
  });
}

/**
 * Runs tasks across the pool and hands the results back in order. `make`
 * returns null when there are no more. Only a couple per worker are in flight,
 * so a long video never piles up in memory.
 */
export async function* inOrder<T extends Task, I>(
  make: (i: number) => Promise<({ task: T; info: I } & RunOptions) | null>,
  signal?: AbortSignal,
): AsyncGenerator<{ result: ResultOf<T>; info: I }> {
  const ahead = Math.max(1, workersInUse()) * 2;
  const flying: { p: Promise<ResultOf<T>>; info: I }[] = [];
  let made = 0, more = true;
  try {
    for (;;) {
      while (more && flying.length < ahead) {
        signal?.throwIfAborted();
        // One at a time: it may be seeking a video.
        const next = await make(made++);
        if (!next) { more = false; break; }
        const p = run(next.task, next);
        p.catch(() => {});
        flying.push({ p, info: next.info });
      }
      const head = flying.shift();
      if (!head) return;
      const result = await head.p;
      signal?.throwIfAborted();
      yield { result, info: head.info };
    }
  } finally {
    for (const f of flying) void f.p.then((r) => { if (typeof ImageBitmap !== "undefined" && r instanceof ImageBitmap) r.close(); }, () => {});
  }
}
