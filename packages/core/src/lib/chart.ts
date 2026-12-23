import type { ChartElement } from "../model/types.ts";
import { luminance, mixColor, parseColor, withAlpha } from "./color.ts";
import type { FontSpec, Measure } from "./layout.ts";
import type { Op } from "./scene.ts";

/** Slots are taken in this order and never repeated; a ninth part becomes "Other". */
export const CHART_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];

/** Round axis steps from zero (or below) to just past the largest value. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const lo = Math.min(0, min), hi = Math.max(0, max);
  const span = hi - lo || 1;
  const raw = span / count, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * mag).find((n) => n >= raw - 1e-12) ?? 10 * mag;
  const out: number[] = [];
  for (let i = Math.floor(lo / step + 1e-9); i <= Math.ceil(hi / step - 1e-9); i++) out.push(+(i * step).toPrecision(12));
  return out.length > 1 ? out : [0, step];
}

/** Plain under 10,000, then 12K, 3.4M, 1.2B. */
export function formatValue(v: number, compact = Math.abs(v) >= 10_000): string {
  if (!compact) return (Math.abs(v) < 100 ? +v.toFixed(2) : Math.round(v)).toLocaleString("en-US");
  const a = Math.abs(v);
  const [n, s] = a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : a >= 1e3 ? [1e3, "K"] : [1, ""];
  return `${+(v / (n as number)).toFixed(a / (n as number) < 10 ? 1 : 0)}${s}`;
}

const num = (v: number | undefined) => (Number.isFinite(v) ? (v as number) : 0);
const f1 = (n: number) => +n.toFixed(2);

/** A bar with its data end rounded and its baseline square. */
function barPath(x: number, y: number, w: number, h: number, r: number, end: "top" | "bottom" | "right" | "left"): string {
  const k = Math.max(0, Math.min(r, end === "top" || end === "bottom" ? Math.min(w / 2, h) : Math.min(h / 2, w)));
  const [x1, y1] = [x + w, y + h];
  const c = { tl: end === "top" || end === "left" ? k : 0, tr: end === "top" || end === "right" ? k : 0, br: end === "bottom" || end === "right" ? k : 0, bl: end === "bottom" || end === "left" ? k : 0 };
  const q = (rr: number, cx: number, cy: number, ex: number, ey: number) => (rr ? ` Q${f1(cx)} ${f1(cy)} ${f1(ex)} ${f1(ey)}` : "");
  return `M${f1(x + c.tl)} ${f1(y)} H${f1(x1 - c.tr)}${q(c.tr, x1, y, x1, y + c.tr)} V${f1(y1 - c.br)}${q(c.br, x1, y1, x1 - c.br, y1)} H${f1(x + c.bl)}${q(c.bl, x, y1, x, y1 - c.bl)} V${f1(y + c.tl)}${q(c.tl, x, y, x + c.tl, y)} Z`;
}

/** A pie slice or ring segment, as cubics-free arcs. */
function slicePath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const p = (r: number, a: number) => `${f1(cx + r * Math.sin(a))} ${f1(cy - r * Math.cos(a))}`;
  const big = a1 - a0 > Math.PI ? 1 : 0;
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    const ring = (r: number, dir: 0 | 1) => `M${p(r, 0)} A${f1(r)} ${f1(r)} 0 1 ${dir} ${p(r, Math.PI)} A${f1(r)} ${f1(r)} 0 1 ${dir} ${p(r, 0)} Z`;
    return r0 > 0 ? `${ring(r1, 1)} ${ring(r0, 0)}` : ring(r1, 1);
  }
  const outer = `M${p(r1, a0)} A${f1(r1)} ${f1(r1)} 0 ${big} 1 ${p(r1, a1)}`;
  return r0 > 0 ? `${outer} L${p(r0, a1)} A${f1(r0)} ${f1(r0)} 0 ${big} 0 ${p(r0, a0)} Z` : `${outer} L${f1(cx)} ${f1(cy)} Z`;
}

/** Parts of a whole, with anything past the eighth folded into "Other". */
export function chartParts(el: ChartElement): { label: string; value: number; color: string }[] {
  const s = el.series[0];
  const all = el.labels.map((label, i) => ({ label, value: Math.max(0, num(s?.values[i])) }));
  const colors = el.palette.length ? el.palette : CHART_COLORS;
  const room = Math.max(colors.length, 2);
  const kept = all.length > room ? [...all.slice(0, room - 1), { label: "Other", value: all.slice(room - 1).reduce((n, p) => n + p.value, 0) }] : all;
  return kept.map((p, i) => ({ ...p, color: colors[i % colors.length] }));
}

export function chartOps(el: ChartElement, measure: Measure): Op[] {
  const ops: Op[] = [];
  const fs = el.fontSize, u = fs / 12;
  const font = (size: number, weight = 400): FontSpec => ({ family: el.fontFamily, size, weight, italic: false });
  const body = font(fs);
  const quiet = withAlpha(el.color, 0.68), rule = withAlpha(el.color, 0.14), axis = withAlpha(el.color, 0.34);
  const wide = (t: string, f = body) => measure(t, f, 0).width;
  const say = (text: string, x: number, y: number, align: "start" | "middle" | "end", fill: string, f = body) => {
    const width = wide(text, f);
    ops.push({ t: "text", text, x: align === "start" ? x : align === "end" ? x - width : x - width / 2, y, width, font: f, spacing: 0, fill });
  };
  const fitTo = (text: string, max: number, f = body): string => {
    if (wide(text, f) <= max) return text;
    let t = text;
    while (t.length > 1 && wide(`${t}…`, f) > max) t = t.slice(0, -1);
    return t.length > 1 ? `${t.trimEnd()}…` : "";
  };
  const block = (d: string, fill: string) => ops.push({ t: "path", d, box: [0, 0, el.w, el.h], fill });
  const seg = (x0: number, y0: number, x1: number, y1: number, color: string, width: number) =>
    ops.push({ t: "path", d: `M${f1(x0)} ${f1(y0)} L${f1(x1)} ${f1(y1)}`, box: [0, 0, el.w, el.h], stroke: { color, width } });

  let top = 0, bottom = el.h;
  if (el.title) {
    const f = font(fs * 1.35, 600);
    say(fitTo(el.title, el.w, f), 0, f.size, "start", el.color, f);
    top = f.size * 1.75;
  }
  const round = el.chart === "pie" || el.chart === "donut";
  const parts = round || el.chart === "progress" ? chartParts(el) : [];

  /** Swatch and name, wrapped onto as many rows as they need. */
  const legend = (items: { label: string; color: string }[]) => {
    const sw = fs * 0.75, gap = fs * 0.45, between = fs * 1.4, rowH = fs * 1.6;
    let x = 0, y = top;
    for (const it of items) {
      const label = fitTo(it.label, el.w - sw - gap);
      const w = sw + gap + wide(label);
      if (x > 0 && x + w > el.w) { x = 0; y += rowH; }
      ops.push({ t: "rect", x, y: y + fs * 0.2, w: sw, h: sw, r: sw * 0.28, fill: it.color });
      say(label, x + sw + gap, y + fs * 0.88, "start", quiet);
      x += w + between;
    }
    top = y + rowH + fs * 0.35;
  };

  if (el.chart === "progress") {
    // Each label against its own track, 0 to 100.
    const labelW = Math.min(el.w * 0.34, Math.max(0, ...parts.map((p) => wide(p.label))) + fs);
    const valueW = el.showValues ? wide("100%") + fs * 0.7 : 0;
    const band = (bottom - top) / Math.max(1, parts.length), th = Math.min(band * 0.5, fs * 0.9);
    parts.forEach((p, i) => {
      const cy = top + band * (i + 0.5), w = Math.max(1, el.w - labelW - valueW), v = Math.min(100, p.value);
      const color = el.series[0]?.color ?? p.color;
      say(fitTo(p.label, labelW - fs * 0.6), 0, cy + fs * 0.35, "start", el.color);
      ops.push({ t: "rect", x: labelW, y: cy - th / 2, w, h: th, r: th / 2, fill: withAlpha(color, 0.16) });
      if (v > 0) ops.push({ t: "rect", x: labelW, y: cy - th / 2, w: Math.max(th, (w * v) / 100), h: th, r: th / 2, fill: color });
      if (el.showValues) say(`${formatValue(p.value)}%`, el.w, cy + fs * 0.35, "end", el.color);
    });
    return ops;
  }

  if (round) {
    if (el.showLegend) legend(parts);
    const total = parts.reduce((n, p) => n + p.value, 0);
    const cy = (top + bottom) / 2, cx = el.w / 2;
    const r1 = Math.max(1, Math.min(el.w, bottom - top) / 2), r0 = el.chart === "donut" ? r1 * 0.62 : 0;
    if (!total) { block(slicePath(cx, cy, r0, r1, 0, Math.PI * 2), rule); return ops; }
    const gap = parts.filter((p) => p.value > 0).length > 1 ? (2 * u) / r1 : 0;
    let a = 0;
    for (const p of parts) {
      const sweep = (p.value / total) * Math.PI * 2;
      if (sweep > gap) block(slicePath(cx, cy, r0, r1, a + gap / 2, a + sweep - gap / 2), p.color);
      if (el.showValues && sweep > 0) {
        const label = `${Math.round((p.value / total) * 100)}%`;
        const at = r0 ? (r0 + r1) / 2 : r1 * 0.66, mid = a + sweep / 2;
        // Only where it fits: across the ring, and along the arc.
        if (wide(label) + fs * 0.4 < Math.min(r0 ? r1 - r0 : r1 * 0.6, at * sweep)) {
          say(label, cx + at * Math.sin(mid), cy - at * Math.cos(mid) + fs * 0.35, "middle", inkOn(p.color));
        }
      }
      a += sweep;
    }
    if (r0) {
      const f = font(Math.min(fs * 2.2, r0 * 0.6), 700);
      say(formatValue(total), cx, cy + f.size * 0.35, "middle", el.color, f);
    }
    return ops;
  }

  const series = el.series.slice(0, CHART_COLORS.length);
  if (el.showLegend && series.length > 1) legend(series.map((s) => ({ label: s.name, color: s.color })));
  const n = Math.max(1, el.labels.length);
  const stacked = el.chart === "stacked", flat = el.chart === "bar";
  const sums = (sign: 1 | -1) => el.labels.map((_, i) => series.reduce((t, s) => t + Math.max(0, sign * num(s.values[i])), 0));
  const values = series.flatMap((s) => el.labels.map((_, i) => num(s.values[i])));
  const max = Math.max(0, ...(stacked ? sums(1) : values)), min = Math.min(0, ...(stacked ? sums(-1).map((v) => -v) : values));
  const ticks = niceTicks(min, max || (min ? 0 : 1));
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const compact = Math.max(Math.abs(lo), Math.abs(hi)) >= 10_000;
  const tickText = ticks.map((t) => formatValue(t, compact));
  const thick = 2.5 * fs, spacer = 2 * u, corner = 4 * u;

  if (flat) {
    const labelW = Math.min(el.w * 0.34, Math.max(0, ...el.labels.map((l) => wide(l))) + fs * 0.7);
    const spare = el.showValues ? Math.max(0, ...values.map((v) => wide(formatValue(v)))) + fs * 0.6 : fs * 0.5;
    const x0 = labelW, x1 = Math.max(x0 + 1, el.w - spare), y1 = bottom - (el.showGrid ? fs * 1.7 : 0);
    const X = (v: number) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
    if (el.showGrid) ticks.forEach((t, i) => { if (t !== 0) seg(X(t), top, X(t), y1, rule, u); say(tickText[i], X(t), bottom - fs * 0.25, "middle", quiet); });
    const band = (y1 - top) / n, per = Math.min(thick, (band * 0.72 - spacer * (series.length - 1)) / Math.max(1, series.length));
    el.labels.forEach((label, i) => {
      const cy = top + band * (i + 0.5);
      say(fitTo(label, labelW - fs * 0.7), labelW - fs * 0.6, cy + fs * 0.35, "end", quiet);
      let y = cy - (per * series.length + spacer * (series.length - 1)) / 2;
      for (const s of series) {
        const v = num(s.values[i]), a = X(Math.min(0, v)), b = X(Math.max(0, v));
        if (v) block(barPath(a, y, b - a, Math.max(0.5, per), corner, v > 0 ? "right" : "left"), s.color);
        if (el.showValues && per >= fs * 0.8) say(formatValue(v), v < 0 ? a - fs * 0.4 : b + fs * 0.4, y + per / 2 + fs * 0.35, v < 0 ? "end" : "start", el.color);
        y += per + spacer;
      }
    });
    seg(X(0), top, X(0), y1, axis, u);
    return ops;
  }

  // Columns, stacks, lines and areas share an upright plot.
  const cap = el.showValues ? fs * 1.35 : fs * 0.4;
  const x0 = el.showGrid ? Math.max(...tickText.map((t) => wide(t))) + fs * 0.7 : 0;
  const y0 = top + cap, y1 = bottom - fs * 1.7;
  const line = el.chart === "line" || el.chart === "area";
  const x1 = el.w;
  const Y = (v: number) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
  if (el.showGrid) ticks.forEach((t, i) => { if (t !== 0) seg(x0, Y(t), x1, Y(t), rule, u); say(tickText[i], x0 - fs * 0.6, Y(t) + fs * 0.35, "end", quiet); });

  const band = (x1 - x0) / n;
  // Points sit at band centres so a line, its labels and a column all line up.
  const Xc = (i: number) => x0 + band * (i + 0.5);
  const step = Math.max(1, Math.ceil((Math.max(0, ...el.labels.map((l) => Math.min(wide(l), band * 2))) + fs * 0.5) / band));
  el.labels.forEach((l, i) => { if (i % step === 0) say(fitTo(l, band * step - fs * 0.3), Xc(i), bottom - fs * 0.25, "middle", quiet); });

  if (!line) {
    const cols = stacked ? 1 : Math.max(1, series.length);
    const per = Math.max(0.5, Math.min(thick * (stacked || cols === 1 ? 1.2 : 1), (band * 0.76 - spacer * (cols - 1)) / cols));
    el.labels.forEach((_, i) => {
      let x = Xc(i) - (per * cols + spacer * (cols - 1)) / 2;
      let up = 0, down = 0;
      const lastUp = series.reduce((k, s, j) => (num(s.values[i]) > 0 ? j : k), -1);
      const lastDown = series.reduce((k, s, j) => (num(s.values[i]) < 0 ? j : k), -1);
      series.forEach((s, j) => {
        const v = num(s.values[i]);
        const from = stacked ? (v >= 0 ? up : down) : 0;
        const a = Y(from), b = Y(from + v);
        const end = !stacked || j === (v >= 0 ? lastUp : lastDown);
        // Keep a sliver of the page between touching pieces of a stack.
        const trim = stacked && from !== 0 ? spacer : 0;
        const h = Math.abs(a - b) - trim;
        if (v && h > 0) block(barPath(x, v > 0 ? b : a + trim, per, h, end ? corner : 0, v > 0 ? "top" : "bottom"), s.color);
        if (el.showValues && !stacked && wide(formatValue(v)) <= per + spacer + (cols === 1 ? band - per : 0)) {
          say(formatValue(v), x + per / 2, v < 0 ? b + fs * 1.1 : b - fs * 0.4, "middle", el.color);
        }
        if (stacked) { if (v >= 0) up += v; else down += v; } else x += per + spacer;
      });
      if (stacked && el.showValues && up) say(formatValue(up), Xc(i), Y(up) - fs * 0.4, "middle", el.color);
    });
    seg(x0, Y(0), x1, Y(0), axis, u);
    return ops;
  }

  seg(x0, Y(0), x1, Y(0), axis, u);
  const taken: number[] = [];
  for (const s of series) {
    const pts = el.labels.map((_, i) => [Xc(i), Y(num(s.values[i]))] as const);
    const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${f1(x)} ${f1(y)}`).join(" ");
    if (el.chart === "area" && pts.length > 1) block(`${d} L${f1(pts[pts.length - 1][0])} ${f1(Y(0))} L${f1(pts[0][0])} ${f1(Y(0))} Z`, withAlpha(s.color, series.length > 1 ? 0.14 : 0.18));
    if (pts.length > 1) ops.push({ t: "path", d, box: [0, 0, el.w, el.h], stroke: { color: s.color, width: 2.4 * u, cap: "round", join: "round" } });
    const dot = ([x, y]: readonly [number, number]) => ops.push({ t: "rect", x: x - 4 * u, y: y - 4 * u, w: 8 * u, h: 8 * u, r: 4 * u, fill: s.color });
    if (n <= 12) pts.forEach(dot); else if (pts.length) dot(pts[pts.length - 1]);
    if (el.showValues && pts.length) {
      // One series gets a label on every point; several get their last value only.
      const which = series.length === 1 && n <= 12 ? pts.map((_, i) => i) : [pts.length - 1];
      for (const i of which) {
        const y = pts[i][1] - fs * 0.75;
        if (series.length > 1) { if (taken.some((t) => Math.abs(t - y) < fs * 1.05)) continue; taken.push(y); }
        const text = formatValue(num(s.values[i]));
        if (series.length === 1 && wide(text) > band * 0.98) continue;
        say(text, pts[i][0], y, "middle", el.color);
      }
    }
  }
  return ops;
}

/** White inside a fill unless it is too pale to carry it. */
function inkOn(fill: string): string {
  const c = parseColor(fill);
  return c && luminance(fill) > 0.42 ? "#0b0b0b" : "#ffffff";
}

/** Colours for `n` series, starting from a brand's own when there are some. */
export function seriesColors(n: number, brand: string[] = []): string[] {
  const usable = brand.filter((c) => { const p = parseColor(c); return p && luminance(c) > 0.03 && luminance(c) < 0.75; });
  const base = usable.length >= n ? usable : CHART_COLORS;
  return Array.from({ length: n }, (_, i) => base[i] ?? mixColor(CHART_COLORS[i % 8], "#ffffff", 0.35));
}
