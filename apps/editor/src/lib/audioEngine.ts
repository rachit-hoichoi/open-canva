import type { AudioAsset, Clip, ScheduledClip, Track } from "@open-canva/core";
import { fadeEnvelope, peaksFromSamples, scheduleFrom } from "@open-canva/core";

/**
 * Web Audio playback for the timeline.
 *
 * The scheduling decisions — what plays, from which source offset, at what
 * gain — all live in `@open-canva/core/audio` and are tested headlessly. This
 * file is only the part that cannot be: creating nodes, decoding files, and
 * keeping the audio clock and the visual playhead in step.
 *
 * Two things shape the design:
 *
 * 1. **Everything is scheduled ahead on the audio clock.** Driving gain from
 *    requestAnimationFrame would make every fade stutter whenever the main
 *    thread is busy — which, in an editor, is constantly. Ramps go to
 *    `linearRampToValueAtTime` and then run on the audio thread.
 * 2. **A seek tears down and rebuilds.** `AudioBufferSourceNode` is one-shot
 *    and cannot be restarted, so there is no cheaper option, and trying to
 *    reuse nodes is how you get clips that play twice.
 */

/** A decoded buffer plus the peaks the timeline draws. */
export interface DecodedAudio {
  buffer: AudioBuffer;
  asset: AudioAsset;
}

type Voice = { source: AudioBufferSourceNode; gain: GainNode };

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices: Voice[] = [];
  private buffers = new Map<string, AudioBuffer>();

  /** ctx.currentTime at which the current playback run began. */
  private startedAt = 0;
  /** the timeline position that `startedAt` corresponds to */
  private startedFrom = 0;
  private running = false;

  /**
   * Created on first use, not in the constructor: browsers start an
   * AudioContext suspended until a user gesture, and making one at page load
   * just produces a console warning and a context that has to be resumed
   * anyway.
   */
  private context(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 1;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  get sampleRate(): number {
    return this.ctx?.sampleRate ?? 44100;
  }

  /** Decode a file into a buffer plus a peak summary for the waveform. */
  async decode(file: File): Promise<DecodedAudio> {
    const ctx = this.context();
    const bytes = await file.arrayBuffer();
    // decodeAudioData detaches the buffer it is given, so a retry would fail
    // on an already-detached ArrayBuffer — slice to keep this callable twice.
    const buffer = await ctx.decodeAudioData(bytes.slice(0));

    const channels: Float32Array[] = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));

    const src = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(new Error(`Could not read ${file.name}`));
      r.readAsDataURL(file);
    });

    const asset: AudioAsset = {
      id: `au_${Math.random().toString(36).slice(2, 10)}`,
      name: file.name.replace(/\.[^.]+$/, ""),
      src,
      duration: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
      peaks: peaksFromSamples(channels, buffer.sampleRate),
    };

    this.buffers.set(asset.id, buffer);
    return { buffer, asset };
  }

  /**
   * Re-decode an asset from its stored data: URL.
   *
   * Needed after a reload: the document persists the data URL but not the
   * decoded buffer, so the first play after restoring has to rebuild it.
   */
  async rehydrate(asset: AudioAsset): Promise<void> {
    if (this.buffers.has(asset.id)) return;
    const ctx = this.context();
    const res = await fetch(asset.src);
    const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
    this.buffers.set(asset.id, buffer);
  }

  has(assetId: string): boolean {
    return this.buffers.has(assetId);
  }

  /**
   * Start playback at `from` seconds on the timeline.
   *
   * `assetFor` maps a clip to its asset id; a clip whose buffer has not been
   * decoded yet is skipped rather than silently delaying the whole run.
   */
  async play(
    clips: Clip[],
    tracks: Track[],
    from: number,
    assetFor: (clip: Clip) => string | undefined,
  ): Promise<void> {
    const ctx = this.context();
    if (ctx.state === "suspended") await ctx.resume();

    this.stop();
    this.running = true;
    this.startedFrom = from;
    // A small lead so the first ramp point is in the future — scheduling at
    // exactly currentTime can land in the past by the time it is applied.
    this.startedAt = ctx.currentTime + 0.02;

    for (const s of scheduleFrom(clips, tracks, from)) {
      const id = assetFor(s.clip);
      const buffer = id ? this.buffers.get(id) : undefined;
      if (!buffer) continue;
      this.voice(s, buffer);
    }
  }

  /** Build and start one clip's nodes with its fade envelope pre-scheduled. */
  private voice(s: ScheduledClip, buffer: AudioBuffer) {
    const ctx = this.context();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = s.rate;

    const gain = ctx.createGain();
    const at = this.startedAt + s.when;

    const env = fadeEnvelope(s);
    gain.gain.setValueAtTime(env[0].gain, at);
    for (let i = 1; i < env.length; i++) {
      // The envelope is in timeline seconds; at 2x a clip's 1s fade passes in
      // 0.5s of real time, so the ramp times divide by the rate.
      gain.gain.linearRampToValueAtTime(env[i].gain, at + env[i].at / s.rate);
    }

    source.connect(gain).connect(this.master!);
    source.start(at, s.offset, s.duration / s.rate);

    const voice: Voice = { source, gain };
    source.onended = () => {
      this.voices = this.voices.filter((v) => v !== voice);
      try { gain.disconnect(); } catch { /* already torn down */ }
    };
    this.voices.push(voice);
  }

  /** Stop everything immediately and release the nodes. */
  stop(): void {
    this.running = false;
    for (const v of this.voices) {
      try {
        v.source.onended = null;
        v.source.stop();
      } catch { /* not started, or already stopped */ }
      try { v.source.disconnect(); v.gain.disconnect(); } catch { /* already gone */ }
    }
    this.voices = [];
  }

  /**
   * Where the audio clock thinks the playhead is.
   *
   * The visual playhead follows THIS rather than its own rAF accumulator:
   * audio cannot be nudged to stay in step, so the picture has to follow the
   * sound. Returns null when nothing is playing.
   */
  position(): number | null {
    if (!this.running || !this.ctx) return null;
    return this.startedFrom + (this.ctx.currentTime - this.startedAt);
  }

  /** Master volume, 0..1 — the mute control in the timeline header. */
  setMasterGain(v: number): void {
    if (this.master) this.master.gain.value = Math.max(0, Math.min(1, v));
  }

  /** Release the context entirely. Called when the editor unmounts. */
  dispose(): void {
    this.stop();
    this.buffers.clear();
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }
}

/** One engine per page — an AudioContext is a scarce, expensive resource. */
export const audioEngine = new AudioEngine();
