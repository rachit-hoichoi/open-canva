/**
 * Icon library loader: fetches a set's icons on demand and turns one into a
 * placeable VectorElement. See ./mapping.ts for the pure decode/search and
 * ./manifest.ts for the set list.
 */
import { makeVector, type VectorElement } from "@open-canva/core";
import { iconPaths, iconStrokeWidth, iconViewBox, type LibIcon, type SetFile, toIcons } from "./mapping";

export * from "./manifest";
export { searchIcons, type LibIcon } from "./mapping";

const cache = new Map<string, Promise<LibIcon[]>>();

/** Loads one set's icons (once). Sets live in `public/icon-library/sets/`. */
export function loadIconSet(id: string): Promise<LibIcon[]> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(`/icon-library/sets/${id}.json`)
      .then((r) => { if (!r.ok) throw new Error(`icon set ${id}: HTTP ${r.status}`); return r.json(); })
      .then((f) => toIcons(f as SetFile))
      .catch((e) => { cache.delete(id); throw e; });
    cache.set(id, p);
  }
  return p;
}

/** A placeable vector element for an icon, centred at (x, y), `size` wide. */
export function makeIconElement(icon: LibIcon, x: number, y: number, size: number): VectorElement {
  const vb = iconViewBox(icon);
  return { ...makeVector(iconPaths(icon), vb, vb, x, y, size), strokeWidth: iconStrokeWidth(icon), name: icon.name };
}
