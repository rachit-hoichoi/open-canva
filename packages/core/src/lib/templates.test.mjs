import assert from "node:assert/strict";
import { TEMPLATES } from "./templates.ts";
import { cloneElements, makeFrame, makeImage } from "../model/factory.ts";

const SIZES = [[1920, 1080], [1080, 1080], [1080, 1920], [794, 1123], [336, 192], [2480, 3508]];

assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length, "template ids are unique");
for (const t of TEMPLATES) {
  for (const [w, h] of SIZES) {
    for (const [n, page] of [t, ...(t.more ?? [])].entries()) {
      const where = `${t.name} page ${n + 1} at ${w}x${h}`;
      const els = page.build(w, h);
      assert.ok(els.length, `${where} has something on it`);
      assert.equal(new Set(els.map((e) => e.id)).size, els.length, `${where}: ids are unique`);
      assert.ok(page.background, `${where} has a background`);
      for (const e of els) {
        for (const k of ["x", "y", "w", "h", "rotation", "opacity"]) assert.ok(Number.isFinite(e[k]), `${where}: ${e.kind} ${k}`);
        assert.ok(e.w > 0 && e.h > 0, `${where}: ${e.kind} has a size`);
        assert.ok(e.x < w && e.y < h && e.x + e.w > 0 && e.y + e.h > 0, `${where}: ${e.kind} is on the page`);
        if (e.kind === "text")
          assert.ok(e.y >= -1 && e.y + e.h <= h * 1.005, `${where}: "${e.text.slice(0, 20)}" stays on the page`);
      }
    }
  }
}

// A copied picture keeps to the copied frame, not to the one it came from.
{
  const frame = makeFrame("circle", 100, 100, 200);
  const image = { ...makeImage("data:,", 100, 100, 200, 200), frameId: frame.id };
  frame.childId = image.id;
  const [f, i] = cloneElements([frame, image], 10, 10);
  assert.notEqual(f.id, frame.id);
  assert.equal(i.frameId, f.id, "the copy's picture points at the copied frame");
  assert.equal(f.childId, i.id, "and the copied frame at its picture");
}

console.log("templates: all assertions passed");
