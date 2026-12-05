// Relative, not "@/…": these modules are also loaded by the headless tests,
// which run under plain Node and have no bundler alias.
import type { Clip, Track } from "../model/types.ts";
import { clipDuration, clipEnd } from "../model/types.ts";

/**
 * Audio model and mixing maths.
 *
 * Deliberately headless: no Web Audio, no DOM. The browser engine in
 * `apps/editor/src/lib/audioEngine.ts` asks these functions what to schedule
 * and at what gain, which is what makes the awkward parts — fade overlap,
 * speed-adjusted source offsets, a clip that starts mid-way through a seek —
 * testable without a sound card.
 */

/** Peak bins stored per second of source. 40 is ~25 ms resolution: enough to
 *  read a beat at timeline zoom, small enough that a 10-minute track is 24 000
 *  numbers rather than megabytes of samples. */
export const PEAKS_PER_SECOND = 40;

export interface AudioAsset {
  id: string;
  name: string;
  /** data: URL — keeps export and reload free of CORS and of dead blob: URLs */
  src: string;
  /** full length of the source, seconds */
  duration: number;
  sampleRate: number;
  channels: number;
  /**
   * Normalised 0..1 amplitude per bin, `PEAKS_PER_SECOND` bins per second.
   * One value per bin rather than min/max: the waveform is drawn mirrored
   * about the centre line, so the second half would be redundant.
   */
  peaks: number[];
}

/**
 * Gain for a clip at an absolute timeline time, 0..1.
 *
 * Fades are linear in amplitude. Where fadeIn and fadeOut overlap — a clip
 * shorter than its own fades — both apply, so the clip peaks in the middle and
 * never jumps to full volume. Taking the product rather than the minimum is
 * what makes that continuous.
 */
export function clipGainAt(clip: Clip, t: number): number {
  if (clip.muted) return 0;
  const start = clip.start;
  const end = clipEnd(clip);
  if (t < start || t >= end) return 0;

  let g = Math.max(0, Math.min(100, clip.volume)) / 100;

  const into = t - start;
  const until = end - t;
  if (clip.fadeIn > 0 && into < clip.fadeIn) g *= into / clip.fadeIn;
  if (clip.fadeOut > 0 && until < clip.fadeOut) g *= until / clip.fadeOut;

  return Math.max(0, Math.min(1, g));
}

/** Is this clip audible at all? A track mute or a zero volume silences it. */
export function isAudible(clip: Clip, tracks: Track[]): boolean {
  if (clip.muted || clip.volume <= 0) return false;
  const track = tracks[clip.track];
  return !track?.muted;
}

/**
 * What to hand the audio engine for one clip, given where playback starts.
 *
 * `when` is seconds from now, `offset` is seconds into the source, and
 * `duration` is how much source to play. Starting mid-clip is the case worth
 * being careful about: `offset` has to advance by the elapsed timeline time
 * *scaled by speed*, because a clip at 2× consumes two seconds of source per
 * timeline second.
 *
 * Returns null when the clip has already finished at `from`.
 */
export interface ScheduledClip {
  clip: Clip;
  /** seconds from the playback start at which to begin */
  when: number;
  /** seconds into the source media */
  offset: number;
  /** seconds of source to play (already speed-scaled) */
  duration: number;
  /** playback rate to apply */
  rate: number;
}

export function scheduleClip(clip: Clip, from: number): ScheduledClip | null {
  const end = clipEnd(clip);
  if (end <= from) return null;

  const speed = clip.speed || 1;
  const rate = speed;

  if (clip.start >= from) {
    return {
      clip,
      when: clip.start - from,
      offset: clip.inPoint,
      duration: clip.outPoint - clip.inPoint,
      rate,
    };
  }

  // Playback starts part-way through this clip.
  const elapsed = from - clip.start;
  const offset = clip.inPoint + elapsed * speed;
  return {
    clip,
    when: 0,
    offset,
    duration: Math.max(0, clip.outPoint - offset),
    rate,
  };
}

/**
 * Everything that should be sounding from `from` onwards, in start order.
 * Muted clips and clips on muted tracks are dropped here rather than scheduled
 * at zero gain, so the engine allocates no nodes for them.
 */
export function scheduleFrom(clips: Clip[], tracks: Track[], from: number): ScheduledClip[] {
  return clips
    .filter((c) => c.kind === "audio" && isAudible(c, tracks))
    .map((c) => scheduleClip(c, from))
    .filter((s): s is ScheduledClip => s !== null)
    .sort((a, b) => a.when - b.when);
}

/**
 * Fade envelope for a scheduled clip, as points relative to its own start.
 *
 * Returned as explicit ramp points rather than a function so the engine can
 * hand them straight to `linearRampToValueAtTime`, which schedules on the
 * audio thread and so does not stutter when the main thread is busy.
 *
 * A clip entered mid-fade gets its true starting gain as the first point,
 * which is why this takes the schedule rather than the clip alone.
 */
export function fadeEnvelope(s: ScheduledClip): { at: number; gain: number }[] {
  const { clip } = s;
  const base = Math.max(0, Math.min(100, clip.volume)) / 100;
  const visible = clipDuration(clip);

  // Where in the clip we are starting, in timeline seconds.
  const enteredAt = s.when > 0 ? 0 : (s.offset - clip.inPoint) / (clip.speed || 1);
  const remaining = visible - enteredAt;
  if (remaining <= 0) return [{ at: 0, gain: 0 }];

  const points: { at: number; gain: number }[] = [];
  const gainAtClipTime = (ct: number) => clipGainAt(clip, clip.start + ct);

  points.push({ at: 0, gain: gainAtClipTime(enteredAt) });

  if (clip.fadeIn > 0 && enteredAt < clip.fadeIn) {
    points.push({ at: clip.fadeIn - enteredAt, gain: gainAtClipTime(clip.fadeIn) });
  }

  const fadeOutAt = visible - clip.fadeOut;
  if (clip.fadeOut > 0 && fadeOutAt > enteredAt) {
    points.push({ at: fadeOutAt - enteredAt, gain: base });
  }

  // Land exactly on the clip's end so an unfaded clip does not click.
  points.push({ at: remaining, gain: clip.fadeOut > 0 ? 0 : base });

  // Strictly increasing times, so the ramps are well-formed.
  return points.filter((p, i, a) => i === 0 || p.at > a[i - 1].at + 1e-4);
}

/**
 * Summed level of every audible clip at `t`, 0..1.
 *
 * Amplitudes add, so overlapping clips can exceed 1 — that IS clipping, and
 * the meter shows it rather than hiding it behind a clamp. The engine applies
 * the same sum to decide whether to warn.
 */
export function mixLevelAt(clips: Clip[], tracks: Track[], t: number): number {
  let sum = 0;
  for (const c of clips) {
    if (c.kind !== "audio" || !isAudible(c, tracks)) continue;
    sum += clipGainAt(c, t);
  }
  return sum;
}

/**
 * Resample an asset's peaks to the clip's trimmed range at `bins` width.
 *
 * Each output bin takes the MAXIMUM of the source bins it covers, not the
 * mean: averaging a waveform as you zoom out turns a drum track into a smooth
 * sausage, and the whole point of the display is seeing where the hits are.
 */
export function clipPeaks(asset: AudioAsset, clip: Clip, bins: number): number[] {
  if (bins <= 0 || !asset.peaks.length) return [];

  const from = Math.max(0, clip.inPoint) * PEAKS_PER_SECOND;
  const to = Math.min(asset.duration, clip.outPoint) * PEAKS_PER_SECOND;
  const span = Math.max(1, to - from);

  const out = new Array<number>(bins).fill(0);
  for (let i = 0; i < bins; i++) {
    const lo = from + (span * i) / bins;
    const hi = from + (span * (i + 1)) / bins;
    let peak = 0;
    for (let j = Math.floor(lo); j < Math.max(Math.floor(lo) + 1, Math.ceil(hi)); j++) {
      const v = asset.peaks[j];
      if (v !== undefined && v > peak) peak = v;
    }
    out[i] = peak;
  }
  return out;
}

/**
 * Peaks from raw channel data, normalised so the loudest bin is 1.
 *
 * Normalising is a display decision: a quiet recording would otherwise render
 * as a flat line and look broken. The gain controls act on the real signal,
 * not on this.
 */
export function peaksFromSamples(
  channels: Float32Array[],
  sampleRate: number,
  perSecond = PEAKS_PER_SECOND,
): number[] {
  if (!channels.length || !channels[0].length) return [];
  const samplesPerBin = Math.max(1, Math.floor(sampleRate / perSecond));
  const bins = Math.ceil(channels[0].length / samplesPerBin);
  const out = new Array<number>(bins).fill(0);

  for (const data of channels) {
    for (let b = 0; b < bins; b++) {
      const start = b * samplesPerBin;
      const end = Math.min(data.length, start + samplesPerBin);
      let peak = out[b];
      for (let i = start; i < end; i++) {
        const v = data[i] < 0 ? -data[i] : data[i];
        if (v > peak) peak = v;
      }
      out[b] = peak;
    }
  }

  const max = out.reduce((m, v) => (v > m ? v : m), 0);
  if (max <= 0) return out;
  return out.map((v) => v / max);
}

/** Total audio length on the timeline; 0 when there is none. */
export function audioDuration(clips: Clip[]): number {
  const audio = clips.filter((c) => c.kind === "audio");
  return audio.length ? Math.max(...audio.map(clipEnd)) : 0;
}

/**
 * Fit an audio clip to a target length by looping or truncating it.
 *
 * Canva's "match to video" behaviour: a 30-second track under a 2-minute edit
 * repeats rather than leaving silence. Returns the clips to lay down, each a
 * full or partial repeat, with a short crossfade at every seam so the loop is
 * not audible as a click.
 */
export function loopToFill(
  clip: Clip,
  target: number,
  newId: () => string,
  seamFade = 0.04,
): Clip[] {
  const one = clipDuration(clip);
  if (one <= 0.05 || target <= 0) return [clip];
  if (one >= target) {
    // Truncate: trim the out-point back to exactly the target.
    const speed = clip.speed || 1;
    return [{ ...clip, outPoint: clip.inPoint + target * speed, fadeOut: Math.min(clip.fadeOut, seamFade) }];
  }

  const out: Clip[] = [];
  let cursor = clip.start;
  const end = clip.start + target;
  let first = true;

  while (cursor < end - 0.01) {
    const remaining = end - cursor;
    const speed = clip.speed || 1;
    const take = Math.min(one, remaining);
    const last = take >= remaining - 0.01;

    out.push({
      ...clip,
      id: first ? clip.id : newId(),
      start: cursor,
      inPoint: clip.inPoint,
      outPoint: clip.inPoint + take * speed,
      // Keep the user's fade at the very start and the very end; seams between
      // repeats get a short equal-power-ish fade so they do not click.
      fadeIn: first ? clip.fadeIn : seamFade,
      fadeOut: last ? clip.fadeOut : seamFade,
      grade: { ...clip.grade },
    });

    cursor += take;
    first = false;
  }

  return out;
}
