/**
 * Curved text.
 *
 * The Effects panel's Curve slider runs -100 … 100. Positive bows the baseline
 * upward into a rainbow, negative dips it into a valley, and 0 is a straight
 * line (no path at all — the caller falls back to ordinary layout).
 *
 * The baseline is a circular arc whose ARC LENGTH equals the element's width.
 * Keeping the length fixed is what stops the glyphs from changing size as the
 * slider moves: the text has exactly as much run to lay itself out in as it
 * had when it was flat. The box is what changes shape, not the type.
 *
 * Both the on-canvas renderer and the SVG exporter read this, so a curve
 * cannot look like one thing on screen and another in the downloaded file.
 */

/** Sweep angle at |curve| = 100. Beyond about this, glyphs start to collide. */
export const MAX_CURVE_DEG = 270;

export interface CurvedTextPath {
  /** Baseline path, in the element's own 0,0 → w,h coordinate space. */
  d: string;
  /** Radius of the baseline circle. */
  radius: number;
  /** Sweep angle, radians. */
  sweep: number;
  /** Arc length. Equal to the element width, by construction. */
  length: number;
  /** Vertical distance from the ends of the arc to its apex. */
  sagitta: number;
  /** true when the arc bows upward (curve > 0). */
  up: boolean;
}

/**
 * Baseline arc for one line of curved text.
 *
 * `lineOffset` shifts the whole arc down the box, so a multi-line block can
 * stack identical curves one under the other.
 *
 * Returns null when the curve is zero (or rounds to it) — the caller should
 * render ordinary straight text rather than a degenerate arc of infinite
 * radius.
 */
export function curvedTextPath(
  w: number,
  h: number,
  curve: number,
  fontSize: number,
  lineOffset = 0,
): CurvedTextPath | null {
  if (!Number.isFinite(curve) || !w || !fontSize) return null;

  const amount = Math.max(-100, Math.min(100, curve));
  const theta = ((Math.abs(amount) / 100) * MAX_CURVE_DEG * Math.PI) / 180;
  if (theta < 1e-4) return null;

  const up = amount > 0;
  const r = w / theta;            // arc length === w
  const a = theta / 2;            // half-angle
  const halfChord = r * Math.sin(a);
  const sagitta = r * (1 - Math.cos(a));

  // Ink reaches about three quarters of the font size above the baseline, so
  // the band the text actually occupies is the arc's own height plus that.
  // Centring the band — not the arc — is what keeps curved text optically in
  // the middle of its box.
  const asc = fontSize * 0.75;
  const band = sagitta + asc;
  const cx = w / 2;

  // At θ > 180° the ends of the arc fall back below (or above) the centre, so
  // cos(a) goes negative. The formulas below hold either way; no special case.
  const large = theta > Math.PI ? 1 : 0;

  let y0: number;   // y of both endpoints
  let sweepFlag: 0 | 1;

  if (up) {
    // Apex at the top. Ends sit `sagitta` below it.
    const apex = (h - band) / 2 + asc + lineOffset;
    y0 = apex + sagitta;
    sweepFlag = 1;  // left → right over the top is clockwise with y pointing down
  } else {
    // Ends at the top, apex `sagitta` below them.
    y0 = (h - band) / 2 + asc + lineOffset;
    sweepFlag = 0;
  }

  const x0 = cx - halfChord;
  const x1 = cx + halfChord;
  const d =
    `M ${x0.toFixed(3)} ${y0.toFixed(3)} ` +
    `A ${r.toFixed(3)} ${r.toFixed(3)} 0 ${large} ${sweepFlag} ${x1.toFixed(3)} ${y0.toFixed(3)}`;

  return { d, radius: r, sweep: theta, length: w, sagitta, up };
}

/**
 * Where along the path the text should start, as the percentage `textPath`
 * wants, paired with the anchor that makes it mean the right thing.
 *
 * "justify" has no meaning on an arc — there is no ragged edge to stretch to,
 * because the baseline is exactly as long as the text's own measure — so it
 * falls back to starting at the beginning of the path.
 */
export function curveAnchor(align: "left" | "center" | "right" | "justify"): {
  startOffset: string;
  anchor: "start" | "middle" | "end";
} {
  if (align === "center") return { startOffset: "50%", anchor: "middle" };
  if (align === "right") return { startOffset: "100%", anchor: "end" };
  return { startOffset: "0%", anchor: "start" };
}
