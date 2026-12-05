// Relative, not "@/…": these modules are also loaded by the headless tests,
// which run under plain Node and have no bundler alias.
import type { Clip, ColorGrade, Track } from "../model/types.ts";
import { NEUTRAL_GRADE, clipDuration, clipEnd } from "../model/types.ts";

/**
 * Timeline operations.
 *
 * Everything here is pure: take clips in, return new clips out. The store
 * wraps these in a commit() so one gesture is one undo entry.
 *
 * The invariant that makes trimming non-destructive: a clip never loses its
 * source bounds. Trimming only moves `inPoint`/`outPoint` within
 * `0 .. sourceDuration`, so dragging a handle back out restores the frames.
 */

export const uid = () => `c_${Math.random().toString(36).slice(2, 10)}`;

export function makeTrack(kind: Track["kind"], name: string, index: number): Track {
  return {
    id: `t_${Math.random().toString(36).slice(2, 10)}`,
    kind,
    name,
    muted: false,
    locked: false,
    hidden: false,
    height: kind === "audio" ? 48 : index === 0 ? 64 : 56,
  };
}

export function makeClip(partial: Partial<Clip> & { kind: Clip["kind"]; name: string }): Clip {
  const sourceDuration = partial.sourceDuration ?? 5;
  return {
    id: uid(),
    track: 0,
    start: 0,
    inPoint: 0,
    outPoint: sourceDuration,
    sourceDuration,
    speed: 1,
    volume: 100,
    muted: false,
    grade: { ...NEUTRAL_GRADE },
    fadeIn: 0,
    fadeOut: 0,
    ...partial,
  };
}

/** Total project length: the furthest clip end, with a floor. */
export function projectDuration(clips: Clip[]): number {
  if (!clips.length) return 10;
  return Math.max(10, ...clips.map(clipEnd));
}

/**
 * Split a clip at an absolute timeline position.
 *
 * The cut maps back into source time through the clip's speed, so the two
 * halves line up frame-for-frame with the original.
 */
export function splitClip(clip: Clip, at: number): [Clip, Clip] | null {
  const dur = clipDuration(clip);
  const offset = at - clip.start;
  // refuse a cut that would leave a sliver
  if (offset <= 0.05 || offset >= dur - 0.05) return null;

  const sourceCut = clip.inPoint + offset * (clip.speed || 1);
  const left: Clip = { ...clip, outPoint: sourceCut, fadeOut: 0 };
  const right: Clip = {
    ...clip,
    id: uid(),
    start: at,
    inPoint: sourceCut,
    fadeIn: 0,
    grade: { ...clip.grade },
  };
  return [left, right];
}

/**
 * Trim one edge. `edge` is which handle is being dragged, `delta` is the
 * change in timeline seconds.
 *
 * Trimming the left edge moves both the timeline position and the in-point,
 * so the remaining frames stay where they are under the playhead.
 */
export function trimClip(clip: Clip, edge: "in" | "out", delta: number): Clip {
  const speed = clip.speed || 1;
  const minLen = 0.1;

  if (edge === "in") {
    const sourceDelta = delta * speed;
    const nextIn = clamp(clip.inPoint + sourceDelta, 0, clip.outPoint - minLen * speed);
    const applied = (nextIn - clip.inPoint) / speed;
    return { ...clip, inPoint: nextIn, start: clip.start + applied };
  }

  const sourceDelta = delta * speed;
  const nextOut = clamp(clip.outPoint + sourceDelta, clip.inPoint + minLen * speed, clip.sourceDuration);
  return { ...clip, outPoint: nextOut };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Move a clip, snapping its edges to nearby clip edges and to the playhead.
 * `threshold` is in SECONDS (the caller converts from pixels using the current
 * timeline scale), mirroring how the canvas snaps in screen space.
 */
export function moveClip(
  clip: Clip,
  toStart: number,
  others: Clip[],
  playhead: number,
  threshold: number,
): { clip: Clip; snappedTo: number | null } {
  let start = Math.max(0, toStart);
  const dur = clipDuration(clip);

  const targets: number[] = [0, playhead];
  for (const o of others) {
    if (o.id === clip.id) continue;
    targets.push(o.start, clipEnd(o));
  }

  let best: { at: number; dist: number; edge: "start" | "end" } | null = null;
  for (const t of targets) {
    const dStart = Math.abs(start - t);
    if (dStart <= threshold && (!best || dStart < best.dist)) best = { at: t, dist: dStart, edge: "start" };
    const dEnd = Math.abs(start + dur - t);
    if (dEnd <= threshold && (!best || dEnd < best.dist)) best = { at: t, dist: dEnd, edge: "end" };
  }

  let snappedTo: number | null = null;
  if (best) {
    start = best.edge === "start" ? best.at : best.at - dur;
    start = Math.max(0, start);
    snappedTo = best.at;
  }
  return { clip: { ...clip, start }, snappedTo };
}

/**
 * Close the gap left by a removed clip: every later clip on the same track
 * slides back. This is "ripple delete", the behaviour editors expect.
 */
export function rippleDelete(clips: Clip[], id: string): Clip[] {
  const gone = clips.find((c) => c.id === id);
  if (!gone) return clips;
  const gap = clipDuration(gone);
  return clips
    .filter((c) => c.id !== id)
    .map((c) =>
      c.track === gone.track && c.start >= clipEnd(gone) - 0.001
        ? { ...c, start: Math.max(0, c.start - gap) }
        : c,
    );
}

/** Lay every clip on a track end-to-end from 0, removing all gaps. */
export function compactTrack(clips: Clip[], track: number): Clip[] {
  const on = clips.filter((c) => c.track === track).sort((a, b) => a.start - b.start);
  let cursor = 0;
  const moved = new Map<string, number>();
  for (const c of on) {
    moved.set(c.id, cursor);
    cursor += clipDuration(c);
  }
  return clips.map((c) => (moved.has(c.id) ? { ...c, start: moved.get(c.id)! } : c));
}

/** Which clip is under the playhead on a given track? */
export function clipAt(clips: Clip[], track: number, t: number): Clip | null {
  return clips.find((c) => c.track === track && t >= c.start && t < clipEnd(c)) ?? null;
}

/**
 * Turn a grade into a CSS filter string.
 *
 * Temperature and tint have no direct CSS filter, so they are approximated:
 * temperature leans on sepia + hue-rotate, tint on hue-rotate alone. Vibrance
 * is folded into saturation at a reduced weight so it behaves like a gentler
 * saturate, which is what the control implies.
 */
export function gradeToFilter(g: ColorGrade): string {
  const parts: string[] = [];
  if (g.brightness !== 100) parts.push(`brightness(${g.brightness}%)`);
  if (g.contrast !== 100) parts.push(`contrast(${g.contrast}%)`);

  const sat = g.saturate + g.vibrance * 0.5;
  if (Math.round(sat) !== 100) parts.push(`saturate(${Math.max(0, sat)}%)`);

  if (g.temperature) {
    parts.push(`sepia(${Math.min(100, Math.abs(g.temperature) * 0.6)}%)`);
    parts.push(`hue-rotate(${g.temperature > 0 ? -12 : 190}deg)`);
  }
  if (g.tint) parts.push(`hue-rotate(${g.tint * 0.9}deg)`);
  if (g.hueRotate) parts.push(`hue-rotate(${g.hueRotate}deg)`);
  if (g.blur) parts.push(`blur(${g.blur}px)`);
  if (g.fade) parts.push(`opacity(${100 - g.fade * 0.25}%)`);

  return parts.join(" ") || "none";
}

/** Vignette as a radial-gradient overlay; null when the control is at 0. */
export function gradeToVignette(g: ColorGrade): string | null {
  if (!g.vignette) return null;
  const a = (g.vignette / 100) * 0.85;
  return `radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,${a.toFixed(3)}) 100%)`;
}

/** mm:ss or h:mm:ss, plus frames when fps is supplied. */
export function formatTime(seconds: number, fps?: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const base = h
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
  if (!fps) return base;
  const f = Math.floor((s % 1) * fps);
  return `${base}.${String(f).padStart(2, "0")}`;
}

/**
 * Ruler ticks for a given visible span. Picks a step from a standard ladder so
 * labels stay readable at any zoom — 1s when zoomed right in, 5 minutes when
 * looking at a whole long edit.
 */
export function rulerSteps(visibleSeconds: number, pxPerSecond: number): { major: number; minor: number } {
  const ladder = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  // aim for a major tick roughly every 90px
  const want = 90 / Math.max(0.01, pxPerSecond);
  const major = ladder.find((v) => v >= want) ?? ladder[ladder.length - 1];
  const minor = major / (major >= 60 ? 4 : 5);
  void visibleSeconds;
  return { major, minor };
}
