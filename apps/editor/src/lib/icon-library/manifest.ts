/**
 * The icon library: ~28,000 open-source icons from nine libraries, ported from
 * the OpenCanvas editor engine. Each set's icon data lives in
 * `public/icon-library/sets/<id>.json` and is fetched on first use; flags are
 * full-colour SVGs (handled separately, not yet wired into the panel).
 * Licenses: see ./LICENSES.md.
 */
export interface IconSetMeta {
  id: string;
  name: string;
  /** Library the set belongs to (Tabler and Material have several sets). */
  library: string;
  url: string;
  license: string;
  version: string;
  mode: "stroke" | "fill" | "image";
  /** Size of the square view box the paths are drawn in. */
  viewBox: number;
  strokeWidth?: number;
  aspect?: number;
  count: number;
}

export const ICON_SETS: IconSetMeta[] = [
  { id: "lucide", name: "Lucide", library: "Lucide", url: "https://lucide.dev", license: "ISC", version: "1.49.0", mode: "stroke", viewBox: 24, strokeWidth: 2, count: 1856 },
  { id: "tabler", name: "Tabler Icons (filled)", library: "Tabler Icons", url: "https://tabler.io/icons", license: "MIT", version: "3.49.0", mode: "fill", viewBox: 24, count: 1048 },
  { id: "tabler-outline", name: "Tabler Icons", library: "Tabler Icons", url: "https://tabler.io/icons", license: "MIT", version: "3.49.0", mode: "stroke", viewBox: 24, strokeWidth: 2, count: 5125 },
  { id: "bootstrap", name: "Bootstrap Icons", library: "Bootstrap Icons", url: "https://icons.getbootstrap.com", license: "MIT", version: "1.13.2", mode: "fill", viewBox: 16, count: 2073 },
  { id: "heroicons", name: "Heroicons", library: "Heroicons", url: "https://heroicons.com", license: "MIT", version: "2.2.0", mode: "stroke", viewBox: 24, strokeWidth: 1.5, count: 322 },
  { id: "heroicons-solid", name: "Heroicons (solid)", library: "Heroicons", url: "https://heroicons.com", license: "MIT", version: "2.2.0", mode: "fill", viewBox: 24, count: 322 },
  { id: "hugeicons", name: "Hugeicons", library: "Hugeicons", url: "https://hugeicons.com", license: "MIT", version: "4.3.5", mode: "stroke", viewBox: 24, strokeWidth: 1.5, count: 5840 },
  { id: "material", name: "Material Icons", library: "Material Icons", url: "https://fonts.google.com/icons", license: "Apache-2.0", version: "0.14.15", mode: "fill", viewBox: 24, count: 2016 },
  { id: "material-outlined", name: "Material Icons (outlined)", library: "Material Icons", url: "https://fonts.google.com/icons", license: "Apache-2.0", version: "0.14.15", mode: "fill", viewBox: 24, count: 2042 },
  { id: "material-round", name: "Material Icons (round)", library: "Material Icons", url: "https://fonts.google.com/icons", license: "Apache-2.0", version: "0.14.15", mode: "fill", viewBox: 24, count: 2038 },
  { id: "material-sharp", name: "Material Icons (sharp)", library: "Material Icons", url: "https://fonts.google.com/icons", license: "Apache-2.0", version: "0.14.15", mode: "fill", viewBox: 24, count: 2029 },
  { id: "radix", name: "Radix Icons", library: "Radix Icons", url: "https://www.radix-ui.com/icons", license: "MIT", version: "1.3.2", mode: "fill", viewBox: 15, count: 307 },
  { id: "remix", name: "Remix Icon", library: "Remix Icon", url: "https://remixicon.com", license: "Apache-2.0", version: "4.6.0", mode: "fill", viewBox: 24, count: 3053 },
  { id: "flags", name: "Flag Icons", library: "Flag Icons", url: "https://flagicons.lipis.dev", license: "MIT", version: "7.5.0", mode: "image", viewBox: 0, aspect: 4 / 3, count: 271 },
];

export const SET_BY_ID = new Map(ICON_SETS.map((s) => [s.id, s]));

/** Path-drawn sets only (everything except image sets like flags). */
export const VECTOR_SETS = ICON_SETS.filter((s) => s.mode !== "image");
export const VECTOR_ICON_TOTAL = VECTOR_SETS.reduce((n, s) => n + s.count, 0);

/** Sets grouped under their library, in set order (for the panel's library list). */
export const ICON_LIBRARIES = VECTOR_SETS.reduce<
  { id: string; name: string; license: string; url: string; count: number; sets: string[] }[]
>((list, set) => {
  const id = set.id.split("-")[0]!;
  const lib = list.find((l) => l.id === id);
  if (lib) { lib.count += set.count; lib.sets.push(set.id); }
  else list.push({ id, name: set.library, license: set.license, url: set.url, count: set.count, sets: [set.id] });
  return list;
}, []);

/** Shown before the user asks for anything else. */
export const STARTER_SETS = ["lucide", "tabler"];
