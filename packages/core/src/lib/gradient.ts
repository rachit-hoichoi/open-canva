/**
 * Gradients are stored as the CSS string itself, so a fill is always one string
 * whether it is flat or not, and the DOM can use it untouched. Everything that
 * is not the DOM (canvas, SVG, PDF, PowerPoint) goes through the parsed form.
 */
export interface GradientStop { color: string; at: number }
export interface Gradient { type: "linear" | "radial"; angle: number; stops: GradientStop[] }

export const isGradient = (fill: string | undefined): boolean =>
  !!fill && /^(linear|radial)-gradient\(/.test(fill.trim());

/** Split on commas that are not inside brackets: rgba(1,2,3) stays whole. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
    else if (s[i] === "," && depth === 0) { out.push(s.slice(from, i)); from = i + 1; }
  }
  out.push(s.slice(from));
  return out.map((p) => p.trim()).filter(Boolean);
}

export function parseGradient(fill: string): Gradient | null {
  const m = /^(linear|radial)-gradient\((.*)\)$/s.exec(fill.trim());
  if (!m) return null;
  const parts = splitTop(m[2]);
  let angle = 180;
  if (m[1] === "linear" && /^-?[\d.]+deg$/.test(parts[0] ?? "")) angle = parseFloat(parts.shift()!);
  else if (m[1] === "radial" && /^(circle|ellipse)/.test(parts[0] ?? "")) parts.shift();

  const stops = parts.map((p, i) => {
    const at = /\s(-?[\d.]+)%$/.exec(p);
    return {
      color: at ? p.slice(0, at.index).trim() : p,
      at: at ? parseFloat(at[1]) / 100 : i / Math.max(1, parts.length - 1),
    };
  });
  return stops.length >= 2 ? { type: m[1] as Gradient["type"], angle, stops } : null;
}

export function formatGradient(g: Gradient): string {
  const stops = g.stops.map((s) => `${s.color} ${+(s.at * 100).toFixed(1)}%`).join(", ");
  return g.type === "linear" ? `linear-gradient(${g.angle}deg, ${stops})` : `radial-gradient(circle, ${stops})`;
}

/** End points of a CSS linear gradient line across a w x h box. */
export function gradientLine(angle: number, w: number, h: number) {
  const a = (angle * Math.PI) / 180;
  const half = (Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))) / 2;
  const dx = Math.sin(a) * half, dy = -Math.cos(a) * half;
  return { x0: w / 2 - dx, y0: h / 2 - dy, x1: w / 2 + dx, y1: h / 2 + dy };
}

/** A flat stand-in, for places that can only take one colour. */
export function solidOf(fill: string): string {
  const g = isGradient(fill) ? parseGradient(fill) : null;
  return g ? g.stops[0].color : fill;
}

export const GRADIENT_PRESETS: string[] = [
  "linear-gradient(135deg, #8b3dff 0%, #00c4cc 100%)",
  "linear-gradient(135deg, #ff7a59 0%, #ff2d78 100%)",
  "linear-gradient(135deg, #ffd166 0%, #ef476f 100%)",
  "linear-gradient(135deg, #06d6a0 0%, #118ab2 100%)",
  "linear-gradient(180deg, #0f172a 0%, #3b0764 100%)",
  "linear-gradient(90deg, #f8fafc 0%, #cbd5e1 100%)",
  "linear-gradient(135deg, #fbc2eb 0%, #a6c1ee 100%)",
  "linear-gradient(135deg, #11998e 0%, #38ef7d 100%)",
  "radial-gradient(circle, #fff7ed 0%, #fb923c 100%)",
  "radial-gradient(circle, #e0f2fe 0%, #0369a1 100%)",
  "linear-gradient(90deg, #ff0080 0%, #ff8c00 50%, #40e0d0 100%)",
  "linear-gradient(180deg, #18181b 0%, #52525b 100%)",
];
