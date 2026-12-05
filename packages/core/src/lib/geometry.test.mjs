/**
 * Geometry checks that do not need a browser.
 *   node --experimental-strip-types src/lib/geometry.test.mjs
 * (run via `npm run test:geom`)
 *
 * The property that matters for resize: dragging a handle must leave the
 * OPPOSITE corner exactly where it was on screen, at any rotation.
 */
import assert from "node:assert/strict";

const rad = (d) => (d * Math.PI) / 180;
const rotatePt = (p, o, deg) => {
  if (!deg) return p;
  const a = rad(deg), c = Math.cos(a), s = Math.sin(a);
  const dx = p.x - o.x, dy = p.y - o.y;
  return { x: o.x + dx * c - dy * s, y: o.y + dx * s + dy * c };
};
const centerOf = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** Design-space position of a named corner of a (possibly rotated) box. */
function cornerAt(b, which) {
  const o = centerOf(b);
  const x = which.includes("w") ? b.x : b.x + b.w;
  const y = which.includes("n") ? b.y : b.y + b.h;
  return rotatePt({ x, y }, o, b.rotation);
}

const opposite = { nw: "se", ne: "sw", se: "nw", sw: "ne" };

export function checkResize(resizeBox) {
  let failures = 0;
  const base = { x: 600, y: 300, w: 400, h: 300, rotation: 0 };

  for (const rotation of [0, 15, 30, 45, 90, 145, 200, 330]) {
    for (const handle of ["nw", "ne", "se", "sw"]) {
      const b = { ...base, rotation };
      // grab the handle's own corner, then move it 50px right and down
      const grab = cornerAt(b, handle);
      const target = { x: grab.x + 50, y: grab.y + 50 };

      const nb = resizeBox(b, handle, target, {});
      const anchor = opposite[handle];
      const was = cornerAt(b, anchor);
      const now = cornerAt(nb, anchor);
      const drift = Math.hypot(now.x - was.x, now.y - was.y);

      if (drift > 0.5) {
        failures++;
        console.log(`  FAIL rot=${rotation} handle=${handle}: anchor drifted ${drift.toFixed(2)}px ` +
                    `(${was.x.toFixed(1)},${was.y.toFixed(1)} -> ${now.x.toFixed(1)},${now.y.toFixed(1)})`);
      }
    }
  }
  return failures;
}

export function checkHitTest(hitTest) {
  let failures = 0;
  const b = { x: 100, y: 100, w: 200, h: 100, rotation: 45 };
  const c = centerOf(b);
  if (!hitTest(b, c)) { console.log("  FAIL: centre of rotated box not hit"); failures++; }
  // a point just outside a corner, in the rotated frame
  const far = { x: c.x + 400, y: c.y };
  if (hitTest(b, far)) { console.log("  FAIL: far point reported as hit"); failures++; }
  return failures;
}
