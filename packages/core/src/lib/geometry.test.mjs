/**
 * Geometry assertions.
 *
 *   node --experimental-strip-types src/lib/geometry.test.mjs
 *
 * This file previously only *exported* its two checks and never called them,
 * never imported geometry.ts, and printed nothing while exiting 0 — so the
 * rotation-correct resize property the README advertises was not actually
 * being tested. It now imports the real implementation and runs.
 *
 * The property that matters for resize: dragging a handle must leave the
 * OPPOSITE corner exactly where it was on screen, at any rotation.
 */
import assert from "node:assert/strict";
import { centerOf, hitTest, resizeBox, aabb, unionBox, computeSnap, SNAP_PX, handlePositions, rotateAbout, scaleInto } from "./geometry.ts";

const rad = (d) => (d * Math.PI) / 180;
const rotatePt = (p, o, deg) => {
  if (!deg) return p;
  const a = rad(deg), c = Math.cos(a), s = Math.sin(a);
  const dx = p.x - o.x, dy = p.y - o.y;
  return { x: o.x + dx * c - dy * s, y: o.y + dx * s + dy * c };
};

/** Design-space position of a named corner of a (possibly rotated) box. */
function cornerAt(b, which) {
  const o = centerOf(b);
  const x = which.includes("w") ? b.x : b.x + b.w;
  const y = which.includes("n") ? b.y : b.y + b.h;
  return rotatePt({ x, y }, o, b.rotation);
}

const opposite = { nw: "se", ne: "sw", se: "nw", sw: "ne" };

// ── resize pins the opposite corner, at every rotation ───────
{
  const base = { x: 600, y: 300, w: 400, h: 300, rotation: 0 };
  let checked = 0;
  let worst = 0;

  for (const rotation of [0, 15, 30, 45, 90, 145, 200, 270, 330]) {
    for (const handle of ["nw", "ne", "se", "sw"]) {
      const b = { ...base, rotation };
      const grab = cornerAt(b, handle);
      const target = { x: grab.x + 50, y: grab.y + 50 };

      const nb = resizeBox(b, handle, target, {});
      const anchor = opposite[handle];
      const was = cornerAt(b, anchor);
      const now = cornerAt(nb, anchor);
      const drift = Math.hypot(now.x - was.x, now.y - was.y);
      if (drift > worst) worst = drift;
      checked++;

      assert.ok(
        drift <= 0.5,
        `rot=${rotation} handle=${handle}: anchor drifted ${drift.toFixed(3)}px ` +
        `(${was.x.toFixed(1)},${was.y.toFixed(1)} -> ${now.x.toFixed(1)},${now.y.toFixed(1)})`,
      );
    }
  }
  assert.equal(checked, 36, "every rotation × corner-handle combination is covered");
  console.log(`  resize: ${checked} combinations, worst anchor drift ${worst.toFixed(4)}px`);
}

// ── edge handles move one dimension only ─────────────────────
{
  const b = { x: 100, y: 100, w: 200, h: 100, rotation: 0 };

  const e = resizeBox(b, "e", { x: 350, y: 150 }, {});
  assert.ok(Math.abs(e.h - b.h) < 0.001, "dragging the east handle must not change height");
  assert.ok(e.w > b.w, "but it does change width");
  assert.ok(Math.abs(e.y - b.y) < 0.001, "and does not move the box vertically");

  const s = resizeBox(b, "s", { x: 200, y: 260 }, {});
  assert.ok(Math.abs(s.w - b.w) < 0.001, "dragging the south handle must not change width");
  assert.ok(s.h > b.h, "but it does change height");

  // Dragging the west edge rightwards moves x and shrinks w; the right edge stays.
  const w = resizeBox(b, "w", { x: 150, y: 150 }, {});
  assert.ok(Math.abs((w.x + w.w) - (b.x + b.w)) < 0.5, "the opposite edge is pinned");
}

// ── resize never produces a degenerate box ───────────────────
{
  const b = { x: 100, y: 100, w: 200, h: 100, rotation: 0 };
  // Drag the east handle far past the west edge.
  const flipped = resizeBox(b, "e", { x: -500, y: 150 }, {});
  assert.ok(flipped.w > 0, "width stays positive when a handle is dragged past the far edge");
  assert.ok(flipped.h > 0, "height stays positive");
}

// ── proportional resize keeps the aspect ratio ───────────────
{
  const b = { x: 0, y: 0, w: 400, h: 200, rotation: 0 };
  const r = resizeBox(b, "se", { x: 1000, y: 220 }, { proportional: true });
  const before = b.w / b.h, after = r.w / r.h;
  assert.ok(Math.abs(before - after) < 0.01, `aspect preserved: ${before} vs ${after}`);
}

// ── from-centre resize holds the centre ──────────────────────
{
  const b = { x: 100, y: 100, w: 200, h: 100, rotation: 0 };
  const c0 = centerOf(b);
  const r = resizeBox(b, "se", { x: 400, y: 260 }, { fromCenter: true });
  const c1 = centerOf(r);
  assert.ok(
    Math.hypot(c1.x - c0.x, c1.y - c0.y) < 0.5,
    `centre held: (${c0.x},${c0.y}) -> (${c1.x},${c1.y})`,
  );
}

// ── rotated hit testing agrees with the rendered box ─────────
{
  const b = { x: 100, y: 100, w: 200, h: 100, rotation: 45 };
  const c = centerOf(b);

  assert.ok(hitTest(b, c), "the centre of a rotated box is inside it");
  assert.ok(!hitTest(b, { x: c.x + 400, y: c.y }), "a far point is not");

  // Each rotated corner, pulled very slightly inward, must be inside; pushed
  // outward, must be outside. This is what catches a hit test that forgot to
  // un-rotate the point.
  for (const which of ["nw", "ne", "se", "sw"]) {
    const corner = cornerAt(b, which);
    const toCentre = { x: c.x - corner.x, y: c.y - corner.y };
    const len = Math.hypot(toCentre.x, toCentre.y);
    const unit = { x: toCentre.x / len, y: toCentre.y / len };

    const inside = { x: corner.x + unit.x * 4, y: corner.y + unit.y * 4 };
    const outside = { x: corner.x - unit.x * 8, y: corner.y - unit.y * 8 };

    assert.ok(hitTest(b, inside), `just inside the ${which} corner is a hit`);
    assert.ok(!hitTest(b, outside), `just outside the ${which} corner is not`);
  }

  // An unrotated box, for contrast: the axis-aligned path must still work.
  const flat = { x: 0, y: 0, w: 100, h: 50, rotation: 0 };
  assert.ok(hitTest(flat, { x: 50, y: 25 }));
  assert.ok(!hitTest(flat, { x: 101, y: 25 }), "one pixel past the right edge misses");
  assert.ok(!hitTest(flat, { x: 50, y: -1 }), "one pixel above the top misses");
}

// ── aabb covers a rotated box ────────────────────────────────
{
  const b = { x: 100, y: 100, w: 200, h: 100, rotation: 45 };
  const box = aabb(b);
  for (const which of ["nw", "ne", "se", "sw"]) {
    const p = cornerAt(b, which);
    assert.ok(
      p.x >= box.x - 0.5 && p.x <= box.x + box.w + 0.5 &&
      p.y >= box.y - 0.5 && p.y <= box.y + box.h + 0.5,
      `the ${which} corner lies inside the axis-aligned bounds`,
    );
  }
  // A 45° rotation must widen the bounds beyond the box's own width.
  assert.ok(box.w > b.w, "a rotated box has a wider AABB than itself");

  const flat = aabb({ x: 10, y: 20, w: 30, h: 40, rotation: 0 });
  assert.deepEqual(
    { x: flat.x, y: flat.y, w: flat.w, h: flat.h },
    { x: 10, y: 20, w: 30, h: 40 },
    "an unrotated box is its own AABB",
  );
}

// ── unionBox ─────────────────────────────────────────────────
{
  const u = unionBox([
    { x: 0, y: 0, w: 100, h: 100, rotation: 0 },
    { x: 200, y: 50, w: 100, h: 100, rotation: 0 },
  ]);
  assert.equal(u.x, 0);
  assert.equal(u.y, 0);
  assert.equal(u.x + u.w, 300, "the union spans to the far edge of the last box");
  assert.equal(u.y + u.h, 150);

  const single = unionBox([{ x: 5, y: 6, w: 7, h: 8, rotation: 0 }]);
  assert.equal(single.w, 7, "a single box unions to itself");
}

// ── snapping engages only inside the threshold ───────────────
{
  assert.equal(typeof SNAP_PX, "number", "the measured threshold is exported");
  assert.ok(SNAP_PX > 0 && SNAP_PX <= 10, `a plausible screen-space threshold: ${SNAP_PX}`);

  const page = { w: 1000, h: 1000 };
  const size = { w: 100, h: 100 };

  // computeSnap returns the CORRECTION to apply, not a new position.
  // Page-centre x is 500; an element at x=448 has its centre at 498, 2px
  // short, so the correction is +2 and applying it lands the centre on 500.
  const near = computeSnap({ x: 448, y: 300, ...size }, [], page, 5);
  assert.ok(near.guides.length > 0, "a guide appears when an edge is within the threshold");
  assert.equal(near.dx, 2, "the correction closes the gap exactly");
  assert.equal(448 + near.dx + size.w / 2, 500, "applying it lands the centre on the target");

  // 70px away, with the same 5px threshold: nothing engages.
  const far = computeSnap({ x: 380, y: 300, ...size }, [], page, 5);
  assert.equal(far.guides.length, 0, "no guide appears when nothing is within the threshold");
  assert.equal(far.dx, 0, "and no correction is applied");

  // The boundary itself: 5px in is a snap, 6px out is not.
  assert.equal(computeSnap({ x: 445, y: 300, ...size }, [], page, 5).dx, 5, "exactly at the threshold snaps");
  assert.equal(computeSnap({ x: 444, y: 300, ...size }, [], page, 5).dx, 0, "one pixel past it does not");

  // Already aligned: zero correction, but the guide still shows.
  const aligned = computeSnap({ x: 450, y: 300, ...size }, [], page, 5);
  assert.equal(aligned.dx, 0, "an aligned element is not nudged");
  assert.ok(aligned.guides.length > 0, "but the guide it sits on is reported");

  // Snapping against another element, not just the page.
  const other = { id: "o", kind: "shape", x: 700, y: 0, w: 100, h: 100, rotation: 0 };
  const toOther = computeSnap({ x: 697, y: 300, ...size }, [other], page, 5);
  assert.equal(toOther.dx, 3, "an element's own edge is a snap target");
}

// ── multi-select transforms work from the START boxes ───────
{
  // Scaling two boxes from a 300×100 union into a 600×200 one doubles both,
  // however many pointermove events it takes to get there.
  const a = { id: "a", x: 0, y: 0, w: 100, h: 100, rotation: 0 };
  const b = { id: "b", x: 200, y: 0, w: 100, h: 100, rotation: 0 };
  const from = unionBox([a, b]);
  const to = { x: 0, y: 0, w: 600, h: 200, rotation: 0 };
  const [sa, sb] = scaleInto([a, b], from, to);
  assert.deepEqual(sa, { id: "a", x: 0, y: 0, w: 200, h: 200 });
  assert.deepEqual(sb, { id: "b", x: 400, y: 0, w: 200, h: 200 });

  // Rotating a selection turns it as one body: positions orbit the pivot and
  // each element keeps its own rotation plus the delta.
  const c = { id: "c", x: 90, y: -10, w: 20, h: 20, rotation: 10 }; // centre (100, 0)
  const [rc] = rotateAbout([c], { x: 0, y: 0 }, 90);
  assert.ok(Math.abs(rc.x + c.w / 2) < 1e-9 && Math.abs(rc.y + c.h / 2 - 100) < 1e-9, "centre orbits to (0, 100)");
  assert.equal(rc.rotation, 100, "own rotation plus the delta");
  assert.equal(rotateAbout([c], { x: 0, y: 0 }, 355)[0].rotation, 5, "normalised into [0, 360)");
}

// ── the rotate handle offset is a parameter (screen-constant at any zoom) ───
{
  const box = { x: 0, y: 0, w: 100, h: 100, rotation: 0 };
  assert.equal(handlePositions(box).rotate.y, 146, "46 below the box by default");
  assert.equal(handlePositions(box, 46 / 0.25).rotate.y, 284, "46 screen px at 25% zoom");
}

console.log("geometry: all assertions passed");
