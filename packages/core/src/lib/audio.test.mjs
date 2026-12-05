/**
 * Audio model assertions.
 *
 *   node --experimental-strip-types src/lib/audio.test.mjs
 *
 * No Web Audio, no DOM — the point of keeping the mixing maths headless is
 * that the awkward cases (overlapping fades, entering a clip mid-way, a
 * speed-adjusted seek) are checkable without a sound card.
 */
import assert from "node:assert/strict";
import {
  clipGainAt, isAudible, scheduleClip, scheduleFrom, fadeEnvelope,
  mixLevelAt, clipPeaks, peaksFromSamples, audioDuration, loopToFill,
  PEAKS_PER_SECOND,
} from "./audio.ts";
import { makeClip } from "./timeline.ts";

const near = (a, b, tol = 1e-6, msg = "") =>
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);

const audio = (over = {}) =>
  makeClip({ kind: "audio", name: "Track", sourceDuration: 30, track: 2, ...over });

const tracks = [
  { id: "t0", kind: "video", name: "Scenes", muted: false, locked: false, hidden: false, height: 64 },
  { id: "t1", kind: "overlay", name: "Media", muted: false, locked: false, hidden: false, height: 56 },
  { id: "t2", kind: "audio", name: "Audio", muted: false, locked: false, hidden: false, height: 48 },
];

// ── gain: volume, bounds, fades ──────────────────────────────
{
  const c = audio({ start: 10, inPoint: 0, outPoint: 10, volume: 100 });

  near(clipGainAt(c, 9.99), 0, 1e-9, "silent before the clip starts");
  near(clipGainAt(c, 20), 0, 1e-9, "silent at the exact end (end is exclusive)");
  near(clipGainAt(c, 15), 1, 1e-9, "full gain in the middle");

  const half = audio({ start: 0, inPoint: 0, outPoint: 10, volume: 50 });
  near(clipGainAt(half, 5), 0.5, 1e-9, "volume scales gain linearly");

  assert.equal(clipGainAt(audio({ muted: true, start: 0, outPoint: 10 }), 5), 0, "muted is silent");
}

// ── fades are linear and hit their endpoints exactly ─────────
{
  const c = audio({ start: 0, inPoint: 0, outPoint: 10, volume: 100, fadeIn: 2, fadeOut: 4 });

  near(clipGainAt(c, 0), 0, 1e-9, "fade-in starts at silence");
  near(clipGainAt(c, 1), 0.5, 1e-9, "fade-in is linear at its midpoint");
  near(clipGainAt(c, 2), 1, 1e-9, "fade-in reaches full gain exactly at its length");
  near(clipGainAt(c, 5), 1, 1e-9, "flat between the fades");
  near(clipGainAt(c, 6), 1, 1e-9, "fade-out has not begun at its start");
  near(clipGainAt(c, 8), 0.5, 1e-9, "fade-out is linear at its midpoint");
  near(clipGainAt(c, 9.999), 0, 1e-3, "fade-out approaches silence at the end");
}

// ── overlapping fades multiply, so the curve stays continuous ─
{
  // 2s clip with a 2s fade in AND a 2s fade out: they cover the whole clip.
  const c = audio({ start: 0, inPoint: 0, outPoint: 2, volume: 100, fadeIn: 2, fadeOut: 2 });

  near(clipGainAt(c, 1), 0.25, 1e-9, "both fades apply where they overlap (0.5 * 0.5)");
  assert.ok(clipGainAt(c, 1) > clipGainAt(c, 0.2), "still peaks in the middle");
  assert.ok(clipGainAt(c, 1) > clipGainAt(c, 1.8), "and falls away again");

  // Monotone up then down — no discontinuity anywhere.
  let prev = -1, rising = true, breaks = 0;
  for (let t = 0; t < 2; t += 0.01) {
    const g = clipGainAt(c, t);
    if (rising && g < prev - 1e-9) rising = false;
    else if (!rising && g > prev + 1e-9) breaks++;
    prev = g;
  }
  assert.equal(breaks, 0, "the overlapped envelope rises then falls, with no second peak");
}

// ── track mute ───────────────────────────────────────────────
{
  const c = audio({ start: 0, outPoint: 5 });
  assert.equal(isAudible(c, tracks), true, "audible on an unmuted track");

  const muted = tracks.map((t, i) => (i === 2 ? { ...t, muted: true } : t));
  assert.equal(isAudible(c, muted), false, "a muted track silences its clips");
  assert.equal(isAudible({ ...c, volume: 0 }, tracks), false, "zero volume is inaudible");
}

// ── scheduling from the start ────────────────────────────────
{
  const c = audio({ start: 4, inPoint: 2, outPoint: 9 });
  const s = scheduleClip(c, 0);

  near(s.when, 4, 1e-9, "waits until its start");
  near(s.offset, 2, 1e-9, "begins at the in-point");
  near(s.duration, 7, 1e-9, "plays the trimmed source length");
  near(s.rate, 1, 1e-9);

  assert.equal(scheduleClip(c, 99), null, "a finished clip schedules nothing");
}

// ── scheduling into the middle of a clip ─────────────────────
{
  const c = audio({ start: 0, inPoint: 5, outPoint: 15 });
  const s = scheduleClip(c, 3);

  near(s.when, 0, 1e-9, "already playing, so it starts immediately");
  near(s.offset, 8, 1e-9, "3s elapsed means 3s further into the source");
  near(s.duration, 7, 1e-9, "only the remainder is left to play");
}

// ── a seek into a sped-up clip advances the source faster ────
{
  const c = audio({ start: 0, inPoint: 0, outPoint: 20, speed: 2 });
  // visible length is 20/2 = 10s
  const s = scheduleClip(c, 3);

  near(s.offset, 6, 1e-9, "at 2x, 3 timeline seconds consume 6 source seconds");
  near(s.rate, 2, 1e-9, "the rate is handed to the engine");
  near(s.duration, 14, 1e-9, "14 source seconds remain");
}

// ── scheduleFrom filters and orders ──────────────────────────
{
  const clips = [
    audio({ id: "a", start: 10, outPoint: 5 }),
    audio({ id: "b", start: 2, outPoint: 5 }),
    audio({ id: "c", start: 0, outPoint: 1, muted: true }),
    makeClip({ kind: "scene", name: "Scene 1", track: 0, start: 0, sourceDuration: 5 }),
  ];
  const out = scheduleFrom(clips, tracks, 0);

  assert.equal(out.length, 2, "muted clips and non-audio clips are not scheduled");
  assert.deepEqual(out.map((s) => s.clip.id), ["b", "a"], "scheduled in start order");
}

// ── fade envelope: shape, ordering, mid-fade entry ───────────
{
  const c = audio({ start: 0, inPoint: 0, outPoint: 10, volume: 100, fadeIn: 2, fadeOut: 2 });
  const env = fadeEnvelope(scheduleClip(c, 0));

  near(env[0].gain, 0, 1e-9, "starts silent");
  near(env[env.length - 1].gain, 0, 1e-9, "ends silent");
  for (let i = 1; i < env.length; i++) {
    assert.ok(env[i].at > env[i - 1].at, "ramp points are strictly increasing in time");
  }
  assert.ok(env.some((p) => Math.abs(p.gain - 1) < 1e-9), "reaches full gain in between");

  // Entering 1s in — half-way up the fade-in.
  const mid = fadeEnvelope(scheduleClip(c, 1));
  near(mid[0].gain, 0.5, 1e-9, "a mid-fade entry starts at its true gain, not at 0");
  near(mid[mid.length - 1].at, 9, 1e-9, "and runs for the clip's remaining length");

  // No fades: a flat envelope that does not click.
  const flat = fadeEnvelope(scheduleClip(audio({ start: 0, outPoint: 5, volume: 80 }), 0));
  near(flat[0].gain, 0.8, 1e-9, "an unfaded clip opens at its volume");
  near(flat[flat.length - 1].gain, 0.8, 1e-9, "and closes at it");
}

// ── mix level sums, and reports clipping honestly ────────────
{
  const a = audio({ id: "a", start: 0, outPoint: 10, volume: 100 });
  const b = audio({ id: "b", start: 0, outPoint: 10, volume: 100 });

  near(mixLevelAt([a], tracks, 5), 1, 1e-9);
  near(mixLevelAt([a, b], tracks, 5), 2, 1e-9, "overlapping clips sum past 1 rather than being clamped");
  near(mixLevelAt([a, b], tracks, 50), 0, 1e-9, "silent outside every clip");
}

// ── peaks: derivation, normalisation, resampling ─────────────
{
  const sampleRate = 4000;
  // 1 second: a quiet half then a loud half.
  const data = new Float32Array(sampleRate);
  for (let i = 0; i < sampleRate; i++) data[i] = i < sampleRate / 2 ? 0.1 : 0.9;

  const peaks = peaksFromSamples([data], sampleRate, PEAKS_PER_SECOND);
  assert.equal(peaks.length, PEAKS_PER_SECOND, "one bin per 1/40 second");
  near(Math.max(...peaks), 1, 1e-6, "normalised so the loudest bin is 1");
  assert.ok(peaks[0] < 0.2, "the quiet half stays quiet relative to the loud half");
  assert.ok(peaks[peaks.length - 1] > 0.9, "the loud half is near the top");

  assert.deepEqual(peaksFromSamples([], 44100), [], "no channels yields no peaks");
  const silence = peaksFromSamples([new Float32Array(1000)], 1000);
  assert.ok(silence.every((v) => v === 0), "digital silence does not divide by zero");
}

{
  // Peaks that ramp 0 → 1 across 10 seconds.
  const total = 10 * PEAKS_PER_SECOND;
  const asset = {
    id: "a1", name: "ramp", src: "", duration: 10, sampleRate: 44100, channels: 1,
    peaks: Array.from({ length: total }, (_, i) => i / (total - 1)),
  };

  const whole = clipPeaks(asset, audio({ inPoint: 0, outPoint: 10 }), 10);
  assert.equal(whole.length, 10, "resampled to the requested bin count");
  for (let i = 1; i < whole.length; i++) {
    assert.ok(whole[i] >= whole[i - 1], "a rising source stays rising when resampled");
  }

  // The second half of the source is louder than the first.
  const late = clipPeaks(asset, audio({ inPoint: 5, outPoint: 10 }), 4);
  const early = clipPeaks(asset, audio({ inPoint: 0, outPoint: 5 }), 4);
  assert.ok(Math.min(...late) > Math.max(...early) - 1e-9, "trimming selects the right region of the waveform");

  assert.deepEqual(clipPeaks(asset, audio({}), 0), [], "zero bins is empty, not a crash");
  assert.deepEqual(
    clipPeaks({ ...asset, peaks: [] }, audio({}), 8), [],
    "an asset with no peaks yields none",
  );

  // Maximum, not mean: one loud spike in a quiet region must survive zooming out.
  const spiky = {
    ...asset,
    peaks: Array.from({ length: total }, (_, i) => (i === 100 ? 1 : 0.05)),
  };
  const zoomedOut = clipPeaks(spiky, audio({ inPoint: 0, outPoint: 10 }), 8);
  near(Math.max(...zoomedOut), 1, 1e-9, "a transient survives being resampled down");
}

// ── audioDuration ────────────────────────────────────────────
{
  assert.equal(audioDuration([]), 0, "no clips, no audio length");
  assert.equal(
    audioDuration([makeClip({ kind: "scene", name: "s", sourceDuration: 60, start: 0 })]), 0,
    "scene clips do not count as audio",
  );
  near(audioDuration([audio({ start: 5, inPoint: 0, outPoint: 10 })]), 15, 1e-9);
}

// ── loopToFill ───────────────────────────────────────────────
{
  let n = 0;
  const id = () => `gen_${n++}`;
  const src = audio({ id: "orig", start: 0, inPoint: 0, outPoint: 10 });

  // Repeat a 10s track under a 35s edit.
  const looped = loopToFill(src, 35, id);
  assert.equal(looped.length, 4, "10s under 35s needs four pieces");
  assert.equal(looped[0].id, "orig", "the first piece keeps the original id");
  near(looped[looped.length - 1].start + (looped[looped.length - 1].outPoint - looped[looped.length - 1].inPoint), 35, 1e-6,
    "the repeats end exactly on the target");

  // Contiguous, with no gaps or overlaps.
  for (let i = 1; i < looped.length; i++) {
    const prevEnd = looped[i - 1].start + (looped[i - 1].outPoint - looped[i - 1].inPoint);
    near(looped[i].start, prevEnd, 1e-6, "repeats are laid end to end");
  }

  // Seams are faded; the outer edges keep the user's own fades.
  assert.equal(looped[0].fadeIn, src.fadeIn, "the first piece keeps the original fade-in");
  assert.equal(looped[looped.length - 1].fadeOut, src.fadeOut, "the last keeps the original fade-out");
  assert.ok(looped[0].fadeOut > 0, "an interior seam is faded so it does not click");
  assert.ok(looped[1].fadeIn > 0, "on both sides of the seam");

  // Longer than the target: truncate instead.
  const cut = loopToFill(src, 4, id);
  assert.equal(cut.length, 1, "a long track is truncated, not looped");
  near(cut[0].outPoint - cut[0].inPoint, 4, 1e-9, "trimmed to exactly the target");

  // Degenerate inputs are returned untouched rather than looping forever.
  assert.equal(loopToFill(src, 0, id).length, 1, "a zero target does not loop");
  assert.equal(loopToFill(audio({ inPoint: 0, outPoint: 0.01 }), 100, id).length, 1,
    "a sliver source does not loop ten thousand times");
}

console.log("audio: all assertions passed");
