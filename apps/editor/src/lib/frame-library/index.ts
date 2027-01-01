/**
 * Composite decorative photo frames ported from OpenCanvas (Polaroid, matte,
 * film strip, taped photo…). Each preset is a set of decorative shapes/vectors
 * plus one or more image slots, placed as real elements wrapped in a group.
 * Gradients from the source are flattened to a solid; card drop-shadows are kept.
 */
import type { AnyElement, ShapeKind } from "@open-canva/core";
import { makeFrame, makeGroupOf, makeShape, makeVector } from "@open-canva/core";
import raw from "./frame-presets.json";

interface PresetChild {
  role: "shape" | "vector" | "slot";
  x: number; y: number; w: number; h: number;
  shape?: ShapeKind;
  fill?: string;
  r?: number;
  d?: string; vw?: number; vh?: number;
  shadow?: { dx: number; dy: number; blur: number; color: string };
}
export interface FramePreset {
  id: string;
  name: string;
  w: number;
  h: number;
  children: PresetChild[];
}

export const FRAME_PRESETS = raw as FramePreset[];

/** Build a composite frame centred on (cx, cy), scaled so its width is `size`. Returns children then the group. */
export function makeFramePreset(preset: FramePreset, cx: number, cy: number, size: number): AnyElement[] {
  const scale = size / preset.w;
  const ph = preset.h * scale;
  const ox = cx - size / 2;
  const oy = cy - ph / 2;

  const children: AnyElement[] = preset.children.map((c) => {
    const X = ox + c.x * scale, Y = oy + c.y * scale, W = c.w * scale, H = c.h * scale;
    if (c.role === "slot") {
      return { ...makeFrame("rect", X + W / 2, Y + H / 2, Math.max(W, H)), x: X, y: Y, w: W, h: H, fill: c.fill ?? "#e5e7eb" };
    }
    if (c.role === "vector") {
      return { ...makeVector([{ d: c.d!, fill: "currentColor" }], c.vw!, c.vh!, X + W / 2, Y + H / 2, W, H), color: c.fill ?? "#111319", strokeWidth: 0 };
    }
    const shadow = c.shadow ? { dx: c.shadow.dx * scale, dy: c.shadow.dy * scale, blur: c.shadow.blur * scale, color: c.shadow.color } : undefined;
    return { ...makeShape(c.shape ?? "rect", 0, 0, 1), x: X, y: Y, w: W, h: H, fill: c.fill ?? "transparent", stroke: "transparent", strokeWidth: 0, cornerRadius: (c.r ?? 0) * scale, shadow };
  });

  return [...children, makeGroupOf(children)];
}
