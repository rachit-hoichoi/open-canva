/**
 * Ported-shape data check: every shape is a well-formed filled path in a valid
 * box with a unique id, so a corrupt copy or extraction fails loudly.
 *
 *   node --experimental-strip-types src/lib/shape-library/shape-library.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sections = JSON.parse(readFileSync(join(import.meta.dirname, "shapes.json"), "utf8"));
const items = sections.flatMap((s) => s.items);

assert.ok(sections.length >= 5, "several sections");
assert.equal(items.length, 130, "all 130 custom shapes present");

const ids = new Set();
for (const sh of items) {
  assert.ok(sh.id && !ids.has(sh.id), `unique id: ${sh.id}`);
  ids.add(sh.id);
  assert.ok(sh.name, `named: ${sh.id}`);
  assert.match(sh.d, /^[Mm]/, `path starts with a move: ${sh.id}`);
  assert.ok(sh.w > 0 && sh.h > 0, `positive box: ${sh.id} (${sh.w}x${sh.h})`);
}
for (const s of sections) assert.ok(s.title, "section has a title");

console.log(`ok — ${items.length} shapes in ${sections.length} sections, all well-formed`);
