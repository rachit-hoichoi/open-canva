/**
 * Headless property tests for the timeline operations.
 *
 *   node --experimental-strip-types src/lib/timeline.test.mjs
 *
 * Silence means every assertion held; a failure throws with the offending
 * case. These run without a DOM so they can go straight into CI.
 */
import assert from "node:assert/strict";
import {
  splitClip, trimClip, moveClip, rippleDelete, compactTrack, clipAt,
  gradeToFilter, formatTime, rulerSteps, projectDuration, makeClip,
} from "./timeline.ts";
import { NEUTRAL_GRADE, clipDuration, clipEnd } from "../model/types.ts";

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

const clip = (over = {}) =>
  makeClip({ kind: "video", name: "c", sourceDuration: 60, outPoint: 60, ...over });

// ── split ────────────────────────────────────────────────────
{
  for (const speed of [0.5, 1, 2, 3.7]) {
    const c = clip({ start: 10, inPoint: 5, outPoint: 45, speed });
    const total = clipDuration(c);
    const at = c.start + total * 0.37;
    const [l, r] = splitClip(c, at);

    // the halves tile the original exactly
    assert.ok(near(clipDuration(l) + clipDuration(r), total, 1e-9),
      `split halves must sum to the original at speed ${speed}`);
    assert.ok(near(clipEnd(l), r.start), "no gap or overlap at the cut");
    assert.ok(near(l.outPoint, r.inPoint), "source time is continuous across the cut");
    // nothing is lost: the pair still covers the original source span
    assert.ok(near(l.inPoint, c.inPoint) && near(r.outPoint, c.outPoint),
      "split must not discard source");
    assert.notEqual(l.id, r.id, "halves need distinct ids");
    assert.notEqual(l.grade, r.grade, "halves must not share a grade object");
  }
  // refuses slivers at either end
  const c = clip({ start: 0, outPoint: 10 });
  assert.equal(splitClip(c, 0.01), null);
  assert.equal(splitClip(c, 9.99), null);
  assert.equal(splitClip(c, -5), null);
}

// ── trim ─────────────────────────────────────────────────────
{
  // out-edge: start and inPoint stay put
  const c = clip({ start: 20, inPoint: 10, outPoint: 50 });
  const t = trimClip(c, "out", -8);
  assert.equal(t.start, c.start);
  assert.equal(t.inPoint, c.inPoint);
  assert.ok(near(clipDuration(t), clipDuration(c) - 8));

  // in-edge: the clip's END stays put, which is the point of the gesture
  const t2 = trimClip(c, "in", 6);
  assert.ok(near(clipEnd(t2), clipEnd(c)), "trimming the in-edge must not move the end");
  assert.ok(near(t2.start - c.start, 6));
  assert.equal(t2.outPoint, c.outPoint);

  // clamps: never past the source bounds, never below the minimum length
  const atStart = clip({ start: 0, inPoint: 0, outPoint: 30 });
  assert.equal(trimClip(atStart, "in", -100).inPoint, 0, "cannot trim before the source start");
  assert.equal(trimClip(atStart, "out", 1000).outPoint, atStart.sourceDuration,
    "cannot trim past the source end");
  assert.ok(clipDuration(trimClip(atStart, "in", 1000)) >= 0.09, "respects the minimum length");
  assert.ok(clipDuration(trimClip(atStart, "out", -1000)) >= 0.09, "respects the minimum length");

  // trimming is reversible — the source bounds are never destroyed
  const back = trimClip(trimClip(c, "out", -8), "out", 8);
  assert.ok(near(back.outPoint, c.outPoint), "a trim must be undoable by its inverse");

  // speed scales the gesture into source time
  const fast = clip({ start: 0, inPoint: 0, outPoint: 40, speed: 2 });
  assert.ok(near(clipDuration(trimClip(fast, "out", -5)), clipDuration(fast) - 5),
    "a 5s drag shortens the clip by 5s on the timeline whatever the speed");
}

// ── move + snap ──────────────────────────────────────────────
{
  const a = clip({ id: "a", start: 0, outPoint: 10 });   // 0..10
  const b = clip({ id: "b", start: 30, outPoint: 10 });  // 30..40
  const moving = clip({ id: "m", start: 100, outPoint: 5 });

  // start edge snaps to a neighbour's end
  const r1 = moveClip(moving, 10.3, [a, b], 999, 0.5);
  assert.ok(near(r1.clip.start, 10), "start snaps to the previous clip's end");
  assert.equal(r1.snappedTo, 10);

  // end edge snaps to a neighbour's start
  const r2 = moveClip(moving, 24.8, [a, b], 999, 0.5);
  assert.ok(near(r2.clip.start, 25), "end snaps to the next clip's start");

  // the playhead is a snap target too
  const r3 = moveClip(moving, 50.2, [a, b], 50, 0.5);
  assert.ok(near(r3.clip.start, 50), "snaps to the playhead");

  // outside the threshold nothing moves
  const r4 = moveClip(moving, 12, [a, b], 999, 0.5);
  assert.ok(near(r4.clip.start, 12));
  assert.equal(r4.snappedTo, null);

  // never negative
  assert.ok(moveClip(moving, -40, [a, b], 999, 0.5).clip.start >= 0);

  // the clip's own edges are not snap targets for itself
  const alone = moveClip(moving, 100.1, [moving], 999, 0.5);
  assert.equal(alone.snappedTo, null, "a clip must not snap to itself");
}

// ── ripple delete + compact ──────────────────────────────────
{
  const list = [
    clip({ id: "a", start: 0, outPoint: 10, track: 0 }),
    clip({ id: "b", start: 10, outPoint: 5, track: 0 }),
    clip({ id: "c", start: 15, outPoint: 8, track: 0 }),
    clip({ id: "d", start: 12, outPoint: 4, track: 1 }),
  ];
  const after = rippleDelete(list, "b");
  assert.equal(after.length, 3);
  assert.ok(near(after.find((c) => c.id === "c").start, 10), "later clips close the gap");
  assert.ok(near(after.find((c) => c.id === "d").start, 12), "other tracks are untouched");
  assert.deepEqual(rippleDelete(list, "nope").length, 4, "unknown id is a no-op");

  const gappy = [
    clip({ id: "x", start: 5, outPoint: 3, track: 0 }),
    clip({ id: "y", start: 20, outPoint: 4, track: 0 }),
  ];
  const packed = compactTrack(gappy, 0).sort((a, b) => a.start - b.start);
  assert.ok(near(packed[0].start, 0) && near(packed[1].start, 3), "compact removes all gaps");
}

// ── lookup + duration ────────────────────────────────────────
{
  const list = [clip({ id: "a", start: 0, outPoint: 10, track: 0 })];
  assert.equal(clipAt(list, 0, 5)?.id, "a");
  assert.equal(clipAt(list, 0, 10), null, "the end is exclusive");
  assert.equal(clipAt(list, 1, 5), null, "wrong track");
  assert.equal(projectDuration([]), 10, "an empty project still has a ruler");
  assert.equal(projectDuration(list), 10);
}

// ── grade → CSS ──────────────────────────────────────────────
{
  assert.equal(gradeToFilter(NEUTRAL_GRADE), "none", "a neutral grade emits no filter");
  const f = gradeToFilter({ ...NEUTRAL_GRADE, saturate: 150, brightness: 90 });
  assert.ok(f.includes("saturate(150%)") && f.includes("brightness(90%)"));
  // vibrance folds into saturation rather than emitting a second saturate()
  const v = gradeToFilter({ ...NEUTRAL_GRADE, vibrance: 40 });
  assert.equal((v.match(/saturate/g) ?? []).length, 1);
  assert.ok(v.includes("saturate(120%)"));
  // never emits a negative saturation
  assert.ok(!gradeToFilter({ ...NEUTRAL_GRADE, saturate: 0, vibrance: -100 }).includes("-"));
}

// ── time formatting + ruler ──────────────────────────────────
{
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(65), "1:05");
  assert.equal(formatTime(3661), "1:01:01");
  assert.equal(formatTime(-5), "0:00", "clamps negatives");
  assert.equal(formatTime(2.5, 30), "0:02.15");

  // the ruler keeps labels roughly 90px apart at any zoom
  for (const pxPerSecond of [0.5, 2, 8, 24, 120, 240]) {
    const { major, minor } = rulerSteps(600, pxPerSecond);
    assert.ok(major > 0 && minor > 0);
    assert.ok(major * pxPerSecond >= 45, `ticks too dense at ${pxPerSecond}px/s`);
    assert.ok(minor < major, "minor ticks must subdivide major ones");
  }
}

console.log("timeline: all assertions passed");
