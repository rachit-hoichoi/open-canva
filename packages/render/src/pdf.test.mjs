/**
 * PDF invisible text layer: words are placed in visual order so selection and
 * copy land on the glyph drawn there. RTL runs mirror (logical-first word sits
 * visually rightmost). The visible PDF is the page raster, so this layer never
 * reshapes — it only needs correct positions.
 *
 *   node --experimental-strip-types src/pdf.test.mjs
 */
import assert from "node:assert/strict";

// Deterministic canvas metric (10 units per character) so measure() runs headless.
globalThis.OffscreenCanvas = class {
  getContext() { return { set font(_v) {}, measureText: (t) => ({ width: [...t].length * 10 }) }; }
};

const { readable } = await import("./pdf.ts");
const font = { family: "s", size: 20, weight: 400, italic: false };
const op = (text, rtl) => ({ t: "text", text, x: 0, y: 0, width: [...text].length * 10, font, spacing: 0, rtl });
const place = (text, rtl) => readable([op(text, rtl)], []).words.map((w) => ({ text: w.text, x: w.m[4], rtl: w.rtl }));

// LTR: words run left→right in logical order.
{
  const ws = place("Hello world", false);
  assert.equal(ws.length, 2);
  assert.ok(ws[0].x < ws[1].x, "LTR word 2 is to the right of word 1");
  assert.ok(!ws[0].rtl, "LTR word not flagged rtl");
}

// RTL: the logical-first word sits visually to the right (mirrored).
{
  const ws = place("مرحبا بالعالم", true);
  assert.equal(ws.length, 2);
  assert.ok(ws[0].x > ws[1].x, `RTL logical-first word is visually rightmost (${ws[0].x} > ${ws[1].x})`);
  assert.ok(ws.every((w) => w.rtl), "RTL words flagged rtl");
  // words stay within the run box [0, width]
  assert.ok(ws.every((w) => w.x >= -0.01), "no word placed left of the run");
}

console.log("pdf text layer ok");
