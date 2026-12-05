import type { ShapeKind } from "../model/types.ts";

/**
 * Each shape is expressed in a 0..100 viewBox so it scales to any box via
 * preserveAspectRatio="none". Keeps rendering and export identical.
 */
export function shapePath(kind: ShapeKind): string {
  const poly = (n: number, rot = -90, r = 50) =>
    Array.from({ length: n }, (_, i) => {
      const a = ((360 / n) * i + rot) * (Math.PI / 180);
      return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`;
    }).join(" ");

  const star = (points: number, inner = 0.42) =>
    Array.from({ length: points * 2 }, (_, i) => {
      const r = i % 2 === 0 ? 50 : 50 * inner;
      const a = ((180 / points) * i - 90) * (Math.PI / 180);
      return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`;
    }).join(" ");

  switch (kind) {
    case "rect":
    case "rounded":
      return "M0,0 H100 V100 H0 Z";
    case "circle":
      return "M50,0 A50,50 0 1,1 49.99,0 Z";
    case "triangle":
      return "M50,0 L100,100 L0,100 Z";
    case "triangle-down":
      return "M0,0 L100,0 L50,100 Z";
    case "diamond":
      return "M50,0 L100,50 L50,100 L0,50 Z";
    case "pentagon":
      return `M${poly(5)} Z`;
    case "hexagon":
      return `M${poly(6)} Z`;
    case "octagon":
      return `M${poly(8)} Z`;
    case "star5":
      return `M${star(5)} Z`;
    case "star6":
      return `M${star(6, 0.55)} Z`;
    case "star8":
      return `M${star(8, 0.6)} Z`;
    case "arrow-right":
      return "M0,32 H58 V8 L100,50 L58,92 V68 H0 Z";
    case "arrow-left":
      return "M100,32 H42 V8 L0,50 L42,92 V68 H100 Z";
    case "arrow-up":
      return "M32,100 V42 H8 L50,0 L92,42 H68 V100 Z";
    case "arrow-down":
      return "M32,0 V58 H8 L50,100 L92,58 H68 V0 Z";
    case "arrow-both":
      return "M0,50 L26,16 V36 H74 V16 L100,50 L74,84 V64 H26 V84 Z";
    case "speech":
      return "M6,6 H94 A6,6 0 0 1 100,12 V66 A6,6 0 0 1 94,72 H42 L22,96 V72 H6 A6,6 0 0 1 0,66 V12 A6,6 0 0 1 6,6 Z";
    case "heart":
      return "M50,96 C18,72 0,52 0,32 C0,14 14,2 28,2 C38,2 46,8 50,16 C54,8 62,2 72,2 C86,2 100,14 100,32 C100,52 82,72 50,96 Z";
    case "cross":
      return "M34,0 H66 V34 H100 V66 H66 V100 H34 V66 H0 V34 H34 Z";
    case "parallelogram":
      return "M22,0 H100 L78,100 H0 Z";
    case "trapezoid":
      return "M22,0 H78 L100,100 H0 Z";
    default:
      return "M0,0 H100 V100 H0 Z";
  }
}

/** Catalogue for the Elements → Shapes panel, grouped like the observed rows. */
export const SHAPE_GROUPS: { title: string; items: ShapeKind[] }[] = [
  { title: "Basic shapes", items: ["rect", "rounded", "circle", "triangle", "triangle-down", "diamond"] },
  { title: "Polygons", items: ["pentagon", "hexagon", "octagon", "parallelogram", "trapezoid"] },
  { title: "Stars", items: ["star5", "star6", "star8"] },
  { title: "Arrows", items: ["arrow-right", "arrow-left", "arrow-up", "arrow-down", "arrow-both"] },
  { title: "Speech bubbles", items: ["speech", "heart", "cross"] },
];

/** Frame shapes offered in Elements → Frames. */
export const FRAME_SHAPES: ShapeKind[] = ["rect", "rounded", "circle", "triangle", "diamond", "hexagon", "star5", "heart"];
