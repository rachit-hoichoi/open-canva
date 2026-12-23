import type { SpanStyle, TextElement, TextSpan } from "../model/types.ts";

/**
 * Mixed styling inside one text box.
 *
 * Spans are kept sorted, non-overlapping and merged, so every reader can walk
 * them once from left to right.
 */

const KEYS = ["color", "fontFamily", "fontSize", "fontWeight", "italic", "underline", "strikethrough", "link"] as const;

const styleOf = (s: TextSpan): SpanStyle => {
  const out: Record<string, unknown> = {};
  for (const k of KEYS) if (s[k] !== undefined) out[k] = s[k];
  return out as SpanStyle;
};
const same = (a: SpanStyle, b: SpanStyle) => KEYS.every((k) => a[k] === b[k]);
const empty = (s: SpanStyle) => KEYS.every((k) => s[k] === undefined);

/** Sort, clip to the text, drop spans that say nothing, join equal neighbours. */
export function normalizeSpans(spans: TextSpan[], length: number): TextSpan[] {
  const cuts = new Set<number>([0, length]);
  for (const s of spans) {
    cuts.add(Math.max(0, Math.min(length, s.start)));
    cuts.add(Math.max(0, Math.min(length, s.end)));
  }
  const at = [...cuts].sort((a, b) => a - b);
  const out: TextSpan[] = [];
  for (let i = 0; i < at.length - 1; i++) {
    const start = at[i], end = at[i + 1];
    let style: SpanStyle = {};
    for (const s of spans) if (s.start <= start && s.end >= end) style = { ...style, ...styleOf(s) };
    if (empty(style)) continue;
    const prev = out[out.length - 1];
    if (prev && prev.end === start && same(styleOf(prev), style)) prev.end = end;
    else out.push({ start, end, ...style });
  }
  return out;
}

/**
 * Apply a style to [start, end). A key set to undefined clears it there, which
 * is how "back to the box's own colour" is expressed.
 */
export function styleRange(
  spans: TextSpan[] | undefined, length: number, start: number, end: number, patch: SpanStyle,
): TextSpan[] {
  if (end <= start) return spans ?? [];
  const clears = KEYS.filter((k) => k in patch && patch[k] === undefined);
  const base: TextSpan[] = [];
  for (const s of spans ?? []) {
    if (!clears.length || s.end <= start || s.start >= end) { base.push(s); continue; }
    if (s.start < start) base.push({ ...s, end: start });
    if (s.end > end) base.push({ ...s, start: end });
    const mid = { ...s, start: Math.max(s.start, start), end: Math.min(s.end, end) };
    for (const k of clears) delete mid[k];
    base.push(mid);
  }
  return normalizeSpans([...base, { start, end, ...patch }], length);
}

/** Style shared by the whole range; keys that differ inside it are left out. */
export function commonStyle(el: TextElement, start: number, end: number): Required<Omit<SpanStyle, "link">> & { link?: string } {
  const base = {
    color: el.color, fontFamily: el.fontFamily, fontSize: el.fontSize, fontWeight: el.fontWeight,
    italic: el.italic, underline: el.underline, strikethrough: el.strikethrough, link: undefined as string | undefined,
  };
  const at = Math.min(start, Math.max(0, el.text.length - 1));
  const first = (el.spans ?? []).find((s) => s.start <= at && s.end > at);
  // The first character decides, as in every word processor.
  return { ...base, ...(first && end > start ? styleOf(first) : {}) } as never;
}

/**
 * Carry spans across an edit made in a plain text field. The common start and
 * end are left alone; whatever changed in the middle takes the style of the
 * character before it.
 */
export function spansAfterEdit(spans: TextSpan[] | undefined, before: string, after: string): TextSpan[] {
  if (!spans?.length || before === after) return spans ?? [];
  let a = 0;
  const max = Math.min(before.length, after.length);
  while (a < max && before[a] === after[a]) a++;
  let b = 0;
  while (b < max - a && before[before.length - 1 - b] === after[after.length - 1 - b]) b++;
  const oldEnd = before.length - b, delta = after.length - before.length;
  const move = (p: number, isEnd: boolean) => {
    // Typing between two styles continues the one on the left.
    if (!isEnd && p === a && oldEnd === a && a > 0) return p + delta;
    if (p < a || (p === a && !isEnd)) return p;
    if (p >= oldEnd) return p + delta;
    return isEnd ? a + Math.max(0, after.length - b - a) : a;
  };
  return normalizeSpans(
    spans.map((s) => ({ ...s, start: move(s.start, false), end: move(s.end, true) })).filter((s) => s.end > s.start),
    after.length,
  );
}

export function applyCase(text: string, mode: TextElement["textCase"], prev = ""): string {
  if (mode === "upper") return text.toUpperCase();
  if (mode === "lower") return text.toLowerCase();
  if (mode === "title") {
    return text.replace(/(^|[^\p{L}\p{N}'’])(\p{L})/gu, (m, pre: string, c: string, at: number) =>
      at === 0 && pre === "" && /[\p{L}\p{N}'’]$/u.test(prev) ? m : pre + c.toUpperCase());
  }
  return text;
}

/** Cut [from, to) into pieces that each have one style. */
export function runsIn(spans: TextSpan[] | undefined, from: number, to: number): { start: number; end: number; style: SpanStyle }[] {
  if (!spans?.length) return from < to ? [{ start: from, end: to, style: {} }] : [];
  const out: { start: number; end: number; style: SpanStyle }[] = [];
  let at = from;
  for (const s of spans) {
    if (s.end <= at || s.start >= to) continue;
    if (s.start > at) out.push({ start: at, end: s.start, style: {} });
    const end = Math.min(s.end, to);
    out.push({ start: Math.max(s.start, at), end, style: styleOf(s) });
    at = end;
  }
  if (at < to) out.push({ start: at, end: to, style: {} });
  return out;
}
