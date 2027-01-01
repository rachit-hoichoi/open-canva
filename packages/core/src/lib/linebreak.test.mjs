/**
 * UAX #14 line breaking: wrap at spaces, hyphens and between CJK characters,
 * not only at spaces. Bengali/Arabic (space-separated) are unaffected.
 *
 *   node --experimental-strip-types src/lib/linebreak.test.mjs
 */
import assert from "node:assert/strict";
import * as C from "../index.ts";
import { breakOpportunities, trimEndIndex } from "./linebreak.ts";

// ── raw opportunities ──
{
  const at = (s) => breakOpportunities(s).map((b) => b.position);
  assert.deepEqual(at("hello world"), [6, 11], "break after 'hello ' and at end");
  assert.ok(at("well-being").includes(5), "break allowed after the hyphen");
  assert.equal(trimEndIndex("ab   ", 0, 5), 2, "trailing spaces trimmed");
  assert.equal(breakOpportunities("").length, 0, "empty text has no opportunities");
}

// ── through layoutText (10 units per char at size 20) ──
const measure = (t, f, ls) => ({ width: [...t].length * (f.size * 0.5 + ls), ascent: f.size * 0.8, descent: f.size * 0.2 });
const P = (direction = "auto") => ({
  fontFamily: "s", fontSize: 20, fontWeight: 400, italic: false, underline: false, strikethrough: false,
  color: "#000", align: "left", lineHeight: 1.2, letterSpacing: 0, textCase: "none", direction,
});
const lineTexts = (text, width, dir) => C.layoutText(text, undefined, P(dir), width, measure).lines.map((l) => l.runs.map((r) => r.text).join(""));

{
  // hyphen: break after "-", not mid-letter (width fits "well-" = 50 but not "well-being" = 100)
  assert.deepEqual(lineTexts("well-being", 55), ["well-", "being"], "hyphenated word breaks at the hyphen");
}
{
  // CJK: no spaces, so wrap between characters (each 10 wide; width 25 fits two)
  assert.deepEqual(lineTexts("你好世界", 25), ["你好", "世界"], "CJK wraps between characters");
}
{
  // Latin still wraps at spaces ("alpha beta" = 100 wide fits 105, "gamma" wraps)
  assert.deepEqual(lineTexts("alpha beta gamma", 105), ["alpha beta", "gamma"], "Latin wraps at spaces");
}
{
  // Bengali (space-separated words) wraps at spaces, unchanged — spaces hang
  const ls = lineTexts("আমি বাংলায় গান", 65);
  assert.ok(ls.length >= 2 && ls.every((l) => !l.startsWith(" ")), "Bengali wraps at word spaces");
}

console.log("linebreak: all checks passed");
