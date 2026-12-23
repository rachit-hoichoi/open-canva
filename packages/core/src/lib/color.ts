/** Colour parsing and conversion, shared by the painter, PDF and PowerPoint. */

export interface Rgba { r: number; g: number; b: number; a: number }

const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000",
  blue: "#0000ff", yellow: "#ffff00", gray: "#808080", grey: "#808080",
};

/** Hex (3, 4, 6 or 8 digits), rgb()/rgba() and a few names. null if unknown. */
export function parseColor(input: string): Rgba | null {
  const s = input.trim().toLowerCase();
  if (s === "transparent" || s === "none") return { r: 0, g: 0, b: 0, a: 0 };
  const hex = (NAMED[s] ?? s).replace(/^#/, "");
  if (/^[\da-f]+$/.test(hex)) {
    const full = hex.length === 3 || hex.length === 4 ? [...hex].map((c) => c + c).join("") : hex;
    if (full.length === 6 || full.length === 8) {
      const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
      return { r: n(0), g: n(2), b: n(4), a: full.length === 8 ? n(6) / 255 : 1 };
    }
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (!m) return null;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const v = parts.map((p, i) =>
    p.endsWith("%") ? (parseFloat(p) / 100) * (i < 3 ? 255 : 1) : parseFloat(p));
  if (v.some((n) => !Number.isFinite(n))) return null;
  return { r: v[0], g: v[1], b: v[2], a: v[3] ?? 1 };
}

const two = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");

export const toHex = (c: Rgba) => `#${two(c.r)}${two(c.g)}${two(c.b)}`;

export function withAlpha(color: string, a: number): string {
  const c = parseColor(color);
  if (!c) return color;
  return `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${+(c.a * a).toFixed(4)})`;
}

export function mixColor(a: string, b: string, t: number): string {
  const x = parseColor(a), y = parseColor(b);
  if (!x || !y) return a;
  const m = (p: number, q: number) => p + (q - p) * t;
  return toHex({ r: m(x.r, y.r), g: m(x.g, y.g), b: m(x.b, y.b), a: 1 });
}

/** Perceived lightness, 0 (black) .. 1 (white). */
export function luminance(color: string): number {
  const c = parseColor(color);
  return c ? (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255 : 1;
}

/** Black or white, whichever reads better on the given colour. */
export const readableOn = (bg: string) => (luminance(bg) > 0.6 ? "#18181b" : "#ffffff");

/**
 * Plain RGB to CMYK, each 0..1. There is no press profile involved, so a
 * printer's own conversion can differ slightly in the saturated colours.
 */
export function toCmyk(r: number, g: number, b: number): [number, number, number, number] {
  const k = 1 - Math.max(r, g, b) / 255;
  if (k >= 1) return [0, 0, 0, 1];
  const f = (v: number) => (1 - v / 255 - k) / (1 - k);
  return [f(r), f(g), f(b), k];
}
