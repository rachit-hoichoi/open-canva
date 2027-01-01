/**
 * Bidi: first-strong detection, UBA rule L2 reordering, and that layoutText
 * reorders a mixed line to visual order while leaving pure LTR untouched.
 *
 *   node --experimental-strip-types src/lib/bidi.test.mjs
 */
import assert from "node:assert/strict";
import * as C from "../index.ts";

// ── first-strong direction ──
assert.equal(C.detectDirection("Hello"), "ltr");
assert.equal(C.detectDirection("مرحبا"), "rtl"); // Arabic
assert.equal(C.detectDirection("שלום"), "rtl"); // Hebrew
assert.equal(C.detectDirection("123 €"), null, "no strong character");
assert.equal(C.detectDirection("আমি"), "ltr", "Bengali is left-to-right");

// ── rule L2: reverse nested runs from the deepest level down ──
const lv = (arr) => C.reorderByLevels(arr.map((level, i) => ({ level, i }))).map((x) => x.i);
assert.deepEqual(lv([0, 1, 1, 0]), [0, 2, 1, 3], "one RTL span reverses in place");
assert.deepEqual(lv([1, 1, 2, 1]), [3, 2, 1, 0], "RTL base reverses all, inner LTR stays put");
assert.deepEqual(lv([0, 0, 0]), [0, 1, 2], "pure LTR keeps order");
assert.equal(C.reorderByLevels([{ level: 1 }]).length, 1, "single item unchanged");

// ── end-to-end through layoutText ──
const measure = (t, f, ls) => ({ width: [...t].length * (f.size * 0.5 + ls), ascent: f.size * 0.8, descent: f.size * 0.2 });
const P = (direction = "auto") => ({
  fontFamily: "s", fontSize: 20, fontWeight: 400, italic: false, underline: false, strikethrough: false,
  color: "#000", align: "left", lineHeight: 1.2, letterSpacing: 0, textCase: "none", direction,
});
const line1 = (text, dir) => C.layoutText(text, undefined, P(dir), 1e6, measure).lines[0];
const byX = (line) => [...line.runs].sort((a, b) => a.x - b.x);

{
  // pure LTR: nothing flagged rtl, visual order == logical
  const l = line1("Hello world");
  assert.ok(l.runs.every((r) => !r.rtl), "no RTL runs in Latin text");
  assert.equal(byX(l).map((r) => r.text).join(""), "Hello world", "LTR stays in order");
}
{
  // pure RTL: the run is flagged for right-to-left shaping
  const l = line1("שלום");
  assert.ok(l.runs.some((r) => r.rtl), "Hebrew run marked rtl");
}
{
  // mixed, RTL base: Latin "ab" moves to the visual left of the Arabic
  const l = line1("جد ab");
  const first = byX(l)[0];
  assert.ok(first.text.includes("ab"), `Latin reordered to visual left, got "${first.text}"`);
  assert.equal(first.rtl, false, "the Latin run is left-to-right");
  assert.ok(l.runs.some((r) => r.rtl), "the Arabic run is right-to-left");
}
{
  // Bengali (LTR): no reordering, text stays in logical order
  const l = line1("আমি বাংলায়");
  assert.ok(l.runs.every((r) => !r.rtl), "Bengali is not RTL");
  assert.equal(byX(l).map((r) => r.text).join(""), "আমি বাংলায়", "Bengali order preserved");
}

console.log("bidi: all checks passed");
