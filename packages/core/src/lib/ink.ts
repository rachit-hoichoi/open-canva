type P = readonly [number, number];

/** Ramer-Douglas-Peucker: keep the points that change the shape of the mark. */
export function simplify(points: readonly P[], tolerance: number): P[] {
  if (points.length < 3) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = points[a], [bx, by] = points[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = points[i];
      const d = len ? Math.abs(dx * (ay - y) - (ax - x) * dy) / len : Math.hypot(x - ax, y - ay);
      if (d > far) { far = d; at = i; }
    }
    if (at > 0 && far > tolerance) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

/** A smooth stroke through hand-drawn points, with the box that holds it. */
export function inkPath(raw: readonly P[], width: number): { d: string; x: number; y: number; w: number; h: number } | null {
  if (!raw.length) return null;
  const pts = simplify(raw, Math.max(0.4, width * 0.12));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const pad = width / 2 + 1;
  const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
  const w = Math.max(...xs) + pad - x, h = Math.max(...ys) + pad - y;
  const q = pts.map(([a, b]) => [a - x, b - y] as P);
  const n = (v: number) => +v.toFixed(2);
  // A single tap is a dot: a zero-length line with round caps.
  if (q.length === 1) return { d: `M${n(q[0][0])} ${n(q[0][1])} l0.01 0`, x, y, w, h };
  let d = `M${n(q[0][0])} ${n(q[0][1])}`;
  for (let i = 0; i < q.length - 1; i++) {
    const p0 = q[i - 1] ?? q[i], p1 = q[i], p2 = q[i + 1], p3 = q[i + 2] ?? p2;
    d += ` C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`;
  }
  return { d, x, y, w, h };
}
