import type { AnyElement, DesignDoc, Page, TextEffect } from "../model/types.ts";
import {
  makeChart, makeDoc, makeFrame, makeImage, makeLine, makePage, makeShape, makeTable, makeText, makeVector, makeVideo, TEXT_EFFECTS, uid,
} from "../model/factory.ts";

/**
 * Turns a design that came from outside (a file, a shared link, another
 * person) into one the editor can trust: right types, finite numbers, known
 * element kinds and picture addresses that cannot run code.
 */
const LIMITS = { pages: 500, elements: 5000, string: 200_000, source: 60_000_000, array: 20_000, depth: 8 };

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => !!v && typeof v === "object" && !Array.isArray(v);

/** Pictures and media may come from a file, the browser's own store or https. */
export const safeSource = (v: unknown): string =>
  typeof v === "string" && v.length <= LIMITS.source && /^(data:(image|video|audio)\/[\w.+-]+[;,]|https:\/\/|blob:|asset:)/i.test(v) ? v : "";

export const safeLink = (v: unknown): string | undefined => {
  if (typeof v !== "string" || v.length > 2048) return undefined;
  const s = v.trim();
  return /^(https?:\/\/|mailto:|tel:|page:\d+$)/i.test(s) ? s : undefined;
};

/** Colours and gradients, never `url(...)`, which would call out to another server. */
const safePaint = (v: string) => (/url\s*\(|image-set|expression|javascript:/i.test(v) ? "#cccccc" : v.slice(0, 2000));

const PAINT = new Set(["fill", "color", "stroke", "background", "headerFill", "headerColor", "altFill", "borderColor"]);

function clean(v: unknown, key: string, depth: number): unknown {
  if (v === null || depth > LIMITS.depth) return undefined;
  if (typeof v === "number") return Number.isFinite(v) ? Math.max(-1e7, Math.min(1e13, v)) : 0;
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    if (key === "src" || key === "poster") return safeSource(v);
    if (key === "link") return safeLink(v);
    return PAINT.has(key) ? safePaint(v) : v.slice(0, LIMITS.string);
  }
  if (Array.isArray(v)) return v.slice(0, LIMITS.array).map((x) => clean(x, key, depth + 1)).filter((x) => x !== undefined);
  if (isBag(v)) {
    const out: Bag = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      const c = clean(x, k, depth + 1);
      if (c !== undefined) out[k] = c;
    }
    return out;
  }
  return undefined;
}

/** `given` over `base`, keeping `base` wherever the types disagree. */
function merge<T extends object>(base: T, given: Bag): T {
  const out = { ...base } as Bag;
  for (const [k, v] of Object.entries(given)) {
    const was = (base as Bag)[k];
    if (was === undefined || (typeof was === typeof v && Array.isArray(was) === Array.isArray(v))) out[k] = isBag(was) && isBag(v) ? merge(was, v) : v;
  }
  return out as T;
}

const DEFAULTS: Record<string, () => AnyElement> = {
  text: () => makeText("body", 0, 0), shape: () => makeShape("rect", 0, 0), line: () => makeLine(0, 0),
  image: () => makeImage("", 0, 0, 100, 100), frame: () => makeFrame("rect", 0, 0),
  vector: () => makeVector([], 100, 100, 0, 0, 100), table: () => makeTable(2, 2, 0, 0, 200, 100),
  chart: () => makeChart("column", 0, 0, 300, 200), video: () => makeVideo("", 0, 0, 100, 100, 1),
  group: () => ({ id: "", kind: "group", x: 0, y: 0, w: 0, h: 0, rotation: 0, opacity: 1, childIds: [] }) as AnyElement,
};

export function sanitizeElement(raw: unknown): AnyElement | null {
  if (!isBag(raw) || typeof raw.kind !== "string" || !Object.hasOwn(DEFAULTS, raw.kind)) return null;
  const el = merge(DEFAULTS[raw.kind](), clean(raw, "", 0) as Bag);
  if (typeof raw.id !== "string" || !raw.id) el.id = uid();
  el.w = Math.max(0, el.w); el.h = Math.max(0, el.h);
  el.opacity = Math.max(0, Math.min(1, el.opacity));
  if (el.kind === "text") {
    const given = el.effect as unknown as Bag, base = isBag(given) && Object.hasOwn(TEXT_EFFECTS, String(given.type)) ? TEXT_EFFECTS[given.type as TextEffect["type"]] : TEXT_EFFECTS.none;
    el.effect = merge(base, isBag(given) && base.type !== "none" ? given : {});
    el.spans = Array.isArray(el.spans) ? el.spans.filter((s) => isBag(s) && Number.isFinite(s.start) && Number.isFinite(s.end)) : undefined;
  }
  if (el.kind === "table") {
    const cells = el.cells.filter(Array.isArray).map((r) => r.filter(isBag).map((c) => ({ ...c, text: String(c.text ?? "") })));
    const cols = Math.max(0, ...cells.map((r) => r.length));
    if (!cells.length || !cols) return null;
    el.cells = cells.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? { text: "" })) as typeof el.cells;
    if (el.cols.length !== cols) el.cols = Array(cols).fill(1 / cols);
    if (el.rows.length !== cells.length) el.rows = Array(cells.length).fill(1 / cells.length);
  }
  if (el.kind === "chart") {
    el.labels = el.labels.map(String);
    el.series = el.series.filter(isBag).map((s) => ({ name: String(s.name ?? ""), color: String(s.color ?? "#257de0"), values: Array.isArray(s.values) ? s.values.map(Number) : [] }));
  }
  if (el.kind === "vector") el.paths = el.paths.filter((p) => isBag(p) && typeof p.d === "string");
  if (el.kind === "group") el.childIds = el.childIds.filter((c) => typeof c === "string");
  return el;
}

function sanitizePage(raw: unknown): Page | null {
  if (!isBag(raw)) return null;
  const { elements, ...rest } = raw;
  const page = merge(makePage(), clean(rest, "", 0) as Bag);
  const seen = new Set<string>();
  page.elements = (Array.isArray(elements) ? elements : []).slice(0, LIMITS.elements).flatMap((e) => {
    const el = sanitizeElement(e);
    if (!el) return [];
    if (seen.has(el.id)) el.id = uid();
    seen.add(el.id);
    return [el];
  });
  return page;
}

export function sanitizeDoc(raw: unknown): DesignDoc | null {
  if (!isBag(raw) || !Array.isArray(raw.pages)) return null;
  const { pages, ...rest } = raw;
  const doc = merge(makeDoc(), clean(rest, "", 0) as Bag);
  const kept = pages.slice(0, LIMITS.pages).map(sanitizePage).filter((p): p is Page => !!p);
  if (!kept.length) return null;
  const size = (n: number, d: number) => (Number.isFinite(n) && n >= 1 ? Math.min(20_000, n) : d);
  return { ...doc, width: size(doc.width, 1920), height: size(doc.height, 1080), pages: kept };
}
