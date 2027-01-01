/**
 * Icon-library port checks: the OpenCanvas icon JSON decodes into open-canva's
 * VectorPath model with stroke/fill and even-odd matched to scene.ts, and
 * search (including Arabic) finds icons.
 *
 *   node --experimental-strip-types src/lib/icon-library/icon-library.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { iconPaths, iconStrokeWidth, searchIcons, toIcons } from "./mapping.ts";

const SETS = join(import.meta.dirname, "../../../public/icon-library/sets");
const read = (id) => toIcons(JSON.parse(readFileSync(join(SETS, `${id}.json`), "utf8")));

// Stroked set (lucide): bare path, stroked in element colour at the set width.
const lucide = read("lucide");
assert.ok(lucide.length > 1000, "lucide has its icons");
const heart = lucide.find((i) => i.name === "heart");
assert.ok(heart, "lucide has a heart");
assert.equal(heart.filled, false);
assert.deepEqual(iconPaths(heart), [{ d: heart.d }], "stroke icon is a bare path");
assert.equal(iconStrokeWidth(heart), 2, "lucide stroke width");

// Filled set (bootstrap): fill in element colour, no stroke, no stray fields.
const bootstrap = read("bootstrap");
const bHeart = bootstrap.find((i) => i.name.includes("heart"));
assert.ok(bHeart?.filled, "bootstrap icon is filled");
const [bp] = iconPaths(bHeart);
assert.equal(bp.fill, "currentColor", "filled icon fills with the element colour");
assert.equal(bp.stroke, undefined, "filled icon carries no stroke");
assert.equal(iconStrokeWidth(bHeart), 0, "filled icon has no stroke width");

// The even-odd flag is parsed and threaded onto the VectorPath (holes stay open).
const holed = bootstrap.find((i) => i.evenodd);
assert.ok(holed, "some bootstrap icons use the even-odd rule");
assert.equal(iconPaths(holed)[0].evenodd, true, "even-odd reaches the VectorPath");

// Search: plain and Arabic both find the heart.
assert.ok(searchIcons(lucide, "heart").some((i) => i.name === "heart"), "finds heart by name");
assert.ok(searchIcons(lucide, "قلب").some((i) => i.name === "heart"), "finds heart by Arabic query");
assert.equal(searchIcons(lucide, "").length, lucide.length, "empty query returns all");

console.log(`ok — lucide ${lucide.length}, bootstrap ${bootstrap.length}, even-odd sampled`);
