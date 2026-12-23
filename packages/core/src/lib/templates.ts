import type { AnyElement, ShapeElement, TextElement, LineElement } from "../model/types.ts";
import { makeLine, makeShape, makeText, uid } from "../model/factory.ts";
import { MORE_TEMPLATES } from "./templatesMore.ts";

/**
 * Templates are *generated* from primitives at the current page size, so they
 * adapt to any document. None of this is copied from Canva — the layouts are
 * ordinary editorial compositions written for this project.
 */
export interface Template {
  id: string;
  name: string;
  category: string;
  background: string;
  build: (w: number, h: number) => AnyElement[];
  /** the pages after the first, for a template that is a set */
  more?: { background: string; build: (w: number, h: number) => AnyElement[] }[];
}

/** How wide a letter is against its size, for the fonts used below. */
const LETTER: Record<string, number> = { "Archivo Black": .85, "Playfair Display": .62, "JetBrains Mono": .61 };

/** Text sized for the page height, or smaller where a line would not fit the width. */
const text = (
  t: string, x: number, y: number, w: number, h: number,
  opts: Partial<TextElement> = {},
): TextElement => {
  const letter = (LETTER[opts.fontFamily ?? "Inter"] ?? .6) + (opts.textCase === "upper" ? .12 : 0) + (opts.letterSpacing ?? 0);
  const longest = Math.max(...t.split("\n").map((line) => line.length));
  return {
    ...makeText("body", 0, 0),
    text: t,
    x, y, w, h,
    fontWeight: 400,
    fontFamily: "Inter",
    color: "#111319",
    align: "left",
    letterSpacing: 0,
    lineHeight: 1.2,
    textCase: "none",
    ...opts,
    fontSize: Math.max(6, Math.round(Math.min(opts.fontSize ?? 32, w / (longest * letter)))),
  };
};

const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0): ShapeElement => ({
  ...makeShape("rect", 0, 0),
  id: uid(),
  x, y, w, h,
  fill,
  cornerRadius: r,
  shape: r ? "rounded" : "rect",
});

const rule = (x: number, y: number, w: number, color: string, weight = 3): LineElement => ({
  ...makeLine(0, 0),
  id: uid(),
  x, y, w, h: weight,
  stroke: color,
  strokeWidth: weight,
});

export const TEMPLATES: Template[] = [
  {
    id: "t-bold-statement",
    name: "Bold statement",
    category: "Marketing",
    background: "#111319",
    build: (w, h) => [
      rect(0, h * 0.62, w, h * 0.012, "#6d4aff"),
      text("BUILD\nSOMETHING\nGOOD", w * 0.08, h * 0.16, w * 0.84, h * 0.42, {
        fontSize: Math.round(h * 0.13), fontWeight: 800, color: "#ffffff",
        fontFamily: "Archivo Black", lineHeight: 1.02,
      }),
      text("An open design editor", w * 0.08, h * 0.68, w * 0.84, h * 0.08, {
        fontSize: Math.round(h * 0.035), color: "#b9a4ff", letterSpacing: 0.12, textCase: "upper",
      }),
    ],
  },
  {
    id: "t-editorial",
    name: "Editorial split",
    category: "Editorial",
    background: "#f6f3ec",
    build: (w, h) => [
      rect(w * 0.54, 0, w * 0.46, h, "#2f3a2f"),
      text("Season\nof\nQuiet", w * 0.07, h * 0.2, w * 0.42, h * 0.45, {
        fontSize: Math.round(h * 0.12), fontFamily: "Playfair Display", fontWeight: 500, lineHeight: 1.05,
      }),
      rule(w * 0.07, h * 0.7, w * 0.16, "#2f3a2f", Math.max(2, h * 0.004)),
      text("A slow-living journal", w * 0.07, h * 0.75, w * 0.42, h * 0.08, {
        fontSize: Math.round(h * 0.03), color: "#5a5a52",
      }),
    ],
  },
  {
    id: "t-grid-poster",
    name: "Grid poster",
    category: "Poster",
    background: "#ffffff",
    build: (w, h) => [
      rect(w * 0.08, h * 0.08, w * 0.4, h * 0.38, "#6d4aff", 12),
      rect(w * 0.52, h * 0.08, w * 0.4, h * 0.18, "#19b5fe", 12),
      rect(w * 0.52, h * 0.3, w * 0.4, h * 0.16, "#f2c94c", 12),
      text("Design\nSystems", w * 0.08, h * 0.54, w * 0.84, h * 0.24, {
        fontSize: Math.round(h * 0.1), fontWeight: 700, lineHeight: 1.05,
      }),
      text("Open source · 2026", w * 0.08, h * 0.82, w * 0.84, h * 0.07, {
        fontSize: Math.round(h * 0.028), color: "#67676c",
      }),
    ],
  },
  {
    id: "t-card-minimal",
    name: "Minimal card",
    category: "Business",
    background: "#ffffff",
    build: (w, h) => [
      rect(0, 0, w * 0.02, h, "#6d4aff"),
      text("Your Name", w * 0.1, h * 0.26, w * 0.8, h * 0.18, {
        fontSize: Math.round(h * 0.14), fontWeight: 700, fontFamily: "Playfair Display",
      }),
      text("PRODUCT DESIGNER", w * 0.1, h * 0.48, w * 0.8, h * 0.1, {
        fontSize: Math.round(h * 0.055), color: "#6d4aff", letterSpacing: 0.18, textCase: "upper",
      }),
      rule(w * 0.1, h * 0.64, w * 0.2, "#d4d4d8", Math.max(1, h * 0.006)),
      text("hello@example.com", w * 0.1, h * 0.72, w * 0.8, h * 0.1, {
        fontSize: Math.round(h * 0.05), color: "#535358",
      }),
    ],
  },
  {
    id: "t-quote",
    name: "Quote card",
    category: "Social",
    background: "#6d4aff",
    build: (w, h) => [
      text("“", w * 0.08, h * 0.08, w * 0.3, h * 0.25, {
        fontSize: Math.round(h * 0.3), color: "#ffffff", fontFamily: "Playfair Display",
      }),
      text("Good design is\nas little design\nas possible.", w * 0.08, h * 0.3, w * 0.84, h * 0.36, {
        fontSize: Math.round(h * 0.085), color: "#ffffff", fontWeight: 600, lineHeight: 1.18,
      }),
      text("— Dieter Rams", w * 0.08, h * 0.74, w * 0.84, h * 0.08, {
        fontSize: Math.round(h * 0.035), color: "#e4dcff",
      }),
    ],
  },
  {
    id: "t-sale",
    name: "Sale burst",
    category: "Marketing",
    background: "#fff8e6",
    build: (w, h) => [
      { ...makeShape("star8", w * 0.5, h * 0.42, Math.min(w, h) * 0.62), fill: "#e5484d", id: uid() } as ShapeElement,
      text("50%\nOFF", w * 0.2, h * 0.26, w * 0.6, h * 0.32, {
        fontSize: Math.round(h * 0.14), color: "#ffffff", fontWeight: 800, align: "center",
        fontFamily: "Archivo Black", lineHeight: 1,
      }),
      text("Everything must go", w * 0.1, h * 0.8, w * 0.8, h * 0.08, {
        fontSize: Math.round(h * 0.042), align: "center", fontWeight: 600, color: "#111319",
      }),
    ],
  },
  {
    id: "t-title-slide",
    name: "Title slide",
    category: "Presentation",
    background: "#0f1221",
    build: (w, h) => [
      rect(w * 0.08, h * 0.44, w * 0.1, h * 0.008, "#19b5fe"),
      text("Quarterly\nReview", w * 0.08, h * 0.2, w * 0.7, h * 0.22, {
        fontSize: Math.round(h * 0.1), color: "#ffffff", fontWeight: 700, lineHeight: 1.08,
      }),
      text("Open Canva · December 2026", w * 0.08, h * 0.52, w * 0.7, h * 0.07, {
        fontSize: Math.round(h * 0.03), color: "#8f9bb3",
      }),
    ],
  },
  {
    id: "t-mono",
    name: "Monospace notice",
    category: "Editorial",
    background: "#0c0c0c",
    build: (w, h) => [
      text("// README", w * 0.08, h * 0.14, w * 0.84, h * 0.08, {
        fontSize: Math.round(h * 0.035), color: "#58d68d", fontFamily: "JetBrains Mono",
      }),
      text("ship\nsmall\noften", w * 0.08, h * 0.26, w * 0.84, h * 0.4, {
        fontSize: Math.round(h * 0.12), color: "#ffffff", fontFamily: "JetBrains Mono",
        fontWeight: 700, lineHeight: 1.1,
      }),
      rule(w * 0.08, h * 0.72, w * 0.84, "#2a2a2a", Math.max(1, h * 0.003)),
    ],
  },
  ...MORE_TEMPLATES,
];
