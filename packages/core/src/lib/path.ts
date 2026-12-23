/** SVG path data, just enough to scale it and to hand it to PDF/PowerPoint. */

export type Mat = [number, number, number, number, number, number];
export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

export const multiply = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

const NUM = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const ARITY: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

export interface Segment { c: string; n: number[] }

/** Commands with one argument set each. Arc flags may be packed ("0 01.5,2"). */
export function parsePath(d: string): Segment[] {
  const out: Segment[] = [];
  for (const m of d.matchAll(/([a-z])([^a-z]*(?:e[-+]?\d[^a-z]*)*)/gi)) {
    let c = m[1];
    const size = ARITY[c.toUpperCase()];
    if (size === undefined) continue;
    if (size === 0) { out.push({ c, n: [] }); continue; }
    let nums: number[];
    if (size === 7) {
      nums = [];
      let rest = m[2];
      while (true) {
        const flag = nums.length % 7 === 3 || nums.length % 7 === 4;
        const hit = (flag ? /[01]/ : new RegExp(NUM.source, "i")).exec(rest);
        if (!hit) break;
        nums.push(parseFloat(hit[0]));
        rest = rest.slice(hit.index + hit[0].length);
      }
    } else {
      nums = (m[2].match(NUM) ?? []).map(Number);
    }
    for (let i = 0; i + size <= nums.length; i += size) {
      out.push({ c, n: nums.slice(i, i + size) });
      // extra pairs after a move are lines
      if (c === "M") c = "L"; else if (c === "m") c = "l";
    }
  }
  return out;
}

const fmt = (n: number) => +n.toFixed(3);

/** Scale and shift path data. Arcs keep their flags; rx and ry scale apart. */
export function scalePath(d: string, sx: number, sy: number, tx = 0, ty = 0): string {
  return parsePath(d).map(({ c, n }) => {
    const abs = c === c.toUpperCase();
    const x = (v: number) => fmt(v * sx + (abs ? tx : 0));
    const y = (v: number) => fmt(v * sy + (abs ? ty : 0));
    const u = c.toUpperCase();
    if (u === "Z") return c;
    if (u === "H") return `${c}${x(n[0])}`;
    if (u === "V") return `${c}${y(n[0])}`;
    if (u === "A") return `${c}${fmt(n[0] * sx)} ${fmt(n[1] * sy)} ${n[2]} ${n[3]} ${n[4]} ${x(n[5])} ${y(n[6])}`;
    return c + n.map((v, i) => (i % 2 ? y(v) : x(v))).join(" ");
  }).join(" ");
}

type Pt2 = [number, number];
export type Cubic =
  | { c: "M"; p: [Pt2] } | { c: "L"; p: [Pt2] } | { c: "C"; p: [Pt2, Pt2, Pt2] } | { c: "Z"; p: [] };

/** Absolute moves, lines and cubics only: what PDF and PowerPoint understand. */
export function toCubics(d: string): Cubic[] {
  const out: Cubic[] = [];
  let x = 0, y = 0, sx = 0, sy = 0;
  let last: Pt2 | null = null, lastKind = "";
  for (const { c, n } of parsePath(d)) {
    const rel = c !== c.toUpperCase();
    const u = c.toUpperCase();
    const ax = (v: number) => (rel ? x + v : v), ay = (v: number) => (rel ? y + v : v);
    if (u === "Z") { out.push({ c: "Z", p: [] }); x = sx; y = sy; lastKind = u; continue; }
    if (u === "M") { x = ax(n[0]); y = ay(n[1]); sx = x; sy = y; out.push({ c: "M", p: [[x, y]] }); }
    else if (u === "L" || u === "H" || u === "V") {
      const nx = u === "V" ? x : ax(n[0]);
      const ny = u === "H" ? y : ay(u === "V" ? n[0] : n[1]);
      x = nx; y = ny;
      out.push({ c: "L", p: [[x, y]] });
    } else if (u === "C" || u === "S") {
      const c1: Pt2 = u === "C" ? [ax(n[0]), ay(n[1])]
        : last && (lastKind === "C" || lastKind === "S") ? [2 * x - last[0], 2 * y - last[1]] : [x, y];
      const o = u === "C" ? 2 : 0;
      const c2: Pt2 = [ax(n[o]), ay(n[o + 1])];
      const e: Pt2 = [ax(n[o + 2]), ay(n[o + 3])];
      out.push({ c: "C", p: [c1, c2, e] });
      last = c2; x = e[0]; y = e[1];
    } else if (u === "Q" || u === "T") {
      const q: Pt2 = u === "Q" ? [ax(n[0]), ay(n[1])]
        : last && (lastKind === "Q" || lastKind === "T") ? [2 * x - last[0], 2 * y - last[1]] : [x, y];
      const o = u === "Q" ? 2 : 0;
      const e: Pt2 = [ax(n[o]), ay(n[o + 1])];
      out.push({ c: "C", p: [
        [x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y)],
        [e[0] + (2 / 3) * (q[0] - e[0]), e[1] + (2 / 3) * (q[1] - e[1])], e] });
      last = q; x = e[0]; y = e[1];
    } else if (u === "A") {
      const e: Pt2 = [ax(n[5]), ay(n[6])];
      for (const seg of arcToCubics([x, y], n[0], n[1], n[2], n[3], n[4], e)) out.push({ c: "C", p: seg });
      x = e[0]; y = e[1];
    }
    lastKind = u;
  }
  return out;
}

/** SVG spec appendix B.2.4, then one cubic per quarter turn. */
function arcToCubics(from: Pt2, rx0: number, ry0: number, rot: number, large: number, sweep: number, to: Pt2) {
  let rx = Math.abs(rx0), ry = Math.abs(ry0);
  if (!rx || !ry) return [[from, to, to]] as [Pt2, Pt2, Pt2][];
  const phi = (rot * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (from[0] - to[0]) / 2, dy = (from[1] - to[1]) / 2;
  const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy;
  const over = (x1 / rx) ** 2 + (y1 / ry) ** 2;
  if (over > 1) { rx *= Math.sqrt(over); ry *= Math.sqrt(over); }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / (rx * rx * y1 * y1 + ry * ry * x1 * x1 || 1)));
  const cx1 = (k * rx * y1) / ry, cy1 = (-k * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (from[0] + to[0]) / 2;
  const cy = sin * cx1 + cos * cy1 + (from[1] + to[1]) / 2;
  const t0 = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx);
  let dt = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - t0;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  const steps = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-6));
  const step = dt / steps, h = (4 / 3) * Math.tan(step / 4);
  const at = (t: number, ex = 0, ey = 0): Pt2 => {
    const px = rx * (Math.cos(t) + ex), py = ry * (Math.sin(t) + ey);
    return [cos * px - sin * py + cx, sin * px + cos * py + cy];
  };
  const out: [Pt2, Pt2, Pt2][] = [];
  for (let i = 0; i < steps; i++) {
    const a = t0 + i * step, b = a + step;
    out.push([
      at(a, -Math.sin(a) * h, Math.cos(a) * h),
      at(b, Math.sin(b) * h, -Math.cos(b) * h),
      i === steps - 1 ? to : at(b),
    ]);
  }
  return out;
}
