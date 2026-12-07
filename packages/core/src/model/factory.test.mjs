/**
 * Group helpers.
 *
 *   node --experimental-strip-types src/model/factory.test.mjs
 *
 * A group only stores its members' ids, so every operation that acts on a
 * selection (move, delete, duplicate, paste, duplicate page) has to expand the
 * group to its members and, when it copies, point the copy at the copies.
 */
import assert from "node:assert/strict";
import { cloneElements, expandGroups } from "./factory.ts";

const el = (id, extra = {}) => ({ id, kind: "shape", x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1, ...extra });
const g = (id, childIds) => ({ id, kind: "group", x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1, childIds });

// expansion follows nested groups and keeps each id once
{
  const els = [el("a"), el("b"), el("c"), g("g1", ["a", "b"]), g("g2", ["g1", "c"])];
  assert.deepEqual(expandGroups(["g2"], els).sort(), ["a", "b", "c", "g1", "g2"]);
  assert.deepEqual(expandGroups(["a", "g1"], els).sort(), ["a", "b", "g1"]);
  assert.deepEqual(expandGroups(["c"], els), ["c"], "a plain element expands to itself");
}

// cloning remaps group members and frame children onto the copies
{
  const els = [el("a"), el("img", { kind: "image" }), g("g", ["a"]), el("f", { kind: "frame", childId: "img" })];
  const copies = cloneElements(els, 16, 16);
  const byOld = Object.fromEntries(els.map((e, i) => [e.id, copies[i]]));
  assert.ok(copies.every((c, i) => c.id !== els[i].id), "every copy gets a fresh id");
  assert.deepEqual(byOld.g.childIds, [byOld.a.id], "the group copy points at the copied member");
  assert.equal(byOld.f.childId, byOld.img.id, "the frame copy points at the copied image");
  assert.equal(byOld.a.x, 16, "offset applied");

  // a member that was not copied is dropped rather than shared with the original
  const lone = cloneElements([g("g", ["a"])]);
  assert.deepEqual(lone[0].childIds, []);
}

console.log("factory: all assertions passed");
