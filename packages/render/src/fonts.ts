import type { DesignDoc, FontSpec } from "@open-canva/core";
import { cleanFamily, fontCss, resetMeasure } from "./measure.ts";

/**
 * Fonts for places the page's stylesheet does not reach. A worker has its own
 * empty font set, and a downloaded SVG has none, so both need the font files.
 */
export interface FaceSpec {
  family: string;
  style: "normal" | "italic";
  /** [n, n], or the ends of a variable font's range */
  weight: [number, number];
  range?: string;
  url?: string;
  blob?: Blob;
}

const custom: FaceSpec[] = [];
let sheet: Promise<FaceSpec[] | null> | null = null;

export function parseFontCss(css: string): FaceSpec[] {
  const out: FaceSpec[] = [];
  for (const [, body] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const get = (k: string) => new RegExp(`${k}\\s*:\\s*([^;]+)`).exec(body)?.[1].trim();
    const url = /url\(["']?(https:[^)"']+)["']?\)/.exec(get("src") ?? "")?.[1];
    const family = get("font-family")?.replace(/["']/g, "");
    if (!url || !family) continue;
    const w = (get("font-weight") ?? "400").split(/\s+/).map(Number);
    out.push({ family, url, style: get("font-style") === "italic" ? "italic" : "normal", weight: [w[0], w[1] ?? w[0]], range: get("unicode-range") });
  }
  return out;
}

/** The faces the page links to. null when their stylesheet cannot be read. */
function sheetFaces(): Promise<FaceSpec[] | null> {
  sheet ??= (async () => {
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href^="https://fonts.googleapis.com/"]')];
    try {
      const css = await Promise.all(links.map(async (l) => {
        const r = await fetch(l.href);
        if (!r.ok) throw new Error(`font stylesheet: ${r.status}`);
        return r.text();
      }));
      return css.flatMap(parseFontCss);
    } catch {
      sheet = null; // offline now is not offline for good
      return null;
    }
  })();
  return sheet;
}

export async function registerFont(family: string, blob: Blob): Promise<void> {
  const name = cleanFamily(family);
  if (custom.some((f) => f.family === name)) return;
  const face = new FontFace(name, await blob.arrayBuffer());
  await face.load();
  document.fonts.add(face);
  custom.push({ family: name, style: "normal", weight: [1, 1000], blob });
  resetMeasure();
  for (const l of listeners) l();
}

/** The weight a browser would pick, by the CSS font matching rules. */
function pickWeight(want: number, faces: FaceSpec[]): [number, number] | undefined {
  const all = faces.map((f) => f.weight);
  const inside = all.find(([a, b]) => want >= a && want <= b);
  if (inside) return inside;
  const below = all.filter(([, b]) => b < want).sort((p, q) => q[1] - p[1]);
  const above = all.filter(([a]) => a > want).sort((p, q) => p[0] - q[0]);
  if (want >= 400 && want <= 500) return above.find(([a]) => a <= 500) ?? below[0] ?? above[0];
  return want < 400 ? below[0] ?? above[0] : above[0] ?? below[0];
}

function covers(range: string | undefined, text: string): boolean {
  if (!range) return true;
  const spans = range.split(",").map((r) => {
    const m = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(r);
    if (!m) return [0, 0x10ffff];
    return [parseInt(m[1].replace(/\?/g, "0"), 16), parseInt(m[2] ?? m[1].replace(/\?/g, "F"), 16)];
  });
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (spans.some(([a, b]) => c >= a && c <= b)) return true;
  }
  return false;
}

/** Files needed to draw `fonts`; null when that cannot be known (offline). */
export async function facesFor(fonts: Map<string, { font: FontSpec; text: string }>): Promise<FaceSpec[] | null> {
  if (!fonts.size) return [];
  const linked = await sheetFaces();
  if (!linked) return null;
  const all = [...linked, ...custom];
  const out = new Set<FaceSpec>();
  for (const { font, text } of fonts.values()) {
    const family = all.filter((f) => f.family === cleanFamily(font.family));
    const styled = family.filter((f) => f.style === (font.italic ? "italic" : "normal"));
    const pool = styled.length ? styled : family;
    const w = pickWeight(font.weight, pool);
    if (!w) continue;
    for (const f of pool) if (f.weight[0] === w[0] && f.weight[1] === w[1] && covers(f.range, text)) out.add(f);
  }
  return [...out];
}

const loaded = new Map<string, Promise<void>>();
/** Runs in a worker: adds faces to its own font set, each one once. */
export async function installFaces(set: FontFaceSet, faces: FaceSpec[]): Promise<void> {
  await Promise.all(faces.map((f) => {
    const key = `${f.family}|${f.style}|${f.weight.join("-")}|${f.range ?? ""}`;
    let p = loaded.get(key);
    if (!p) {
      p = (async () => {
        const data = f.blob ? await f.blob.arrayBuffer() : await (await fetch(f.url!)).arrayBuffer();
        const face = new FontFace(f.family, data, { style: f.style, weight: f.weight[0] === f.weight[1] ? String(f.weight[0]) : f.weight.join(" "), unicodeRange: f.range });
        await face.load();
        set.add(face);
      })().catch(() => { loaded.delete(key); });
      loaded.set(key, p);
    }
    return p;
  }));
}

/** @font-face rules with the files inside them, so an SVG looks right anywhere. */
export async function embeddedFontCss(fonts: Map<string, { font: FontSpec; text: string }>): Promise<string> {
  const faces = (await facesFor(fonts)) ?? [];
  const css = await Promise.all(faces.map(async (f) => {
    try {
      const blob = f.blob ?? await (await fetch(f.url!)).blob();
      const data = await blobToDataUrl(blob);
      return `@font-face{font-family:"${f.family}";font-style:${f.style};font-weight:${f.weight[0] === f.weight[1] ? f.weight[0] : f.weight.join(" ")};src:url(${data});${f.range ? `unicode-range:${f.range};` : ""}}`;
    } catch { return ""; }
  }));
  return css.join("");
}

export const blobToDataUrl = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result));
  r.onerror = () => rej(new Error("Could not read the file"));
  r.readAsDataURL(b);
});

/** Text is laid out from measured widths, so its fonts must be in first. */
export async function loadDocFonts(doc: Pick<DesignDoc, "pages">): Promise<void> {
  const want = new Map<string, FontSpec & { text: string }>();
  const add = (family: string, weight: number, italic: boolean, text: string) => {
    const k = `${family}|${weight}|${italic}`;
    const hit = want.get(k);
    if (hit) hit.text += text; else want.set(k, { family, weight, italic, size: 16, text });
  };
  for (const p of doc.pages) for (const e of p.elements) {
    if (e.kind === "text") {
      add(e.fontFamily, e.fontWeight, e.italic, e.text);
      for (const s of e.spans ?? []) add(s.fontFamily ?? e.fontFamily, s.fontWeight ?? e.fontWeight, s.italic ?? e.italic, e.text.slice(s.start, s.end));
    } else if (e.kind === "table") {
      const text = e.cells.flat().map((c) => c.text).join("");
      add(e.fontFamily, 400, false, text); add(e.fontFamily, 700, false, text);
    } else if (e.kind === "chart") {
      const text = `${e.title}${e.labels.join("")}0123456789.,%-KMB`;
      add(e.fontFamily, 400, false, text); add(e.fontFamily, 600, false, text); add(e.fontFamily, 700, false, text);
    }
  }
  const before = document.fonts.size;
  const missing = [...want.values()].filter((f) => !document.fonts.check(fontCss(f), f.text || "a"));
  if (!missing.length && before === document.fonts.size) return;
  await Promise.all(missing.map((f) => document.fonts.load(fontCss(f), f.text || "a").catch(() => [])));
  resetMeasure();
}

/** Tells the editor when measured text is out of date. */
const listeners = new Set<() => void>();
export function onFontsChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
if (typeof document !== "undefined" && document.fonts) {
  document.fonts.addEventListener("loadingdone", (e) => {
    if (!(e as FontFaceSetLoadEvent).fontfaces?.length) return;
    resetMeasure();
    for (const l of listeners) l();
  });
}
