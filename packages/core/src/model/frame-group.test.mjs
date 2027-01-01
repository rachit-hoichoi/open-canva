/**
 * makeGroupOf check: the group references exactly its children and its box encloses them.
 *   node --experimental-strip-types packages/core/src/model/frame-group.test.mjs
 */
import assert from "node:assert/strict";
import * as C from "../index.ts";

const a = { ...C.makeShape("rect", 0, 0, 100), x: 0, y: 0, w: 100, h: 100 };
const b = { ...C.makeShape("circle", 0, 0, 50), x: 120, y: 40, w: 50, h: 60 };
const c = { ...C.makeShape("rect", 0, 0, 30), x: 60, y: 200, w: 30, h: 30 };

const g = C.makeGroupOf([a, b, c]);
assert.equal(g.kind, "group");
assert.deepEqual(g.childIds, [a.id, b.id, c.id], "group references its children in order");
assert.ok(g.id && g.id !== a.id, "group has its own id");

// box encloses every child
for (const el of [a, b, c]) {
  assert.ok(g.x <= el.x && g.y <= el.y, `${el.id} top-left inside group`);
  assert.ok(g.x + g.w >= el.x + el.w && g.y + g.h >= el.y + el.h, `${el.id} bottom-right inside group`);
}
assert.equal(g.x, 0, "left edge at 0");
assert.equal(g.x + g.w, 170, "right edge spans the circle");
assert.equal(g.y + g.h, 230, "bottom edge spans the last rect");

console.log("frame-group: all assertions passed");
