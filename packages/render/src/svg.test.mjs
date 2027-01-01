/**
 * SVG drop-shadow check: a shape op with a shadow emits an feDropShadow filter,
 * and an 8-digit hex colour is split into flood-color + flood-opacity.
 *
 *   node --experimental-strip-types src/svg.test.mjs
 */
import assert from "node:assert/strict";
import { opsToSvg } from "./svg.ts";

const sh = { dx: 0, dy: 8, blur: 24, color: "#0f172a2e" }; // alpha 0x2e = 46/255 ≈ 0.18

// path shape (e.g. a triangle / full-bleed card)
{
  const svg = opsToSvg([{ t: "path", d: "M0 0 L100 0 L100 100 Z", box: [0, 0, 100, 100], fill: "#ffffff", shadow: sh }], { prefix: "t" });
  assert.match(svg, /<feDropShadow /, "path shadow emits feDropShadow");
  assert.match(svg, /dy="8"/, "offset preserved");
  assert.match(svg, /stdDeviation="12"/, "blur halved into stdDeviation");
  assert.match(svg, /flood-color="#0f172a"/, "8-digit hex split to 6-digit flood-color");
  assert.match(svg, /flood-opacity="0\.18/, "alpha byte becomes flood-opacity");
  assert.match(svg, /filter="url\(#/, "the shape references the filter");
}

// rounded-rect shape (the polaroid / matte card)
{
  const svg = opsToSvg([{ t: "rect", x: 0, y: 0, w: 100, h: 120, r: 8, fill: "#ffffff", shadow: sh }], { prefix: "r" });
  assert.match(svg, /<feDropShadow /, "rect shadow emits feDropShadow");
}

// no shadow → no filter
{
  const svg = opsToSvg([{ t: "path", d: "M0 0 L10 0 L10 10 Z", box: [0, 0, 10, 10], fill: "#000" }], { prefix: "n" });
  assert.doesNotMatch(svg, /feDropShadow/, "plain shape has no shadow filter");
}

console.log("svg shadow ok");
