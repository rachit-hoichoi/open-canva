import type { AudioAsset, Clip, DesignDoc, PlannedPage, ScheduledClip } from "@open-canva/core";
import { fadeEnvelope, scheduleFrom } from "@open-canva/core";
import { loadBlob } from "./assets.ts";
import { footageOn } from "./job.ts";

/**
 * Puts one clip on an audio clock. Shared by live playback and by export, so
 * the file sounds like what was heard.
 */
export function playClip(ctx: BaseAudioContext, out: AudioNode, s: ScheduledClip, buffer: AudioBuffer, zero: number): { source: AudioBufferSourceNode; gain: GainNode } {
  const source = ctx.createBufferSource(), gain = ctx.createGain(), at = zero + s.when;
  source.buffer = buffer;
  source.playbackRate.value = s.rate;
  const env = fadeEnvelope(s);
  gain.gain.setValueAtTime(env[0].gain, at);
  // The envelope is in timeline seconds already, whatever the clip's speed.
  for (let i = 1; i < env.length; i++) gain.gain.linearRampToValueAtTime(env[i].gain, at + env[i].at);
  source.connect(gain).connect(out);
  // `duration` counts seconds of the recording, not of the playback.
  source.start(at, s.offset, s.duration);
  return { source, gain };
}

const RATE = 48000, CHUNK = 60;

export interface MixSource { doc: DesignDoc; plan: PlannedPage[]; audio: AudioAsset[]; seconds: number }

/** The whole soundtrack, a minute at a time so an hour does not fill memory. */
export async function* mixdown({ doc, plan, audio, seconds }: MixSource, signal?: AbortSignal): AsyncGenerator<AudioBuffer> {
  const clips = doc.clips ?? [], tracks = doc.tracks ?? [];
  const decoder = new OfflineAudioContext(2, 1, RATE);
  const decoded = new Map<string, Promise<AudioBuffer | null>>();
  const decode = (src: string) => {
    let p = decoded.get(src);
    if (!p) {
      p = loadBlob(src).then(async (b) => (b ? await decoder.decodeAudioData(await b.arrayBuffer()) : null)).catch(() => null);
      decoded.set(src, p);
    }
    return p;
  };
  const sourceOf = (c: Clip) => audio.find((a) => a.id === c.assetId)?.src;

  for (let from = 0; from < seconds; from += CHUNK) {
    signal?.throwIfAborted();
    const length = Math.min(CHUNK, seconds - from);
    const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(length * RATE)), RATE);
    for (const s of scheduleFrom(clips, tracks, from)) {
      const src = s.when < length ? sourceOf(s.clip) : undefined;
      const buffer = src ? await decode(src) : null;
      if (buffer) playClip(ctx, ctx.destination, s, buffer, 0);
    }
    for (const p of plan) {
      if (p.end <= from || p.start >= from + length) continue;
      for (const el of footageOn(p.page)) {
        if (el.muted || el.volume <= 0) continue;
        const buffer = await decode(el.src);
        if (!buffer) continue;
        const cut = Math.max(0.05, el.trimEnd - el.trimStart), into = Math.max(0, from - p.start);
        const left = p.end - Math.max(from, p.start);
        if (!el.loop && into >= cut) continue;
        const source = ctx.createBufferSource(), gain = ctx.createGain();
        source.buffer = buffer;
        gain.gain.value = Math.min(1, el.volume / 100);
        source.connect(gain).connect(ctx.destination);
        if (el.loop) { source.loop = true; source.loopStart = el.trimStart; source.loopEnd = el.trimEnd; }
        source.start(Math.max(0, p.start - from), el.trimStart + (into % cut), el.loop ? left : Math.min(left, cut - into));
      }
    }
    yield await ctx.startRendering();
  }
}

/** Is there anything to hear? Saves writing an empty track. */
export function hasSound({ doc, plan }: Pick<MixSource, "doc" | "plan">): boolean {
  return scheduleFrom(doc.clips ?? [], doc.tracks ?? [], 0).length > 0
    || plan.some((p) => footageOn(p.page).some((e) => !e.muted && e.volume > 0));
}
