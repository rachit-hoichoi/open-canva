import type { DesignDoc } from "@open-canva/core";
import { planPages, plannedSeconds } from "@open-canva/core";
import { stillJob, stills } from "./frames.ts";
import { FootageReader } from "./job.ts";
import { inOrder } from "./pool.ts";

const u16 = (v: number) => [v & 255, (v >> 8) & 255];

/** Everything before the first frame: size, and "repeat for ever". */
export function gifHeader(w: number, h: number): Uint8Array<ArrayBuffer> {
  const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
  return new Uint8Array([
    ...text("GIF89a"), ...u16(w), ...u16(h), 0x70, 0, 0,
    0x21, 0xff, 11, ...text("NETSCAPE2.0"), 3, 1, 0, 0, 0,
  ]);
}

export interface MovieOptions {
  width: number;
  fps: number;
  signal?: AbortSignal;
  /** 0..1 */
  onProgress?: (done: number) => void;
}

/** Each frame is drawn, reduced to 256 colours and packed in a worker of its own. */
export async function makeGif(doc: DesignDoc, o: MovieOptions): Promise<Blob> {
  const plan = planPages(doc), seconds = plannedSeconds(plan);
  if (!plan.length) throw new Error("Every page is hidden, so there is nothing to put in the GIF.");
  const width = Math.max(1, Math.round(o.width)), height = Math.max(1, Math.round((doc.height * width) / doc.width));
  const reader = new FootageReader(), list = stills(doc, plan, o.fps, seconds), parts: BlobPart[] = [gifHeader(width, height)];
  try {
    const frames = inOrder(async () => {
      const s = await list.next();
      if (s.done) return null;
      const { job, onPage, transfer } = await stillJob(doc, plan, s.value, { width, height }, reader);
      return { task: { kind: "gif" as const, job, delay: s.value.count / o.fps }, onPage, transfer, info: s.value.first + s.value.count };
    }, o.signal);
    for await (const { result, info } of frames) { parts.push(result); o.onProgress?.(info / (seconds * o.fps)); }
  } finally { void reader.close(); }
  return new Blob([...parts, new Uint8Array([0x3b])], { type: "image/gif" });
}
