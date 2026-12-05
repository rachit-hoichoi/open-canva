/**
 * Curved-text geometry.
 *
 *   node --experimental-strip-types src/lib/curve.test.mjs
 *
 * The invariant that matters: the baseline's ARC LENGTH equals the element
 * width at every curve amount. If that slips, the glyphs rescale as the slider
 * moves and the text no longer fits the box it was typed into.
 */
import assert from "node:assert/strict";
import { curvedTextPath, curveAnchor, MAX_CURVE_DEG } from "./curve.ts";

/** Pull the numbers back out of "M x y A rx ry rot large sweep x y". */
function parse(d) {
  const n = d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi).map(Number);
  const [x0, y0, rx, ry, rot, large, sweep, x1, y1] = n;
  return { x0, y0, rx, ry, rot, large, sweep, x1, y1 };
}

// ── a zero curve is not an arc ───────────────────────────────
{
  assert.equal(curvedTextPath(400, 100, 0, 48), null, "curve 0 has no path");
  assert.equal(curvedTextPath(400, 100, 0.0001, 48), null, "a curve that rounds to nothing has no path");
  assert.equal(curvedTextPath(0, 100, 50, 48), null, "a zero-width element has no path");
  assert.equal(curvedTextPath(400, 100, NaN, 48), null, "NaN is rejected rather than producing NaN coordinates");
}

// ── arc length always equals the width ───────────────────────
{
  let worst = 0;
  for (const w of [120, 400, 1337]) {
    for (const curve of [-100, -73, -40, -12, -1, 1, 12, 40, 73, 100]) {
      const p = curvedTextPath(w, 200, curve, 48);
      assert.ok(p, `curve ${curve} produces a path`);

      // length = r · θ, computed from the returned radius and sweep rather
      // than trusting the reported length field.
      const measured = p.radius * p.sweep;
      const err = Math.abs(measured - w);
      if (err > worst) worst = err;
      assert.ok(err < 0.001, `w=${w} curve=${curve}: arc length ${measured} should be ${w}`);
      assert.equal(p.length, w);
    }
  }
  console.log(`  arc length: worst error ${worst.toExponential(2)}px across 30 combinations`);
}

// ── the endpoints are level, and the chord fits the width ────
{
  for (const curve of [-100, -50, -5, 5, 50, 100]) {
    const p = curvedTextPath(500, 200, curve, 40);
    const g = parse(p.d);
    assert.ok(Math.abs(g.y0 - g.y1) < 0.01, `curve ${curve}: both ends of the baseline sit at the same height`);
    assert.ok(Math.abs((g.x0 + g.x1) / 2 - 250) < 0.01, `curve ${curve}: the arc is centred in the box`);

    // The straight-line distance between the ends can never exceed the arc
    // length that joins them.
    const chord = Math.abs(g.x1 - g.x0);
    assert.ok(chord <= 500 + 0.01, `curve ${curve}: chord ${chord} cannot exceed the arc length 500`);
    assert.ok(chord > 0, `curve ${curve}: the arc has two distinct ends`);
  }
}

// ── direction: positive bows up, negative bows down ──────────
{
  const up = curvedTextPath(400, 200, 60, 48);
  const down = curvedTextPath(400, 200, -60, 48);
  assert.equal(up.up, true);
  assert.equal(down.up, false);

  const u = parse(up.d), dn = parse(down.d);
  // SVG y grows downward: a rainbow sweeps 1 (clockwise), a valley sweeps 0.
  assert.equal(u.sweep, 1, "an upward bow is a clockwise sweep");
  assert.equal(dn.sweep, 0, "a downward bow is anticlockwise");

  // Mirror symmetry: ±curve produce arcs of the same radius and sagitta.
  assert.ok(Math.abs(up.radius - down.radius) < 1e-9, "the two directions share a radius");
  assert.ok(Math.abs(up.sagitta - down.sagitta) < 1e-9, "and a sagitta");
}

// ── the large-arc flag turns on past half a circle ───────────
{
  // θ = (|curve|/100) · MAX_CURVE_DEG, so the flag flips at the amount that
  // puts θ at 180°.
  const flip = (180 / MAX_CURVE_DEG) * 100;
  assert.ok(flip > 0 && flip < 100, `the flip point lies inside the slider range: ${flip.toFixed(1)}`);

  assert.equal(parse(curvedTextPath(400, 200, flip - 5, 48).d).large, 0, "below half a circle is a small arc");
  assert.equal(parse(curvedTextPath(400, 200, flip + 5, 48).d).large, 1, "above it is a large arc");

  // Past 180° the chord starts shrinking again even as the sweep grows: this
  // is what the large-arc flag exists to disambiguate.
  const under = curvedTextPath(400, 200, flip - 20, 48);
  const over = curvedTextPath(400, 200, flip + 20, 48);
  const cUnder = Math.abs(parse(under.d).x1 - parse(under.d).x0);
  const cOver = Math.abs(parse(over.d).x1 - parse(over.d).x0);
  assert.ok(cOver < cUnder, "the chord narrows past the half circle");
  assert.ok(over.sweep > under.sweep, "even though the sweep keeps growing");
}

// ── a bigger curve bends harder ──────────────────────────────
{
  const gentle = curvedTextPath(400, 200, 20, 48);
  const sharp = curvedTextPath(400, 200, 80, 48);
  assert.ok(sharp.radius < gentle.radius, "more curve means a tighter circle");
  assert.ok(sharp.sweep > gentle.sweep, "and a longer sweep");
  assert.ok(sharp.sagitta > gentle.sagitta, "and a deeper bow");
}

// ── curve is clamped, not extrapolated ───────────────────────
{
  const at100 = curvedTextPath(400, 200, 100, 48);
  const beyond = curvedTextPath(400, 200, 5000, 48);
  assert.ok(Math.abs(at100.radius - beyond.radius) < 1e-9, "a curve past 100 behaves as 100");
  const atMinus = curvedTextPath(400, 200, -100, 48);
  const farBelow = curvedTextPath(400, 200, -5000, 48);
  assert.ok(Math.abs(atMinus.radius - farBelow.radius) < 1e-9, "and the same below -100");
}

// ── every coordinate is finite ───────────────────────────────
{
  for (let c = -100; c <= 100; c += 1) {
    const p = curvedTextPath(400, 200, c, 48);
    if (!p) continue;
    for (const [k, v] of Object.entries(parse(p.d))) {
      assert.ok(Number.isFinite(v), `curve ${c}: ${k} is finite, got ${v}`);
    }
    assert.ok(!/NaN|Infinity/.test(p.d), `curve ${c}: the path string has no NaN or Infinity`);
  }
}

// ── lines stack without changing shape ───────────────────────
{
  const a = curvedTextPath(400, 200, 50, 48, 0);
  const b = curvedTextPath(400, 200, 50, 48, 60);
  assert.ok(Math.abs(a.radius - b.radius) < 1e-9, "an offset line keeps the same radius");
  const ga = parse(a.d), gb = parse(b.d);
  assert.ok(Math.abs((gb.y0 - ga.y0) - 60) < 0.01, "and is displaced by exactly the offset");
  assert.ok(Math.abs(gb.x0 - ga.x0) < 0.01, "without moving sideways");
}

// ── anchoring matches the alignment ──────────────────────────
{
  assert.deepEqual(curveAnchor("center"), { startOffset: "50%", anchor: "middle" });
  assert.deepEqual(curveAnchor("right"), { startOffset: "100%", anchor: "end" });
  assert.deepEqual(curveAnchor("left"), { startOffset: "0%", anchor: "start" });
}

console.log("curve: all assertions passed");
