import type { AnyElement, DesignDoc, Gradient, LineElement, Page, ShapeKind, TextElement, TextSpan } from "@open-canva/core";
import {
  formatGradient, makeDoc, makeImage, makeLineBetween, makePage, makeShape, makeTable, makeText, makeVector, TEXT_EFFECTS, normalizeSpans, sanitizeDoc, toHex, uid, withAlpha,
} from "@open-canva/core";
import { blobToDataUrl } from "./fonts.ts";
import { unzip } from "./zip.ts";

/**
 * Opens a PowerPoint file as a design. Text, shapes, lines, tables and pictures
 * become ordinary elements. Anything this cannot read is left out and named in
 * `notes`, so nobody has to find out by comparing slides.
 */
type El = Element;
const kids = (n: El | null | undefined, name?: string): El[] => (n ? [...n.children].filter((c) => !name || c.localName === name) : []);
const kid = (n: El | null | undefined, ...path: string[]): El | undefined => {
  let at: El | undefined = n ?? undefined;
  for (const p of path) at = kids(at, p)[0];
  return at;
};
const num = (n: El | null | undefined, a: string, otherwise = 0) => {
  const v = Number(n?.getAttribute(a) ?? NaN);
  return Number.isFinite(v) ? v : otherwise;
};
const on = (v: string | null | undefined) => v === "1" || v === "true";
const rid = (n: El | undefined, a: string) => n?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", a) ?? null;

type M = [number, number, number, number, number, number];
/** A slide-space box: what a group did to its children is already worked in. */
interface Box { x: number; y: number; w: number; h: number; rotation: number; flipX: boolean; flipY: boolean }
interface Part { path: string; xml: El; rels: Map<string, { target: string; type: string; external: boolean }> }
interface Run { size?: number; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string; font?: string; spacing?: number; caps?: boolean; link?: string; /** Outline width in points, when the letters are only outlined. */ rim?: number }
interface Para { align?: string; bullet?: "bullet" | "number" | "none"; line?: number }

const SHAPES: Record<string, ShapeKind> = {
  rect: "rect", roundRect: "rounded", ellipse: "circle", triangle: "triangle", rtTriangle: "triangle", pentagon: "pentagon", homePlate: "pentagon", hexagon: "hexagon",
  octagon: "octagon", diamond: "diamond", flowChartDecision: "diamond", star5: "star5", star6: "star6", star8: "star8", rightArrow: "arrow-right", leftArrow: "arrow-left",
  upArrow: "arrow-up", downArrow: "arrow-down", leftRightArrow: "arrow-both", heart: "heart", mathPlus: "cross", plus: "cross", parallelogram: "parallelogram", trapezoid: "trapezoid",
  wedgeRectCallout: "speech", wedgeRoundRectCallout: "speech", round2SameRect: "rounded", flowChartProcess: "rect", flowChartTerminator: "rounded", flowChartConnector: "circle",
};

class Deck {
  readonly notes = new Set<string>();
  readonly parts = new Map<string, Part | null>();
  readonly pictures = new Map<string, Promise<{ src: string; w: number; h: number } | null>>();
  constructor(readonly files: Map<string, () => Promise<Uint8Array<ArrayBuffer>>>) {}

  async part(path: string): Promise<Part | null> {
    const had = this.parts.get(path);
    if (had !== undefined) return had;
    const read = this.files.get(path);
    let out: Part | null = null;
    if (read) {
      const parse = (b: Uint8Array) => new DOMParser().parseFromString(new TextDecoder().decode(b), "application/xml").documentElement;
      const slash = path.lastIndexOf("/"), dir = path.slice(0, slash + 1);
      const rels: Part["rels"] = new Map();
      const relFile = this.files.get(`${dir}_rels/${path.slice(slash + 1)}.rels`);
      if (relFile) for (const r of kids(parse(await relFile()), "Relationship")) {
        const target = r.getAttribute("Target") ?? "", external = r.getAttribute("TargetMode") === "External";
        rels.set(r.getAttribute("Id") ?? "", { target: external ? target : resolve(dir, target), type: (r.getAttribute("Type") ?? "").split("/").pop() ?? "", external });
      }
      out = { path, xml: parse(await read()), rels };
    }
    this.parts.set(path, out);
    return out;
  }
  async related(part: Part, type: string): Promise<Part | null> {
    for (const r of part.rels.values()) if (r.type === type && !r.external) return this.part(r.target);
    return null;
  }
  picture(part: Part, id: string | null) {
    const target = id ? part.rels.get(id) : undefined;
    if (!target || target.external) return Promise.resolve(null);
    let p = this.pictures.get(target.target);
    if (!p) this.pictures.set(target.target, p = this.#load(target.target));
    return p;
  }
  async #load(path: string) {
    const ext = path.split(".").pop()?.toLowerCase() ?? "";
    const mime = ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml" } as Record<string, string>)[ext];
    const read = this.files.get(path);
    if (!mime || !read) { this.notes.add(`Pictures in the ${ext.toUpperCase() || "unknown"} format were left out, because browsers cannot open them.`); return null; }
    const blob = new Blob([await read()], { type: mime }), src = await blobToDataUrl(blob);
    const img = new Image();
    img.src = src;
    try { await img.decode(); } catch { this.notes.add("A damaged picture was left out."); return null; }
    return { src, w: img.naturalWidth || 300, h: img.naturalHeight || 300 };
  }
}

function resolve(dir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const out: string[] = [];
  for (const p of (dir + target).split("/")) { if (p === "..") out.pop(); else if (p && p !== ".") out.push(p); }
  return out.join("/");
}

/** Everything about one slide that its shapes look up as they are read. */
class SlideReader {
  readonly elements: AnyElement[] = [];
  readonly #scheme = new Map<string, string>();
  readonly #map = new Map<string, string>();
  readonly #fonts = { major: "Inter", minor: "Inter" };
  constructor(readonly deck: Deck, readonly part: Part, readonly layout: Part | null, readonly master: Part | null, theme: Part | null, readonly k: number, readonly pageOf: Map<string, number>) {
    const t = kid(theme?.xml, "themeElements");
    for (const c of kids(kid(t, "clrScheme"))) {
      const v = c.firstElementChild;
      this.#scheme.set(c.localName, `#${v?.getAttribute("lastClr") ?? v?.getAttribute("val") ?? "000000"}`);
    }
    for (const which of ["major", "minor"] as const) {
      const f = kid(t, "fontScheme", `${which}Font`, "latin")?.getAttribute("typeface");
      if (f) this.#fonts[which] = f;
    }
    const map = kid(part.xml, "clrMapOvr", "overrideClrMapping") ?? kid(layout?.xml, "clrMapOvr", "overrideClrMapping") ?? kid(master?.xml, "clrMap");
    for (const a of map ? [...map.attributes] : []) this.#map.set(a.localName, a.value);
  }

  color(holder: El | null | undefined, placeholder = "#000000"): string | undefined {
    const c = kids(holder).find((x) => /Clr$/.test(x.localName));
    if (!c) return undefined;
    const val = c.getAttribute("val") ?? "";
    let hex = c.localName === "srgbClr" ? `#${val}` : c.localName === "sysClr" ? `#${c.getAttribute("lastClr") ?? "000000"}`
      : c.localName === "schemeClr" ? (val === "phClr" ? placeholder : this.#scheme.get(this.#map.get(val) ?? val) ?? "#000000")
        : c.localName === "prstClr" ? named(val) : "#000000";
    let alpha = 1;
    for (const m of kids(c)) {
      const v = num(m, "val") / 100000;
      if (m.localName === "alpha") alpha = v;
      else if (["lumMod", "lumOff", "tint", "shade"].includes(m.localName)) hex = adjust(hex, m.localName, v);
    }
    return alpha < 1 ? withAlpha(hex, alpha) : hex;
  }
  /** A paint: undefined means "not said here", "none" means none. */
  fill(props: El | null | undefined, placeholder?: string): string | undefined {
    for (const f of kids(props)) {
      if (f.localName === "noFill") return "none";
      if (f.localName === "solidFill") return this.color(f, placeholder);
      if (f.localName === "pattFill") return this.color(kid(f, "fgClr"), placeholder);
      if (f.localName === "gradFill") {
        const stops = kids(kid(f, "gsLst"), "gs").map((s) => ({ at: num(s, "pos") / 100000, color: this.color(s, placeholder) ?? "#000000" })).sort((a, b) => a.at - b.at);
        if (stops.length < 2) return stops[0]?.color;
        const g: Gradient = { type: kid(f, "path") ? "radial" : "linear", angle: (Math.round(num(kid(f, "lin"), "ang") / 60000) + 90) % 360, stops };
        return formatGradient(g);
      }
    }
    return undefined;
  }
  font(name: string | null | undefined): string | undefined {
    if (!name) return undefined;
    return name.startsWith("+mj") ? this.#fonts.major : name.startsWith("+mn") ? this.#fonts.minor : name;
  }

  async background(): Promise<{ color: string; picture?: AnyElement }> {
    for (const p of [this.part, this.layout, this.master]) {
      const bg = kid(p?.xml, "cSld", "bg");
      if (!bg || !p) continue;
      const pr = kid(bg, "bgPr"), ref = kid(bg, "bgRef");
      const blip = kid(pr, "blipFill", "blip");
      if (blip) {
        const pic = await this.deck.picture(p, rid(blip, "embed"));
        if (pic) {
          const { w, h } = this.size;
          const el = makeImage(pic.src, w / 2, h / 2, w, h);
          el.locked = true; el.name = "Background";
          return { color: "#ffffff", picture: el };
        }
      }
      const c = pr ? this.fill(pr) : this.color(ref);
      if (c && c !== "none") return { color: c };
    }
    return { color: "#ffffff" };
  }
  size = { w: 1920, h: 1080 };

  async tree(root: El | undefined, m: M, inherited: { rotation: number; flipX: boolean; flipY: boolean }, from: Part) {
    for (const n of kids(root)) {
      if (on(kid(n, `nv${n.localName === "sp" ? "Sp" : n.localName === "pic" ? "Pic" : n.localName === "cxnSp" ? "CxnSp" : n.localName === "grpSp" ? "GrpSp" : "GraphicFrame"}Pr`, "cNvPr")?.getAttribute("hidden"))) continue;
      if (n.localName === "grpSp") {
        const x = kid(n, "grpSpPr", "xfrm"), off = kid(x, "off"), ext = kid(x, "ext"), cOff = kid(x, "chOff"), cExt = kid(x, "chExt");
        if (!x) { await this.tree(n, m, inherited, from); continue; }
        const sx = num(ext, "cx") / (num(cExt, "cx") || num(ext, "cx") || 1), sy = num(ext, "cy") / (num(cExt, "cy") || num(ext, "cy") || 1);
        const inner: M = [sx, 0, 0, sy, num(off, "x") - num(cOff, "x") * sx, num(off, "y") - num(cOff, "y") * sy];
        const rot = num(x, "rot") / 60000, fx = on(x.getAttribute("flipH")), fy = on(x.getAttribute("flipV"));
        const cx = num(off, "x") + num(ext, "cx") / 2, cy = num(off, "y") + num(ext, "cy") / 2;
        const turn = around(cx, cy, rot, fx, fy);
        await this.tree(n, matMul(matMul(m, turn), inner), { rotation: inherited.rotation + rot, flipX: inherited.flipX !== fx, flipY: inherited.flipY !== fy }, from);
      } else if (n.localName === "AlternateContent") {
        await this.tree(kid(n, "Fallback") ?? kid(n, "Choice"), m, inherited, from);
      } else if (n.localName === "sp") await this.shape(n, m, inherited, from);
      else if (n.localName === "cxnSp") this.line(n, this.box(kid(n, "spPr", "xfrm"), m, inherited));
      else if (n.localName === "pic") await this.pic(n, m, inherited, from);
      else if (n.localName === "graphicFrame") this.table(n, m, inherited);
    }
  }

  box(x: El | undefined, m: M, inh: { rotation: number; flipX: boolean; flipY: boolean }): Box | null {
    if (!x) return null;
    const off = kid(x, "off"), ext = kid(x, "ext");
    const w0 = num(ext, "cx"), h0 = num(ext, "cy"), cx = num(off, "x") + w0 / 2, cy = num(off, "y") + h0 / 2;
    const w = w0 * Math.hypot(m[0], m[1]) * this.k, h = h0 * Math.hypot(m[2], m[3]) * this.k;
    const px = (m[0] * cx + m[2] * cy + m[4]) * this.k, py = (m[1] * cx + m[3] * cy + m[5]) * this.k;
    return {
      x: px - w / 2, y: py - h / 2, w, h, rotation: (inh.rotation + num(x, "rot") / 60000) % 360,
      flipX: on(x.getAttribute("flipH")) !== inh.flipX, flipY: on(x.getAttribute("flipV")) !== inh.flipY,
    };
  }

  /** The same placeholder on the layout and on the master. */
  parents(n: El): El[] {
    const ph = kid(n, "nvSpPr", "nvPr", "ph") ?? kid(n, "nvPicPr", "nvPr", "ph");
    if (!ph) return [];
    const type = ph.getAttribute("type") ?? "body", idx = ph.getAttribute("idx");
    const of = (p: Part | null, byIdx: boolean) => {
      const all = kids(kid(p?.xml, "cSld", "spTree"), "sp").map((s) => ({ s, ph: kid(s, "nvSpPr", "nvPr", "ph") })).filter((x) => x.ph);
      const same = (t: string) => t === "ctrTitle" ? "title" : t === "subTitle" || t === "obj" ? "body" : t;
      return (byIdx && idx ? all.find((x) => x.ph!.getAttribute("idx") === idx)?.s : undefined)
        ?? all.find((x) => (x.ph!.getAttribute("type") ?? "body") === type)?.s
        ?? all.find((x) => same(x.ph!.getAttribute("type") ?? "body") === same(type))?.s;
    };
    return [of(this.layout, true), of(this.master, false)].filter((x): x is El => !!x);
  }

  async shape(n: El, m: M, inh: Parameters<SlideReader["box"]>[2], from: Part) {
    const ph = kid(n, "nvSpPr", "nvPr", "ph");
    // Placeholders on a layout are prompts ("Click to add title"), not content.
    if (ph && from !== this.part) return;
    if (ph && ["dt", "ftr", "sldNum"].includes(ph.getAttribute("type") ?? "")) return;
    const chain = [n, ...this.parents(n)];
    const pr = kid(n, "spPr");
    const xfrm = chain.map((c) => kid(c, "spPr", "xfrm")).find(Boolean);
    const b = this.box(xfrm, m, inh);
    if (!b || (b.w < 0.5 && b.h < 0.5)) return;
    const name = kid(n, "nvSpPr", "cNvPr")?.getAttribute("name") ?? undefined;
    const preset = kid(pr, "prstGeom")?.getAttribute("prst") ?? undefined;
    if (preset === "line" || preset?.endsWith("Connector1")) return this.line(n, b);

    const style = kid(n, "style");
    const refFill = kid(style, "fillRef"), refLine = kid(style, "lnRef");
    const fill = chain.map((c) => this.fill(kid(c, "spPr"))).find((f) => f !== undefined) ?? (num(refFill, "idx") ? this.color(refFill) : undefined) ?? "none";
    const ln = chain.map((c) => kid(c, "spPr", "ln")).find(Boolean);
    const stroke = this.fill(ln) ?? (num(refLine, "idx") ? this.color(refLine) : undefined) ?? "none";
    const strokeWidth = stroke === "none" ? 0 : num(ln, "w", 9525) * this.k;
    const blip = kid(pr, "blipFill", "blip");
    if (blip) {
      const pic = await this.deck.picture(from, rid(blip, "embed"));
      if (pic) this.elements.push({ ...makeImage(pic.src, b.x + b.w / 2, b.y + b.h / 2, b.w, b.h), ...b, name });
    }
    const drawn = !blip && (fill !== "none" || strokeWidth > 0);
    const text = this.text(n, chain, b, ph?.getAttribute("type") ?? (ph ? "body" : null), style);
    const boxy = !preset || preset === "rect" || preset === "roundRect";
    const custom = kid(pr, "custGeom");
    const radius = preset === "roundRect" ? Math.min(b.w, b.h) * (adj(pr, 16667) / 100000) : 0;

    // A filled text box is one element here, so it still moves as one.
    if (text && drawn && boxy && !custom && !strokeWidth) { text.fill = fill; text.cornerRadius = radius; if (name) text.name = name; this.elements.push(text); return; }
    if (drawn && custom) this.custom(custom, b, fill, stroke, strokeWidth, name);
    else if (drawn) {
      const kind = SHAPES[preset ?? "rect"];
      if (!kind) this.deck.notes.add("Some unusual PowerPoint shapes were replaced with plain rectangles.");
      const s = makeShape(kind ?? "rect", 0, 0);
      this.elements.push({ ...s, ...b, name, fill, stroke: stroke === "none" ? "#000000" : stroke.startsWith("#") || stroke.startsWith("rgb") ? stroke : "#000000", strokeWidth, strokeStyle: dash(ln), cornerRadius: radius || (kind === "rounded" ? s.cornerRadius : 0) });
    }
    if (text) { if (name && !drawn) text.name = name; this.elements.push(text); }
  }

  custom(geo: El, b: Box, fill: string, stroke: string, strokeWidth: number, name?: string) {
    const paths = [];
    let vw = b.w, vh = b.h;
    for (const p of kids(kid(geo, "pathLst"), "path")) {
      const w = num(p, "w") || b.w / this.k, h = num(p, "h") || b.h / this.k, sx = b.w / w, sy = b.h / h;
      let d = "", last = [0, 0], odd = false;
      const at = (q: El) => {
        const x = Number(q.getAttribute("x")), y = Number(q.getAttribute("y"));
        if (!Number.isFinite(x) || !Number.isFinite(y)) odd = true;
        return (last = [x * sx, y * sy]).map((v) => +v.toFixed(2)).join(" ");
      };
      for (const c of kids(p)) {
        const pts = kids(c, "pt");
        if (c.localName === "moveTo") d += `M${at(pts[0])}`;
        else if (c.localName === "lnTo") d += `L${at(pts[0])}`;
        else if (c.localName === "cubicBezTo") d += `C${pts.map(at).join(" ")}`;
        else if (c.localName === "quadBezTo") d += `Q${pts.map(at).join(" ")}`;
        else if (c.localName === "close") d += "Z";
        else if (c.localName === "arcTo") {
          const rx = num(c, "wR") * sx, ry = num(c, "hR") * sy, a = num(c, "stAng") / 60000 * Math.PI / 180, s = num(c, "swAng") / 60000 * Math.PI / 180;
          const x = last[0] - rx * Math.cos(a) + rx * Math.cos(a + s), y = last[1] - ry * Math.sin(a) + ry * Math.sin(a + s);
          d += `A${rx} ${ry} 0 ${Math.abs(s) > Math.PI ? 1 : 0} ${s > 0 ? 1 : 0} ${x.toFixed(2)} ${y.toFixed(2)}`;
          last = [x, y];
        }
      }
      if (odd || !d) { this.deck.notes.add("A free-form shape drawn with formulas was left out."); continue; }
      const none = p.getAttribute("fill") === "none";
      paths.push({ d, fill: none ? "none" : fill, stroke: stroke === "none" || p.getAttribute("stroke") === "0" ? undefined : stroke, strokeWidth });
    }
    if (!paths.length) return;
    vw = Math.max(1, vw); vh = Math.max(1, vh);
    this.elements.push({ ...makeVector(paths, vw, vh, 0, 0, b.w, b.h), ...b, name });
  }

  line(n: El, b: Box | null) {
    if (!b) return;
    const ln = kid(n, "spPr", "ln"), ref = kid(n, "style", "lnRef");
    const color = this.fill(ln) ?? this.color(ref) ?? "#000000";
    if (color === "none") return;
    const width = Math.max(1, num(ln, "w", 9525) * this.k);
    const [x0, x1] = b.flipX ? [b.x + b.w, b.x] : [b.x, b.x + b.w], [y0, y1] = b.flipY ? [b.y + b.h, b.y] : [b.y, b.y + b.h];
    const preset = kid(n, "spPr", "prstGeom")?.getAttribute("prst") ?? "line";
    const cap = (e: El | undefined): LineElement["startCap"] => ({ none: "none", oval: "dot", diamond: "diamond" } as Record<string, LineElement["startCap"]>)[e?.getAttribute("type") ?? "none"] ?? "arrow";
    const l = makeLineBetween(x0, y0, x1, y1, width);
    if (preset.startsWith("bent") || preset.startsWith("curved")) Object.assign(l, { x: b.x, y: b.y, w: b.w, h: b.h, rotation: 0, flipX: b.flipX, flipY: b.flipY, lineType: preset.startsWith("bent") ? "elbow" : "curved" });
    l.rotation += b.rotation;
    this.elements.push({ ...l, stroke: color, strokeStyle: dash(ln), startCap: cap(kid(ln, "headEnd")), endCap: cap(kid(ln, "tailEnd")) });
  }

  async pic(n: El, m: M, inh: Parameters<SlideReader["box"]>[2], from: Part) {
    const xfrm = [n, ...this.parents(n)].map((c) => kid(c, "spPr", "xfrm")).find(Boolean);
    const b = this.box(xfrm, m, inh);
    const fillPart = kid(n, "blipFill"), blip = kid(fillPart, "blip");
    if (kid(n, "nvPicPr", "nvPr", "videoFile")) this.deck.notes.add("Videos were brought in as still pictures.");
    const pic = b && await this.deck.picture(from, rid(blip, "embed"));
    if (!b || !pic) return;
    const r = kid(fillPart, "srcRect"), side = (a: string) => Math.min(0.99, Math.max(0, num(r, a) / 100000));
    const crop = { x: side("l"), y: side("t"), w: Math.max(0.01, 1 - side("l") - side("r")), h: Math.max(0.01, 1 - side("t") - side("b")) };
    const el = makeImage(pic.src, 0, 0, b.w, b.h);
    const preset = kid(n, "spPr", "prstGeom")?.getAttribute("prst");
    Object.assign(el, b, {
      fit: "fill", name: kid(n, "nvPicPr", "cNvPr")?.getAttribute("name") ?? undefined,
      cornerRadius: preset === "ellipse" ? Math.min(b.w, b.h) / 2 : preset === "roundRect" ? Math.min(b.w, b.h) * (adj(kid(n, "spPr"), 16667) / 100000) : 0,
      opacity: num(kid(blip, "alphaModFix"), "amt", 100000) / 100000,
    });
    if (crop.w < 1 || crop.h < 1) el.crop = crop;
    this.elements.push(el);
  }

  table(n: El, m: M, inh: Parameters<SlideReader["box"]>[2]) {
    const b = this.box(kid(n, "xfrm"), m, inh), data = kid(n, "graphic", "graphicData"), t = kid(data, "tbl");
    if (!b) return;
    if (!t) { this.deck.notes.add(/chart/.test(data?.getAttribute("uri") ?? "") ? "PowerPoint charts were left out; add them again from Elements." : "Diagrams and embedded objects were left out."); return; }
    const cols = kids(kid(t, "tblGrid"), "gridCol").map((c) => num(c, "w")), rows = kids(t, "tr");
    if (!cols.length || !rows.length) return;
    const total = cols.reduce((a, v) => a + v, 0) || 1, heights = rows.map((r) => num(r, "h")), tall = heights.reduce((a, v) => a + v, 0) || 1;
    const el = makeTable(rows.length, cols.length, 0, 0, b.w, b.h);
    Object.assign(el, b, { h: tall * this.k, w: total * this.k, cols: cols.map((c) => c / total), rows: heights.map((h) => h / tall), headerRow: on(kid(t, "tblPr")?.getAttribute("firstRow")) });
    let size = 0;
    el.cells = rows.map((r) => cols.map((_, i) => {
      const tc = kids(r, "tc")[i], body = kid(tc, "txBody");
      const paras = kids(body, "p"), first = kid(paras[0], "r", "rPr");
      size ||= num(first, "sz");
      const fill = this.fill(kid(tc, "tcPr")), algn = kid(paras[0], "pPr")?.getAttribute("algn");
      return {
        text: paras.map((p) => kids(p).map((x) => (x.localName === "br" ? "\n" : kid(x, "t")?.textContent ?? "")).join("")).join("\n"),
        ...(fill && fill !== "none" ? { fill } : {}), ...(this.fill(first) ? { color: this.fill(first) } : {}),
        ...(first?.hasAttribute("b") ? { bold: on(first.getAttribute("b")) } : {}), ...(on(first?.getAttribute("i")) ? { italic: true } : {}),
        ...(algn === "ctr" ? { align: "center" as const } : algn === "r" ? { align: "right" as const } : {}),
      };
    }));
    el.fontSize = ((size || 1800) / 100) * 12700 * this.k;
    this.elements.push(el);
  }

  run(p: El | undefined, from: Part): Run {
    if (!p) return {};
    const out: Run = {}, get = (a: string) => p.getAttribute(a);
    if (get("sz")) out.size = Number(get("sz")) / 100;
    if (get("b")) out.bold = on(get("b"));
    if (get("i")) out.italic = on(get("i"));
    if (get("u")) out.underline = get("u") !== "none";
    if (get("strike")) out.strike = get("strike") !== "noStrike";
    if (get("spc")) out.spacing = Number(get("spc")) / 100;
    if (get("cap")) out.caps = get("cap") === "all";
    const c = this.fill(p);
    if (c && c !== "none") out.color = c;
    // Letters with an outline and no fill are what we call hollow text.
    const edge = kid(p, "ln"), rim = c === "none" ? this.fill(edge) : undefined;
    if (rim && rim !== "none") { out.color = rim; out.rim = Number(edge?.getAttribute("w") ?? 9525) / 12700; }
    const f = this.font(kid(p, "latin")?.getAttribute("typeface"));
    if (f) out.font = f;
    const link = kid(p, "hlinkClick"), rel = link && from.rels.get(rid(link, "id") ?? "");
    if (rel?.external) out.link = rel.target;
    else if (rel && this.pageOf.has(rel.target)) out.link = `page:${this.pageOf.get(rel.target)}`;
    return out;
  }
  para(p: El | undefined): Para {
    if (!p) return {};
    const out: Para = {}, spc = kid(p, "lnSpc");
    if (p.getAttribute("algn")) out.align = p.getAttribute("algn")!;
    if (kid(p, "buNone")) out.bullet = "none"; else if (kid(p, "buAutoNum")) out.bullet = "number"; else if (kid(p, "buChar") || kid(p, "buBlip")) out.bullet = "bullet";
    if (kid(spc, "spcPct")) out.line = num(kid(spc, "spcPct"), "val") / 100000;
    else if (kid(spc, "spcPts")) out.line = -num(kid(spc, "spcPts"), "val") / 100;
    return out;
  }

  text(n: El, chain: El[], b: Box, ph: string | null, style: El | undefined): TextElement | null {
    const body = kid(n, "txBody"), paras = kids(body, "p");
    if (!paras.some((p) => p.textContent?.trim())) return null;
    const styles = kid(this.master?.xml, "txStyles");
    const tx = kid(styles, ph === "title" || ph === "ctrTitle" ? "titleStyle" : ph ? "bodyStyle" : "otherStyle");
    const levels = (l: number) => [tx, ...chain.slice().reverse().map((c) => kid(c, "txBody", "lstStyle"))].map((s) => kid(s, `lvl${l + 1}pPr`));
    const bodyPr = chain.map((c) => kid(c, "txBody", "bodyPr"));
    const attr = (a: string) => bodyPr.map((x) => x?.getAttribute(a)).find((v) => v != null) ?? null;
    const shrink = num(kid(bodyPr[0], "normAutofit"), "fontScale", 100000) / 100000;
    const refColor = this.color(kid(style, "fontRef"));

    let text = "";
    const pieces: { start: number; end: number; run: Run }[] = [], para: Para[] = [];
    for (const p of paras) {
      const pPr = kid(p, "pPr"), lv = levels(num(pPr, "lvl"));
      para.push(Object.assign({}, ...lv.map((x) => this.para(x)), this.para(pPr)) as Para);
      const base: Run = Object.assign({ size: 18, ...(refColor ? { color: refColor } : {}) }, ...lv.map((x) => this.run(kid(x, "defRPr"), this.part)));
      if (p !== paras[0]) text += "\n";
      for (const r of kids(p)) {
        if (r.localName === "br") { text += "\n"; continue; }
        const t = kid(r, "t")?.textContent;
        if (t == null) continue;
        const run = { ...base, ...this.run(kid(r, "rPr"), this.part) }, s = run.caps ? t.toUpperCase() : t;
        pieces.push({ start: text.length, end: text.length + s.length, run });
        text += s;
      }
    }
    if (!pieces.length) return null;
    const unit = 12700 * this.k * shrink;
    // The commonest look is the element's own; the rest become spans.
    const look = (r: Run) => ({
      color: r.color ?? this.#scheme.get(this.#map.get("tx1") ?? "dk1") ?? "#000000", fontFamily: r.font ?? this.#fonts.minor, fontSize: Math.max(1, Math.round((r.size ?? 18) * unit * 10) / 10),
      fontWeight: r.bold ? 700 : 400, italic: !!r.italic, underline: !!r.underline, strikethrough: !!r.strike,
    });
    const weight = new Map<string, number>();
    for (const p of pieces) { const key = JSON.stringify(look(p.run)); weight.set(key, (weight.get(key) ?? 0) + p.end - p.start); }
    const main = JSON.parse([...weight].sort((x, y) => y[1] - x[1])[0][0]) as ReturnType<typeof look>;
    const spans: TextSpan[] = [];
    for (const p of pieces) {
      const mine = look(p.run), diff = Object.fromEntries(Object.entries(mine).filter(([k, v]) => main[k as keyof typeof main] !== v));
      if (Object.keys(diff).length || p.run.link) spans.push({ start: p.start, end: p.end, ...diff, ...(p.run.link ? { link: p.run.link } : {}) });
    }
    const first = para[0], line = first.line === undefined ? 1.2 : first.line < 0 ? (-first.line * 12700 * this.k) / main.fontSize : first.line * 1.2;
    const el = makeText("body", 0, 0, main.fontFamily);
    // PowerPoint's four margins are ours as one: the box shrinks by the difference.
    const inset = (a: string, d: number) => (attr(a) === null ? d : Number(attr(a))) * this.k;
    const l = inset("lIns", 91440), r = inset("rIns", 91440), t = inset("tIns", 45720), bt = inset("bIns", 45720), pad = Math.min(l, r, t, bt);
    const plain = kids(kid(n, "spPr")).every((x) => x.localName === "xfrm" || x.localName === "prstGeom" || x.localName === "noFill" || (x.localName === "ln" && kid(x, "noFill")));
    const anchor = attr("anchor") ?? "t", turn = attr("vert") === "vert" ? 90 : attr("vert") === "vert270" ? -90 : 0;
    const box = plain ? { x: b.x + l - pad, y: b.y + t - pad, w: b.w - l - r + 2 * pad, h: b.h - t - bt + 2 * pad } : b;
    if (turn) Object.assign(box, { x: box.x + (box.w - box.h) / 2, y: box.y + (box.h - box.w) / 2, w: box.h, h: box.w });
    Object.assign(el, main, {
      text, x: box.x, y: box.y, w: Math.max(4, box.w), h: Math.max(4, box.h), rotation: b.rotation + turn, padding: pad,
      align: ({ ctr: "center", r: "right", just: "justify" } as Record<string, TextElement["align"]>)[first.align ?? "l"] ?? "left",
      vAlign: anchor === "ctr" ? "middle" : anchor === "b" ? "bottom" : "top",
      lineHeight: Math.min(4, Math.max(0.6, +line.toFixed(3))), letterSpacing: pieces[0].run.spacing ? +(pieces[0].run.spacing / (pieces[0].run.size ?? 18)).toFixed(4) : 0,
      listStyle: first.bullet && first.bullet !== "none" ? first.bullet : "none",
    });
    if (attr("wrap") === "none") { const grow = el.w * 0.25; el.w += grow; el.x -= el.align === "left" ? 0 : el.align === "right" ? grow : grow / 2; }
    if (spans.length) el.spans = normalizeSpans(spans, text.length);
    const rims = pieces.filter((p) => text.slice(p.start, p.end).trim());
    if (rims.length && rims.every((p) => p.run.rim)) {
      const thickness = ((rims[0].run.rim! * unit) / (main.fontSize / 12)) * 100;
      el.effect = { ...(TEXT_EFFECTS.hollow as Extract<TextElement["effect"], { type: "hollow" }>), thickness: Math.min(100, Math.max(1, Math.round(thickness))) };
    }
    return el;
  }
}

const adj = (pr: El | undefined, otherwise: number) => {
  const f = kid(pr, "prstGeom", "avLst", "gd")?.getAttribute("fmla")?.match(/^val (-?\d+)/);
  return f ? Math.min(50000, Math.max(0, Number(f[1]))) : otherwise;
};
const dash = (ln: El | undefined): "solid" | "dashed" | "dotted" => {
  const v = kid(ln, "prstDash")?.getAttribute("val") ?? "solid";
  return v === "solid" ? "solid" : /dot$/i.test(v) && !/dash/i.test(v) ? "dotted" : "dashed";
};
const matMul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
function around(cx: number, cy: number, deg: number, fx: boolean, fy: boolean): M {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), x = fx ? -1 : 1, y = fy ? -1 : 1;
  return matMul([1, 0, 0, 1, cx, cy], matMul([c * x, s * x, -s * y, c * y, 0, 0], [1, 0, 0, 1, -cx, -cy]));
}
function named(v: string): string {
  const c = document.createElement("canvas").getContext("2d")!;
  c.fillStyle = "#000000"; c.fillStyle = v.replace(/^dk/, "dark").replace(/^lt/, "light").replace(/^med/, "medium");
  return typeof c.fillStyle === "string" ? c.fillStyle : "#000000";
}
/** Office's lighter/darker variants of a theme colour, in HSL as it does it. */
function adjust(hex: string, how: string, v: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  if (how === "tint" || how === "shade") {
    const to = how === "tint" ? 1 : 0;
    return toHex({ r: (r * v + to * (1 - v)) * 255, g: (g * v + to * (1 - v)) * 255, b: (b * v + to * (1 - v)) * 255, a: 1 });
  }
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let l = (max + min) / 2, h = 0;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  l = Math.min(1, Math.max(0, how === "lumMod" ? l * v : l + v));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h % 2) - 1)), m = l - c / 2;
  const [p, q, t] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  return toHex({ r: (p + m) * 255, g: (q + m) * 255, b: (t + m) * 255, a: 1 });
}

export async function importPptx(file: Blob, title = "Imported presentation"): Promise<{ doc: DesignDoc; notes: string[] }> {
  let deck: Deck;
  try { deck = new Deck(await unzip(file)); } catch { throw new Error("This file could not be opened. It may be damaged, or not a .pptx file."); }
  const root = await deck.part("ppt/presentation.xml");
  if (!root) throw new Error("This is not a PowerPoint presentation. Older .ppt files need to be saved as .pptx first.");
  const sz = kid(root.xml, "sldSz"), cx = num(sz, "cx", 12192000), cy = num(sz, "cy", 6858000);
  const slides = kids(kid(root.xml, "sldIdLst"), "sldId").map((s) => root.rels.get(rid(s, "id") ?? "")?.target).filter((p): p is string => !!p);
  if (!slides.length) throw new Error("This presentation has no slides.");
  const k = 1920 / Math.max(cx, cy), width = Math.round(cx * k), height = Math.round(cy * k);
  const pageOf = new Map(slides.map((s, i) => [s, i + 1]));
  const pages: Page[] = [];
  for (const path of slides) {
    const part = await deck.part(path);
    if (!part) continue;
    const layout = await deck.related(part, "slideLayout"), master = layout && await deck.related(layout, "slideMaster"), theme = master && await deck.related(master, "theme");
    const reader = new SlideReader(deck, part, layout, master, theme, k, pageOf);
    reader.size = { w: width, h: height };
    const bg = await reader.background();
    if (bg.picture) reader.elements.push(bg.picture);
    const still = { rotation: 0, flipX: false, flipY: false }, unit: M = [1, 0, 0, 1, 0, 0];
    const showMaster = part.xml.getAttribute("showMasterSp") !== "0";
    if (showMaster && master && layout?.xml.getAttribute("showMasterSp") !== "0") await reader.tree(kid(master.xml, "cSld", "spTree"), unit, still, master);
    if (showMaster && layout) await reader.tree(kid(layout.xml, "cSld", "spTree"), unit, still, layout);
    await reader.tree(kid(part.xml, "cSld", "spTree"), unit, still, part);
    const page = makePage(bg.color);
    page.elements = reader.elements;
    const notes = await deck.related(part, "notesSlide");
    const said = kids(kid(notes?.xml, "cSld", "spTree"), "sp").find((s) => kid(s, "nvSpPr", "nvPr", "ph")?.getAttribute("type") === "body");
    const words = kids(kid(said, "txBody"), "p").map((p) => kids(p).map((r) => kid(r, "t")?.textContent ?? "").join("")).join("\n").trim();
    if (words) page.notes = words;
    if (part.xml.getAttribute("show") === "0") page.hidden = true;
    pages.push(page);
    // Pages are read one after another on purpose: a deck of photos is large.
    await new Promise((r) => setTimeout(r));
  }
  const doc: DesignDoc = { ...makeDoc("presentation"), id: uid("doc"), title, width, height, pages, preset: "Custom" };
  return { doc: sanitizeDoc(doc) ?? doc, notes: [...deck.notes] };
}
