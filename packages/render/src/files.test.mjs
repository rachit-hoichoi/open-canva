// The file writers have no browser in them, so they are checked here.
// Run: node --experimental-strip-types src/files.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clearBackdrop } from "./cutout.ts";
import { gifHeader } from "./gif.ts";
import { writeMp4 } from "./mp4box.ts";
import { lzw, quantize } from "./quantize.ts";
import { crc32, unzip, zip } from "./zip.ts";

const bytes = (s) => new TextEncoder().encode(s);

// --- zip ---------------------------------------------------------------
assert.equal(crc32(bytes("123456789")), 0xcbf43926, "crc32 matches the published check value");
{
  const long = "slide ".repeat(5000);
  const file = await zip([{ name: "a.xml", data: long }, { name: "dir/ü.bin", data: new Uint8Array([0, 1, 2, 255]) }, { name: "b", data: new Blob(["blob"]) }]);
  assert.ok(file.size < long.length / 5, "text is compressed");
  const back = await unzip(file);
  assert.deepEqual([...back.keys()], ["a.xml", "dir/ü.bin", "b"]);
  assert.equal(new TextDecoder().decode(await back.get("a.xml")()), long);
  assert.deepEqual([...await back.get("dir/ü.bin")()], [0, 1, 2, 255]);
  // Another program has to be able to open it, not only our own reader.
  const dir = mkdtempSync(join(tmpdir(), "zip-"));
  try {
    writeFileSync(join(dir, "t.zip"), new Uint8Array(await file.arrayBuffer()));
    let tool = true;
    try { execFileSync("unzip", ["-v"], { stdio: "ignore" }); } catch { tool = false; }
    if (tool) assert.match(execFileSync("unzip", ["-t", join(dir, "t.zip")]).toString(), /No errors/);
  } finally { rmSync(dir, { recursive: true }); }
  await assert.rejects(unzip(new Blob(["not a zip at all, just some words"])));
  await assert.rejects(async () => { for (const read of (await unzip(file, 1000)).values()) await read(); }, "a file that unpacks past the limit is refused");
}

// --- gif ---------------------------------------------------------------
/** A decoder written from the format's description, not from the encoder. */
function unlzw(data) {
  const size = 8, codes = []; // the minimum code size is written by the caller
  let at = 0;
  while (data[at]) { codes.push(...data.subarray(at + 1, at + 1 + data[at])); at += data[at] + 1; }
  const clear = 1 << size, end = clear + 1, out = [];
  let width = size + 1, dict = [], bit = 0, prev = null;
  const reset = () => { dict = Array.from({ length: clear }, (_, i) => [i]); dict.push([], []); width = size + 1; prev = null; };
  reset();
  for (;;) {
    let code = 0;
    for (let i = 0; i < width; i++, bit++) code |= ((codes[bit >> 3] >> (bit & 7)) & 1) << i;
    if (code === clear) { reset(); continue; }
    if (code === end) return out;
    const entry = code < dict.length ? dict[code] : [...prev, prev[0]];
    out.push(...entry);
    if (prev && dict.length < 4096) dict.push([...prev, entry[0]]);
    if (dict.length === 1 << width && width < 12) width++;
    prev = entry;
  }
}
for (const n of [1, 2, 254, 255, 256, 300, 20000]) {
  // Noise fills the dictionary and forces it to start over.
  let seed = 7;
  const index = Uint8Array.from({ length: n }, () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16 & 255);
  assert.deepEqual(unlzw(lzw(index)), [...index], `${n} pixels survive the round trip`);
}
assert.deepEqual(unlzw(lzw(new Uint8Array(9000))), [...new Uint8Array(9000)], "a flat picture too");
{
  const px = new Uint8ClampedArray(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) px.set(i % 64 < 32 ? [220, 30, 30, 255] : [20, 60, 200, 255], i * 4);
  const { palette, index } = quantize(px, 64, 64);
  const at = (i) => [...palette.subarray(index[i] * 3, index[i] * 3 + 3)];
  for (const [i, want] of [[5, [220, 30, 30]], [60, [20, 60, 200]]]) at(i).forEach((v, c) => assert.ok(Math.abs(v - want[c]) <= 8, `colour ${at(i)} is close to ${want}`));
  assert.equal(new TextDecoder().decode(gifHeader(64, 64).subarray(0, 6)), "GIF89a");
}

// --- mp4 ---------------------------------------------------------------
{
  const frame = (pts, key) => ({ data: new Uint8Array([0, 0, 0, 1, 9]), pts, duration: 1000, key });
  const avcC = new Uint8Array([1, 66, 0, 30, 255, 225, 0, 0, 1, 0, 0]);
  const blob = writeMp4({ width: 64, height: 36, timescale: 30000, samples: [frame(0, true), frame(1000, false), frame(2000, false)], avcC });
  const file = new Uint8Array(await blob.arrayBuffer()), v = new DataView(file.buffer);
  const boxes = [];
  for (let at = 0; at < file.length;) { const n = v.getUint32(at); boxes.push(new TextDecoder().decode(file.subarray(at + 4, at + 8))); assert.ok(n >= 8); at += n; }
  assert.deepEqual([...boxes].sort(), ["ftyp", "mdat", "moov"], "the top-level boxes add up to the whole file");
  assert.equal(boxes[0], "ftyp");
  // The first sample offset has to point at the first sample.
  const text = new TextDecoder("latin1").decode(file), stco = text.indexOf("stco");
  const first = v.getUint32(stco + 12);
  assert.deepEqual([...file.subarray(first, first + 5)], [0, 0, 0, 1, 9]);
}

// --- background remover ------------------------------------------------
{
  const w = 60, h = 60, px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inside = Math.hypot(x - 30, y - 30) < 18, hole = Math.hypot(x - 30, y - 30) < 6;
    px.set(inside && !hole ? [180, 40, 60, 255] : [244, 244, 246, 255], (y * w + x) * 4);
  }
  const gone = clearBackdrop(px, w, h, 30);
  assert.equal(px[3], 0, "the corner is cleared");
  assert.equal(px[(30 * w + 18) * 4 + 3], 255, "the subject stays");
  assert.equal(px[(30 * w + 30) * 4 + 3], 255, "the same colour inside the subject stays");
  assert.ok(gone > 1500 && gone < 3000);
}

console.log("render files: all checks passed");
