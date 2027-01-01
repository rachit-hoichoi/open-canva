import type { SpanStyle, TextAlign, TextElement, TextSpan } from "../model/types.ts";
import { type Direction, containsRtl, detectDirection, embeddingLevels, reorderByLevels } from "./bidi.ts";
import { breakOpportunities, trimEndIndex } from "./linebreak.ts";
import { applyCase, runsIn } from "./richtext.ts";

/**
 * Text layout.
 *
 * One line breaker for the canvas on screen, the thumbnails and every download,
 * so a paragraph cannot wrap in one place and run off the page in another. How
 * wide a word is depends on the platform, so the caller passes that in.
 */
export interface FontSpec { family: string; size: number; weight: number; italic: boolean }
export interface TextMetrics { width: number; ascent: number; descent: number }
export type Measure = (text: string, font: FontSpec, letterSpacing: number) => TextMetrics;

export interface Run {
  text: string;
  x: number;
  width: number;
  font: FontSpec;
  color: string;
  underline: boolean;
  strike: boolean;
  link?: string;
  /** Bidi embedding level (odd = right-to-left); used to reorder the line visually. */
  level: number;
  /** Drawn right-to-left, so renderers shape and anchor it accordingly. */
  rtl: boolean;
}
export interface Line { runs: Run[]; x: number; width: number; top: number; height: number; baseline: number; start: number; end: number }
export interface TextLayout { lines: Line[]; height: number; width: number; dir: Direction }

export interface ParagraphStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  color: string;
  align: TextAlign;
  lineHeight: number;
  /** px */
  letterSpacing: number;
  textCase: TextElement["textCase"];
  /** Base writing direction; "auto" resolves to the first strong character. */
  direction: "ltr" | "rtl" | "auto";
}

/** Maximal spans of one embedding level within [from, to), left to right. */
function levelSegments(from: number, to: number, levels: Uint8Array, origin: number): { start: number; end: number; level: number }[] {
  const out: { start: number; end: number; level: number }[] = [];
  let i = from;
  while (i < to) {
    const level = levels[i - origin] ?? 0;
    let j = i + 1;
    while (j < to && (levels[j - origin] ?? 0) === level) j++;
    out.push({ start: i, end: j, level });
    i = j;
  }
  return out;
}

/** Scripts written without spaces may break between any two characters. */
const WIDE = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/;

interface Token { start: number; end: number; space: boolean }

function tokenize(text: string, from: number, to: number): Token[] {
  const out: Token[] = [];
  let i = from;
  while (i < to) {
    const space = text[i] === " " || text[i] === "\t";
    let j = i + 1;
    if (space) while (j < to && (text[j] === " " || text[j] === "\t")) j++;
    else if (!WIDE.test(text[i])) {
      while (j < to && text[j] !== " " && text[j] !== "\t" && !WIDE.test(text[j])) {
        j++;
        if ((text[j - 1] === "-" || text[j - 1] === "\u2014") && j < to && /[^\s\d]/.test(text[j])) break;
      }
    }
    out.push({ start: i, end: j, space });
    i = j;
  }
  return out;
}

const fontOf = (p: ParagraphStyle, s: SpanStyle): FontSpec => ({
  family: s.fontFamily ?? p.fontFamily,
  size: s.fontSize ?? p.fontSize,
  weight: s.fontWeight ?? p.fontWeight,
  italic: s.italic ?? p.italic,
});

/** Grapheme boundaries, so a forced break never cuts an emoji or an accent. */
const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter() : null;
export const graphemes = (s: string): string[] =>
  segmenter ? Array.from(segmenter.segment(s), (g) => g.segment) : Array.from(s);

export function layoutText(
  text: string, spans: TextSpan[] | undefined, p: ParagraphStyle, maxWidth: number, measure: Measure,
): TextLayout {
  const shown = (from: number, to: number) => applyCase(text.slice(from, to), p.textCase, text.slice(Math.max(0, from - 1), from));
  const widthOf = (from: number, to: number) =>
    runsIn(spans, from, to).reduce((w, r) => w + measure(shown(r.start, r.end), fontOf(p, r.style), p.letterSpacing).width, 0);

  const lines: Line[] = [];
  let top = 0, widest = 0;

  // Paragraph base direction: explicit, or the first strong character, else LTR.
  const base: Direction = p.direction === "auto" ? (detectDirection(text) ?? "ltr") : p.direction;

  const emit = (from: number, to: number, soft: boolean) => {
    // A soft-wrapped line hangs its trailing spaces: they take no part in alignment.
    let end = to;
    if (soft) while (end > from && /[ \t]/.test(text[end - 1])) end--;

    const pieces = runsIn(spans, from, end);
    const strut = fontOf(p, pieces.length ? {} : runsIn(spans, from, from + 1)[0]?.style ?? {});
    let above = 0, below = 0;
    const box = (f: FontSpec, m: TextMetrics) => {
      const lh = f.size * p.lineHeight;
      const a = m.ascent + (lh - (m.ascent + m.descent)) / 2;
      above = Math.max(above, a); below = Math.max(below, lh - a);
    };
    box(strut, measure("x", strut, 0));

    // Bidi only when the line actually holds RTL, so pure LTR (incl. Indic) is untouched.
    const levels = containsRtl(text.slice(from, end)) ? embeddingLevels(text.slice(from, end), base) : null;
    const rtlLine = levels !== null;

    const runs: Run[] = [];
    const gaps = p.align === "justify" && soft && !rtlLine; // ponytail: justify stays LTR; RTL justify falls back to aligned
    let spaces = 0;
    for (const r of pieces) {
      const font = fontOf(p, r.style);
      const parts = gaps ? tokenize(text, r.start, r.end) : [{ start: r.start, end: r.end, space: false }];
      for (const t of parts) {
        if (t.space) spaces++;
        // Split the part at embedding-level boundaries so each run is one direction.
        const segs = levels ? levelSegments(t.start, t.end, levels, from) : [{ start: t.start, end: t.end, level: 0 }];
        for (const seg of segs) {
          const str = shown(seg.start, seg.end);
          const m = measure(str, font, p.letterSpacing);
          box(font, m);
          runs.push({
            text: str, x: 0, width: m.width, font, level: seg.level, rtl: seg.level % 2 === 1,
            color: r.style.color ?? p.color,
            underline: r.style.underline ?? (p.underline || !!r.style.link),
            strike: r.style.strikethrough ?? p.strikethrough,
            link: r.style.link,
          });
        }
      }
    }
    // Rule L2: reorder to visual (left-to-right) order, then lay out along x.
    const order = reorderByLevels(runs);
    let x = 0;
    for (const r of order) { r.x = x; x += r.width; }
    if (gaps && spaces) {
      const extra = Math.max(0, maxWidth - x) / spaces;
      let shift = 0;
      for (const r of order) { r.x += shift; if (/^[ \t]+$/.test(r.text)) { r.width += extra; shift += extra; } }
      x += extra * spaces;
    }
    // Alignment is logical: under an RTL base, physical left/right swap, and a
    // justified line that can't stretch (last line, or any RTL line) falls back
    // to the reading-start edge. ponytail: explicit left/right flip under RTL —
    // start/end semantics, since TextAlign has no logical values.
    let a = p.align;
    if (a === "justify") a = base === "rtl" ? "right" : "left";
    else if (base === "rtl") a = a === "left" ? "right" : a === "right" ? "left" : a;
    const lx = a === "center" ? (maxWidth - x) / 2 : a === "right" ? maxWidth - x : 0;
    for (const r of order) r.x += lx;
    lines.push({ runs: order, x: lx, width: x, top, height: above + below, baseline: top + above, start: from, end });
    top += above + below;
    widest = Math.max(widest, x);
  };

  let from = 0;
  while (from <= text.length) {
    let to = text.indexOf("\n", from);
    if (to < 0) to = text.length;

    // Wrap at UAX #14 opportunities (spaces, hyphens, CJK, …), not just spaces.
    // Trailing spaces of a segment hang, so they don't count toward the fit.
    let lineStart = from, used = 0, segStart = from;
    for (const bo of breakOpportunities(text.slice(from, to))) {
      const segEnd = from + bo.position;
      if (segEnd <= segStart) continue;
      const visEnd = trimEndIndex(text, segStart, segEnd);
      const visW = widthOf(segStart, visEnd);
      const fullW = visEnd === segEnd ? visW : widthOf(segStart, segEnd);
      if (lineStart < segStart && used + visW > maxWidth + 0.05) { emit(lineStart, segStart, true); lineStart = segStart; used = 0; }
      if (lineStart === segStart && visW > maxWidth + 0.05) {
        // One segment wider than the box: break it between grapheme clusters.
        let at = segStart, acc = 0;
        for (const g of graphemes(text.slice(segStart, visEnd))) {
          const gw = widthOf(at, at + g.length);
          if (acc + gw > maxWidth + 0.05 && at > lineStart) { emit(lineStart, at, true); lineStart = at; acc = 0; }
          acc += gw; at += g.length;
        }
        used = acc + (fullW - visW);
      } else used += fullW;
      segStart = segEnd;
    }
    emit(lineStart, to, false);
    from = to + 1;
  }
  return { lines, height: top, width: widest, dir: base };
}

export const paragraphOf = (el: TextElement): ParagraphStyle => ({
  fontFamily: el.fontFamily, fontSize: el.fontSize, fontWeight: el.fontWeight, italic: el.italic,
  underline: el.underline, strikethrough: el.strikethrough, color: el.color, align: el.align,
  lineHeight: el.lineHeight, letterSpacing: el.letterSpacing * el.fontSize, textCase: el.textCase,
  direction: el.direction ?? "auto",
});

/** Space between the box edge and its text, from the box itself and from the Background effect. */
export const textInset = (el: TextElement): number =>
  (el.padding ?? 0) + (el.effect.type === "background" ? el.effect.spread : 0);

export const listIndent = (el: TextElement): number => (el.listStyle === "none" ? 0 : el.fontSize * 1.2);

/** Height the box needs so that no line falls outside it. */
export function textHeight(el: TextElement, measure: Measure, width = el.w): number {
  const inset = textInset(el);
  const room = Math.max(1, width - inset * 2 - listIndent(el));
  return layoutText(el.text || " ", el.spans, paragraphOf(el), room, measure).height + inset * 2;
}

const SHAPES_TEXT: (keyof TextElement)[] = [
  "spans", "padding", "fontFamily", "fontSize", "fontWeight", "italic",
  "lineHeight", "letterSpacing", "textCase", "listStyle", "effect",
];

/**
 * How a text box follows a change of style. A box that fitted its text goes on
 * fitting it, and one with room to spare grows only once the text runs out of
 * room. Null when nothing has to move, or when the change set a size itself.
 */
export function refitText(was: TextElement, now: TextElement, measure: Measure): Pick<TextElement, "x" | "y" | "w" | "h"> | null {
  if (was.text !== now.text || was.w !== now.w || was.h !== now.h) return null;
  if (!SHAPES_TEXT.some((k) => was[k] !== now[k])) return null;
  // More padding pushes the edges out and leaves the lines as they were.
  const grown = textInset(now) - textInset(was);
  const w = now.w + grown * 2;
  const need = textHeight(now, measure, w);
  const tight = was.h <= textHeight(was, measure) + 2;
  const h = tight ? need : Math.max(now.h + grown * 2, need);
  if (Math.abs(h - now.h) < 0.5 && !grown) return null;
  // Down from the top edge, along the box's own axis when it is turned.
  const down = (h - now.h - grown * 2) / 2, a = (now.rotation * Math.PI) / 180;
  return {
    x: now.x + (now.w - w) / 2 - Math.sin(a) * down,
    y: now.y + (now.h - h) / 2 + Math.cos(a) * down,
    w, h,
  };
}
