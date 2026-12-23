import type { AudioAsset, DesignDoc } from "@open-canva/core";
import { planPages, plannedSeconds } from "@open-canva/core";
import { stillJob, stills } from "./frames.ts";
import type { MovieOptions } from "./gif.ts";
import { FootageReader } from "./job.ts";
import { writeMp4, type AudioTrack, type Sample } from "./mp4box.ts";
import { inOrder } from "./pool.ts";
import { hasSound, mixdown, type MixSource } from "./sound.ts";

const TIMESCALE = 90_000, RATE = 48_000, AUDIO_BITRATE = 160_000;
const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6 };
const TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, "iec61966-2-1": 13 };
const SPACE: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };

const copy = (c: EncodedVideoChunk | EncodedAudioChunk) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); return b; };
const bytesOf = (d: AllowSharedBufferSource) => ("buffer" in d ? new Uint8Array(d.buffer as ArrayBuffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d as ArrayBuffer).slice());

/** The best H.264 this browser can write at this size, or null. */
export async function videoConfig(width: number, height: number, fps: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined") return null;
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16), rate = blocks * fps;
  const level = blocks <= 3600 && rate <= 108_000 ? "1f" : blocks <= 8192 && rate <= 245_760 ? "28" : blocks <= 8704 && rate <= 522_240 ? "2a" : "33";
  // About 0.12 bits a pixel: flat colour and text need less, footage uses it all.
  const bitrate = Math.round(Math.min(40e6, Math.max(1.5e6, width * height * fps * 0.12)));
  for (const codec of [`avc1.6400${level}`, `avc1.4d00${level}`, `avc1.4200${level}`]) {
    const config: VideoEncoderConfig = { codec, width, height, framerate: fps, bitrate, avc: { format: "avc" }, latencyMode: "quality" };
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch { /* try the next profile */ }
  }
  return null;
}

let delayOnce: Promise<number> | undefined;

/**
 * How much silence this browser's encoder adds before the sound: 2112 samples on
 * a Mac, other amounts elsewhere. Nothing reports it, so send one short burst through.
 */
function encoderDelay(config: AudioEncoderConfig): Promise<number> {
  return (delayOnce ??= (async () => {
    if (typeof AudioDecoder === "undefined") return 0;
    const begin = 4096, length = 12288;
    const chunks: EncodedAudioChunk[] = [];
    let known: AudioDecoderConfig | undefined, seen = 0, where = -1;
    const encoder = new AudioEncoder({ output: (c, meta) => { chunks.push(c); known ??= meta?.decoderConfig; }, error: () => {} });
    encoder.configure(config);
    const data = new Float32Array(length * 2);
    for (let i = 0; i < 64; i++) data[begin + i] = data[length + begin + i] = i % 8 < 4 ? 0.8 : -0.8;
    const sound = new AudioData({ format: "f32-planar", sampleRate: RATE, numberOfFrames: length, numberOfChannels: 2, timestamp: 0, data });
    encoder.encode(sound);
    sound.close();
    await encoder.flush();
    encoder.close();
    if (!known) return 0;
    const decoder = new AudioDecoder({
      output: (d) => {
        const plane = new Float32Array(d.numberOfFrames);
        d.copyTo(plane, { planeIndex: 0, format: "f32-planar" });
        if (where < 0) { const i = plane.findIndex((v) => Math.abs(v) > 0.2); if (i >= 0) where = seen + i; }
        seen += d.numberOfFrames;
        d.close();
      },
      error: () => {},
    });
    decoder.configure(known);
    chunks.forEach((c) => decoder.decode(c));
    await decoder.flush();
    decoder.close();
    return Math.max(0, where - begin);
  })().catch(() => 0));
}

async function encodeSound(mix: MixSource, signal?: AbortSignal): Promise<AudioTrack | null> {
  if (typeof AudioEncoder === "undefined") return null;
  const config: AudioEncoderConfig = { codec: "mp4a.40.2", sampleRate: RATE, numberOfChannels: 2, bitrate: AUDIO_BITRATE };
  try { if (!(await AudioEncoder.isConfigSupported(config)).supported) return null; } catch { return null; }
  const samples: Sample[] = [];
  let about: Uint8Array | null = null, failed: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      if (meta?.decoderConfig?.description) about = bytesOf(meta.decoderConfig.description);
      // An AAC packet is always 1024 samples; counting them avoids drift.
      samples.push({ data: copy(chunk), pts: samples.length * 1024, duration: 1024, key: true });
    },
    error: (e) => { failed = e; },
  });
  encoder.configure(config);
  let at = 0;
  for await (const buffer of mixdown(mix, signal)) {
    const step = RATE;
    for (let i = 0; i < buffer.length; i += step) {
      const n = Math.min(step, buffer.length - i), data = new Float32Array(n * 2);
      for (let c = 0; c < 2; c++) data.set(buffer.getChannelData(c).subarray(i, i + n), c * n);
      const chunk = new AudioData({ format: "f32-planar", sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at / RATE) * 1e6), data });
      encoder.encode(chunk);
      chunk.close();
      at += n;
    }
  }
  await encoder.flush();
  encoder.close();
  if (failed) throw failed;
  return about && samples.length ? { rate: RATE, channels: 2, samples, config: about, bitrate: AUDIO_BITRATE, delay: await encoderDelay(config), length: at } : null;
}

/**
 * Pages, animations, transitions, footage and sound as one MP4.
 *
 * Frames are painted across the worker pool and arrive back in order; the
 * encoder is the browser's own, which uses the video hardware where it can.
 */
export async function makeMp4(doc: DesignDoc, audio: AudioAsset[], o: MovieOptions): Promise<{ blob: Blob; notes: string[] }> {
  const plan = planPages(doc), seconds = plannedSeconds(plan), notes: string[] = [];
  if (!plan.length) throw new Error("Every page is hidden, so there is nothing to put in the video.");
  // H.264 stores colour for blocks of 2x2, so both sides must be even.
  const width = Math.max(2, Math.round(o.width / 2) * 2), height = Math.max(2, Math.round((doc.height * width) / doc.width / 2) * 2);
  const config = await videoConfig(width, height, o.fps);
  if (!config) throw new Error("This browser cannot write H.264 video. Use a current Chrome, Edge or Safari, or download a GIF.");

  const samples: Sample[] = [];
  let avcC: Uint8Array | null = null, space: VideoColorSpaceInit | undefined, failed: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta?.decoderConfig?.description) { avcC = bytesOf(meta.decoderConfig.description); space = meta.decoderConfig.colorSpace; }
      samples.push({ data: copy(chunk), pts: Math.round((chunk.timestamp * TIMESCALE) / 1e6), duration: Math.round(TIMESCALE / o.fps), key: chunk.type === "key" });
    },
    error: (e) => { failed = e; },
  });
  encoder.configure(config);

  const total = Math.max(1, Math.round(seconds * o.fps)), every = Math.round(o.fps * 2);
  const reader = new FootageReader(), list = stills(doc, plan, o.fps, seconds);
  try {
    const pictures = inOrder(async () => {
      const s = await list.next();
      if (s.done) return null;
      const { job, onPage, transfer } = await stillJob(doc, plan, s.value, { width, height }, reader);
      return { task: { kind: "bitmap" as const, job }, onPage, transfer, info: s.value };
    }, o.signal);
    for await (const { result, info } of pictures) {
      try {
        for (let i = 0; i < info.count; i++) {
          if (failed) throw failed;
          o.signal?.throwIfAborted();
          const n = info.first + i;
          // Let the encoder catch up instead of queueing raw frames in memory.
          while (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 2));
          const frame = new VideoFrame(result, { timestamp: Math.round((n * 1e6) / o.fps), duration: Math.round(1e6 / o.fps) });
          encoder.encode(frame, { keyFrame: n % every === 0 });
          frame.close();
          if (n % 10 === 0) o.onProgress?.((n / total) * 0.95);
        }
      } finally { result.close(); }
    }
    await encoder.flush();
    if (failed) throw failed;
  } finally {
    if (encoder.state !== "closed") encoder.close();
    void reader.close();
  }
  if (!avcC) throw new Error("The video encoder did not describe its output, so the file could not be written.");

  let sound: AudioTrack | null = null;
  const mix = { doc, plan, audio, seconds };
  if (hasSound(mix)) {
    sound = await encodeSound(mix, o.signal);
    if (!sound) notes.push("This browser cannot write AAC sound, so the video is silent.");
  }
  const s = space as VideoColorSpaceInit | undefined;
  const color = s?.matrix && s.primaries && s.transfer && SPACE[s.matrix] !== undefined
    ? { primaries: PRIMARIES[s.primaries] ?? 2, transfer: TRANSFER[s.transfer] ?? 2, matrix: SPACE[s.matrix], full: !!s.fullRange } : undefined;
  o.onProgress?.(1);
  return { blob: writeMp4({ width, height, timescale: TIMESCALE, samples, avcC, color }, sound ?? undefined), notes };
}
