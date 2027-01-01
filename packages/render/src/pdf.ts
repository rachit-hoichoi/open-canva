import type { AnyElement, DesignDoc, Mat, Op, Page } from "@open-canva/core";
import { graphemes, multiply, pageOps, printDpi, safeLink } from "@open-canva/core";
import { jobFor } from "./job.ts";
import { measure } from "./measure.ts";
import { inOrder } from "./pool.ts";

/**
 * A small PDF writer.
 *
 * Every page is one picture of the design, so it looks exactly like the
 * canvas, with invisible text laid over it so words can still be searched,
 * selected and read aloud, and live links. A print file adds bleed, crop marks
 * and, if asked, CMYK ink.
 */
const PT = 72;
const BLEED_MM = 3;
const MARK = 24;
const n = (v: number) => (Number.isFinite(v) ? +v.toFixed(3) : 0).toString();
const hex16 = (s: string) => [...Array(s.length).keys()].map((i) => s.charCodeAt(i).toString(16).padStart(4, "0")).join("");
const literal = (s: string) => `(${s.replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g, "")})`;

interface PlacedText { text: string; m: Mat; size: number; width: number; rtl?: boolean }
interface PlacedLink { to: string; box: [number, number, number, number] }

/** Collects words and links in page units, following every nested group. */
export function readable(ops: Op[], elements: AnyElement[]): { words: PlacedText[]; links: PlacedLink[] } {
  const words: PlacedText[] = [], links: PlacedLink[] = [];
  const byId = new Map(elements.map((e) => [e.id, e]));
  const addLink = (to: string | undefined, m: Mat, x: number, y: number, w: number, h: number) => {
    const safe = safeLink(to);
    if (!safe) return;
    const xs: number[] = [], ys: number[] = [];
    for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
      xs.push(m[0] * px + m[2] * py + m[4]); ys.push(m[1] * px + m[3] * py + m[5]);
    }
    links.push({ to: safe, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  };
  // An effect such as an echo draws the same words several times over.
  const seen = new Set<string>();
  const walk = (list: Op[], m: Mat) => {
    for (const o of list) {
      if (o.t === "group") {
        const inner = multiply(m, o.m), el = o.id ? byId.get(o.id) : undefined;
        if (el) { seen.clear(); addLink(el.link, inner, 0, 0, el.w, el.h); }
        if (o.opacity > 0) walk(o.ops, inner);
      } else if (o.t === "text" && o.text.trim()) {
        addLink(o.link, m, o.x, o.y - o.font.size, o.width, o.font.size * 1.25);
        const key = `${o.text}|${Math.round(o.x / o.font.size)}|${Math.round(o.y / o.font.size)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const a = o.angle ?? 0, c = Math.cos(a), s = Math.sin(a);
        const at = multiply(m, [c, s, -s, c, o.x, o.y]);
        // Word by word, so a selection lands on the word that is drawn there.
        // An RTL run is pure one-direction, so its visual layout is the logical
        // string mirrored: place each word at width − before − wordWidth.
        for (const w of o.text.matchAll(/\S+\s*/g)) {
          const before = w.index ? measure(o.text.slice(0, w.index), o.font, o.spacing).width : 0;
          const wWidth = measure(w[0], o.font, o.spacing).width;
          const dx = o.rtl ? o.width - before - wWidth : before;
          words.push({ text: w[0], m: multiply(at, [1, 0, 0, 1, dx, 0]), size: o.font.size, width: wWidth, rtl: o.rtl });
        }
      }
    }
  };
  walk(ops, [1, 0, 0, 1, 0, 0]);
  return { words, links };
}

/** One-byte codes for whatever characters the design uses, 255 to a font. */
class Codes {
  #at = new Map<string, number>();
  readonly fonts: string[][] = [];
  get(g: string): { font: number; code: number } {
    let i = this.#at.get(g);
    if (i === undefined) {
      i = this.#at.size;
      this.#at.set(g, i);
      const f = Math.floor(i / 255);
      (this.fonts[f] ??= []).push(g);
    }
    return { font: Math.floor(i / 255), code: (i % 255) + 1 };
  }
}

function toUnicode(chars: string[]): string {
  const rows = chars.map((g, i) => `<${(i + 1).toString(16).padStart(2, "0")}> <${hex16(g)}>`);
  const blocks: string[] = [];
  for (let i = 0; i < rows.length; i += 100) blocks.push(`${Math.min(100, rows.length - i)} beginbfchar\n${rows.slice(i, i + 100).join("\n")}\nendbfchar`);
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n${blocks.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}

/**
 * Anything flush with the edge of the page is stretched over the bleed, so a
 * cut that lands a hair outside the line does not show a sliver of paper.
 */
export function withBleed(ops: Op[], page: Page, w: number, h: number, bleed: number): Op[] {
  const byId = new Map(page.elements.map((e) => [e.id, e]));
  return ops.map((o, i) => {
    if (i === 0 && o.t === "rect") return { ...o, x: -bleed, y: -bleed, w: w + bleed * 2, h: h + bleed * 2 };
    const el = o.t === "group" && o.id ? byId.get(o.id) : undefined;
    if (!el || o.t !== "group" || el.rotation % 360 || !["shape", "image", "frame", "video"].includes(el.kind)) return o;
    const near = 1.5;
    const x0 = el.x <= near && el.x > -bleed ? -bleed : el.x, y0 = el.y <= near && el.y > -bleed ? -bleed : el.y;
    const r = el.x + el.w, b = el.y + el.h;
    const x1 = r >= w - near && r < w + bleed ? w + bleed : r, y1 = b >= h - near && b < h + bleed ? h + bleed : b;
    if (x0 === el.x && y0 === el.y && x1 === r && y1 === b) return o;
    const sx = (x1 - x0) / el.w, sy = (y1 - y0) / el.h;
    return { ...o, m: multiply([sx, 0, 0, sy, x0 - el.x * sx, y0 - el.y * sy], o.m) };
  });
}

function cropMarks(x0: number, y0: number, x1: number, y1: number, gap: number, cmyk: boolean): string {
  const far = gap + MARK - 4, seg = (a: number, b: number, c: number, d: number) => `${n(a)} ${n(b)} m ${n(c)} ${n(d)} l S`;
  const lines: string[] = [];
  for (const [x, dir] of [[x0, -1], [x1, 1]] as const) for (const y of [y0, y1]) lines.push(seg(x + dir * gap, y, x + dir * far, y));
  for (const [y, dir] of [[y0, -1], [y1, 1]] as const) for (const x of [x0, x1]) lines.push(seg(x, y + dir * gap, x, y + dir * far));
  return `q 0.25 w ${cmyk ? "1 1 1 1 K" : "0 G"}\n${lines.join("\n")}\nQ\n`;
}

export interface PdfOptions {
  /** pictures are drawn at this many times the design's size */
  scale?: number;
  /** bleed and crop marks */
  print?: boolean;
  cmyk?: boolean;
  quality?: number;
  signal?: AbortSignal;
  onProgress?: (done: number) => void;
}

export async function makePdf(doc: DesignDoc, pages: Page[], o: PdfOptions = {}): Promise<Blob> {
  const parts: BlobPart[] = [], offsets: number[] = [];
  let at = 0;
  const put = (p: string | Uint8Array<ArrayBuffer> | Blob) => {
    const bytes = typeof p === "string" ? new TextEncoder().encode(p) : p;
    parts.push(bytes);
    at += bytes instanceof Blob ? bytes.size : bytes.length;
  };
  let count = 0;
  const reserve = () => ++count;
  const object = (id: number, body: string, stream?: string | Uint8Array<ArrayBuffer> | Blob) => {
    offsets[id] = at;
    if (stream === undefined) { put(`${id} 0 obj\n${body}\nendobj\n`); return; }
    const data = typeof stream === "string" ? new TextEncoder().encode(stream) : stream;
    put(`${id} 0 obj\n${body.replace(/>>$/, `/Length ${data instanceof Blob ? data.size : data.length} >>`)}\nstream\n`);
    put(data);
    put("\nendstream\nendobj\n");
  };

  const dpi = printDpi(doc), k = PT / dpi;
  const bleed = o.print ? (BLEED_MM / 25.4) * dpi : 0;
  const margin = o.print ? bleed * k + MARK : 0;
  const W = doc.width * k + margin * 2, H = doc.height * k + margin * 2;
  const full = { w: doc.width + bleed * 2, h: doc.height + bleed * 2 };
  // Print wants 300 dots to the inch; past about 6000 px a side the file only grows.
  const wanted = o.print ? Math.max(300 / dpi, 1) : dpi >= 300 ? 1 : (o.scale ?? 2);
  const scale = Math.min(wanted, 6000 / Math.max(full.w, full.h), Math.sqrt(40e6 / (full.w * full.h)));
  const px = { w: Math.max(1, Math.round(full.w * scale)), h: Math.max(1, Math.round(full.h * scale)) };

  put(new Uint8Array([...new TextEncoder().encode("%PDF-1.7\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 10]));
  const catalog = reserve(), tree = reserve(), info = reserve();
  const pageIds = pages.map(() => reserve());
  const codes = new Codes(), fontIds: number[] = [];
  const fontId = (f: number) => (fontIds[f] ??= reserve());

  const drawn = inOrder(async (i) => {
    const page = pages[i];
    if (!page) return null;
    const plain = pageOps(page, doc, { measure });
    const ops = bleed ? withBleed(plain, page, doc.width, doc.height, bleed) : plain;
    const { job, onPage } = await jobFor(ops, {
      width: px.w, height: px.h, m: [px.w / full.w, 0, 0, px.h / full.h, (bleed * px.w) / full.w, (bleed * px.h) / full.h], matte: "#ffffff",
    });
    const task = o.cmyk ? { kind: "cmyk" as const, job } : { kind: "file" as const, job, type: "image/jpeg" as const, quality: o.quality ?? 0.92 };
    return { task, onPage, info: { i, plain } };
  }, o.signal);

  for await (const { result, info: { i, plain } } of drawn) {
    const image = reserve(), content = reserve(), annots: number[] = [];
    object(image, `<< /Type /XObject /Subtype /Image /Width ${px.w} /Height ${px.h} /BitsPerComponent 8 /ColorSpace /${o.cmyk ? "DeviceCMYK" : "DeviceRGB"} /Filter /${o.cmyk ? "FlateDecode" : "DCTDecode"} >>`, result as Blob | Uint8Array<ArrayBuffer>);
    const bx = margin - bleed * k, by = margin - bleed * k, bw = full.w * k, bh = full.h * k;
    let s = `q ${n(bw)} 0 0 ${n(bh)} ${n(bx)} ${n(by)} cm /P Do Q\n`;
    if (o.print) s += cropMarks(margin, margin, W - margin, H - margin, bleed * k + 2, !!o.cmyk);
    const used = new Set<number>();
    // A press checks that every font is embedded, so a print file has no text layer.
    if (!o.print) {
      const { words, links } = readable(plain, pages[i].elements);
      const toPdf: Mat = [k, 0, 0, -k, margin, H - margin];
      s += "BT 3 Tr\n";
      for (const w of words) {
        // The visible text is the page raster (already correct for every script);
        // this invisible layer (3 Tr) exists only for search, copy and selection.
        // ponytail: no contextual shaping — invisible glyphs need none. RTL places
        // each glyph at its visual x from the right, keeping logical stream order
        // so copy/search read correctly.
        const gs = graphemes(w.text), advance = w.width / gs.length;
        const zoom = (advance / (w.size * 0.5)) * 100;
        if (!(zoom > 0) || !Number.isFinite(zoom)) continue;
        const emit = (bytes: string, font: number, x: number) => {
          const m = multiply(multiply(toPdf, w.m), [1, 0, 0, -1, x, 0]); // text space y up, page y down
          used.add(font); fontId(font);
          s += `/F${font} ${n(w.size)} Tf ${n(zoom)} Tz ${[m[0], m[1], m[2], m[3]].map((v) => +v.toFixed(5)).join(" ")} ${n(m[4])} ${n(m[5])} Tm <${bytes}> Tj\n`;
        };
        if (w.rtl) {
          // one glyph per Tj so each sits at its mirrored x; stream order stays logical
          for (let a = 0; a < gs.length; a++) { const c = codes.get(gs[a]); emit(c.code.toString(16).padStart(2, "0"), c.font, w.width - (a + 1) * advance); }
        } else {
          for (let a = 0; a < gs.length;) {
            const font = codes.get(gs[a]).font;
            let b = a, bytes = "";
            while (b < gs.length) { const c = codes.get(gs[b]); if (c.font !== font) break; bytes += c.code.toString(16).padStart(2, "0"); b++; }
            emit(bytes, font, a * advance);
            a = b;
          }
        }
      }
      s += "ET\n";
      for (const l of links) {
        const id = reserve(), target = /^page:(\d+)$/.exec(l.to);
        const rect = [l.box[0] * k, H - l.box[3] * k, l.box[2] * k, H - l.box[1] * k].map(n).join(" ");
        if (target) {
          const p = pageIds[Number(target[1]) - 1];
          if (!p) { object(id, "null"); continue; }
          object(id, `<< /Type /Annot /Subtype /Link /Rect [${rect}] /Border [0 0 0] /Dest [${p} 0 R /Fit] >>`);
        } else object(id, `<< /Type /Annot /Subtype /Link /Rect [${rect}] /Border [0 0 0] /A << /S /URI /URI ${literal(encodeURI(decodeSafe(l.to)))} >> >>`);
        annots.push(id);
      }
    }
    object(content, "<< >>", s);
    const box = (inset: number) => `[${n(inset)} ${n(inset)} ${n(W - inset)} ${n(H - inset)}]`;
    object(pageIds[i], `<< /Type /Page /Parent ${tree} 0 R /MediaBox ${box(0)}${o.print ? ` /BleedBox ${box(margin - bleed * k)} /TrimBox ${box(margin)}` : ""} /Contents ${content} 0 R /Resources << /XObject << /P ${image} 0 R >>${used.size ? ` /Font << ${[...used].map((f) => `/F${f} ${fontId(f)} 0 R`).join(" ")} >>` : ""} >>${annots.length ? ` /Annots [${annots.map((a) => `${a} 0 R`).join(" ")}]` : ""} >>`);
    o.onProgress?.((i + 1) / pages.length);
  }

  codes.fonts.forEach((chars, f) => {
    if (!fontIds[f]) return;
    const map = reserve();
    object(map, "<< >>", toUnicode(chars));
    object(fontIds[f], `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /FirstChar 1 /LastChar ${chars.length} /Widths [${chars.map(() => 500).join(" ")}] /ToUnicode ${map} 0 R >>`);
  });
  object(tree, `<< /Type /Pages /Kids [${pageIds.map((p) => `${p} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  object(catalog, `<< /Type /Catalog /Pages ${tree} 0 R /ViewerPreferences << /DisplayDocTitle true >> >>`);
  object(info, `<< /Title <FEFF${hex16(doc.title || "Design")}> /Producer (Open Canva) >>`);
  const table = at;
  put(`xref\n0 ${count + 1}\n0000000000 65535 f \n${Array.from({ length: count }, (_, i) => `${String(offsets[i + 1] ?? 0).padStart(10, "0")} 00000 ${offsets[i + 1] === undefined ? "f" : "n"} \n`).join("")}`);
  put(`trailer\n<< /Size ${count + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

/** Avoids escaping an address that is already escaped. */
function decodeSafe(u: string): string { try { return decodeURI(u); } catch { return u; } }
