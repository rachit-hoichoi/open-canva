/**
 * Turns the OpenCanvas icon JSON into open-canva's VectorPath model, and
 * searches it (including Arabic queries via the shared dictionary).
 *
 * Pure: the only core dependency is the VectorPath *type*, so this file runs
 * under `node --experimental-strip-types` for its test. The one core-coupled
 * helper (makeIconElement, which calls makeVector) lives in ./index.ts.
 *
 *   node --experimental-strip-types src/lib/icon-library/icon-library.test.mjs
 */
import type { VectorPath } from "@open-canva/core";
import { englishFor, hasArabic, normalizeArabic } from "./arabic.ts";
import { SET_BY_ID } from "./manifest.ts";

/** One icon as stored in a set file: `[name, pathData, keywords, category, flags]`. */
export type IconTuple = [name: string, d: string, keywords: string, category: string, flags: string];
export interface SetFile { id: string; icons: IconTuple[] }

export interface LibIcon {
  /** Unique across sets, e.g. `lucide/heart`. */
  id: string;
  set: string;
  name: string;
  /** Path data in the set's view box. */
  d: string;
  /** Space-padded English keywords, for substring search. */
  keywords: string;
  filled: boolean;
  /** Fill with the even-odd rule (filled icons with holes). */
  evenodd: boolean;
}

/** Decode a fetched set file into icons. */
export function toIcons(file: SetFile): LibIcon[] {
  const filledSet = SET_BY_ID.get(file.id)?.mode === "fill";
  return file.icons.map(([name, d, keywords, , flags]) => ({
    id: `${file.id}/${name}`,
    set: file.id,
    name,
    d,
    keywords: ` ${keywords} `,
    filled: filledSet || flags.includes("f"),
    evenodd: flags.includes("e"),
  }));
}

/**
 * VectorPaths for an icon, matched to scene.ts's render rules:
 * - filled icon  → fill in the element colour ("currentColor"), no stroke,
 *   carrying its even-odd rule so holes stay open;
 * - stroked icon → a bare path, which scene.ts strokes in the element colour.
 */
export function iconPaths(icon: LibIcon): VectorPath[] {
  return icon.filled
    ? [{ d: icon.d, fill: "currentColor", evenodd: icon.evenodd }]
    : [{ d: icon.d }];
}

/** Stroke width for an icon element (0 for filled icons, which carry no stroke). */
export function iconStrokeWidth(icon: LibIcon): number {
  return icon.filled ? 0 : (SET_BY_ID.get(icon.set)?.strokeWidth ?? 2);
}

/** View box (square) the icon's paths are drawn in. */
export function iconViewBox(icon: LibIcon): number {
  return SET_BY_ID.get(icon.set)?.viewBox || 24;
}

/** Each query word, expanded to the English keywords an Arabic word stands for. */
function alternatives(word: string): string[] {
  if (!hasArabic(word)) return [word];
  const english = englishFor(word);
  return english.length ? english : [normalizeArabic(word)];
}

/** Icons whose name or keywords contain every query word (Arabic-aware). */
export function searchIcons(icons: readonly LibIcon[], query: string): LibIcon[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return icons.slice();
  const terms = words.map(alternatives);
  return icons.filter((icon) => {
    const hay = `${icon.name} ${icon.keywords}`.toLowerCase();
    return terms.every((alts) => alts.some((a) => hay.includes(a)));
  });
}
