/// <reference path="../vendor.d.ts" />
/**
 * Line-break opportunities per the Unicode Line Breaking Algorithm (UAX #14),
 * ported from OpenCanvas. Gives the positions a soft wrap is allowed so words
 * break at spaces, hyphens and slashes, CJK between characters (but not before
 * closing punctuation), and Arabic/Indic at their own opportunities — instead
 * of only at spaces. Mandatory breaks (U+2028/U+2029) are marked required.
 */
import LineBreaker from "linebreak";

export interface BreakOpportunity {
  /** A break is allowed before this index. */
  position: number;
  /** A mandatory break (e.g. after U+2028). */
  required: boolean;
}

export function breakOpportunities(text: string): BreakOpportunity[] {
  const out: BreakOpportunity[] = [];
  if (text.length === 0) return out;
  const breaker = new LineBreaker(text);
  for (let bk = breaker.nextBreak(); bk; bk = breaker.nextBreak()) {
    out.push({ position: bk.position, required: bk.required && bk.position < text.length });
  }
  if (out.length === 0 || out[out.length - 1].position !== text.length) {
    out.push({ position: text.length, required: false });
  }
  return out;
}

const TRAILING_SPACE = /[\s\u2028\u2029]+$/u;

/** Index after the last non-whitespace character in [start, end). */
export function trimEndIndex(text: string, start: number, end: number): number {
  const m = TRAILING_SPACE.exec(text.slice(start, end));
  return m ? start + m.index : end;
}
