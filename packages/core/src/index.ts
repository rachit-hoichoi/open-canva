/**
 * @open-canva/core — the parts of the editor that are not a user interface.
 *
 * Nothing here imports React or touches the DOM, so every rule in it is
 * testable headlessly and reusable by a server-side renderer or a CLI.
 */
export * from "./model/types.ts";
export * from "./model/factory.ts";
export * from "./lib/geometry.ts";
export * from "./lib/shapes.ts";
export * from "./lib/curve.ts";
export * from "./lib/templates.ts";

// `timeline` also exports a `uid`, which would collide with the factory's.
// They are the same kind of thing but keyed differently (clips are "c_", the
// factory prefixes by element kind), so the clip one is re-exported under an
// explicit name instead of being hidden by export order.
export {
  makeClip, makeTrack, projectDuration, splitClip, trimClip, moveClip,
  rippleDelete, compactTrack, clipAt, gradeToFilter, gradeToVignette,
  formatTime, rulerSteps,
  uid as clipUid,
} from "./lib/timeline.ts";

export * from "./lib/audio.ts";

export * from "./lib/color.ts";
export * from "./lib/gradient.ts";
export * from "./lib/path.ts";
export * from "./lib/richtext.ts";
export * from "./lib/bidi.ts";
export * from "./lib/layout.ts";
export * from "./lib/scene.ts";
export * from "./lib/table.ts";
export * from "./lib/chart.ts";
export * from "./lib/animate.ts";
export * from "./lib/ink.ts";
export * from "./lib/sanitize.ts";
