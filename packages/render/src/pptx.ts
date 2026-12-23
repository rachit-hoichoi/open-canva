import type { AnyElement, DesignDoc, FrameElement, ImageElement, LineElement, Op, Page, ShapeElement, Stroke, TableElement, TextElement, VectorElement } from "@open-canva/core";
import {
  applyCase, cellFill, commonStyle, elementMatrix, elementOps, isGradient, isNeutral, paragraphOf, parseColor, parseGradient,
  placeImage, printDpi, runsIn, safeLink, textInset, toCubics,
} from "@open-canva/core";
import { loadBlob } from "./assets.ts";
import { jobFor } from "./job.ts";
import { measure } from "./measure.ts";
import { run } from "./pool.ts";
import { zip, type ZipEntry } from "./zip.ts";

/**
 * PowerPoint export. Text, shapes, lines, tables and plain pictures arrive as
 * things that can still be edited; whatever PowerPoint has no equivalent for
 * (charts, neon lettering, filtered photos) goes in as a picture of itself.
 */
const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
const HEAD = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TREE = `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;

// XML 1.0 forbids most control characters outright, escaped or not.
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const int = (v: number) => Math.round(Number.isFinite(v) ? v : 0);

function color(c: string): string {
  const p = parseColor(c) ?? { r: 0, g: 0, b: 0, a: 1 };
  const hex = [p.r, p.g, p.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  return `<a:srgbClr val="${hex}">${p.a < 1 ? `<a:alpha val="${int(p.a * 100000)}"/>` : ""}</a:srgbClr>`;
}
const clear = (c: string | undefined) => !c || c === "none" || (!isGradient(c) && (parseColor(c)?.a ?? 1) === 0);
function fillXml(c: string | undefined): string {
  if (clear(c)) return "<a:noFill/>";
  const g = isGradient(c) ? parseGradient(c!) : null;
  if (!g) return `<a:solidFill>${color(c!)}</a:solidFill>`;
  const stops = [...g.stops].sort((a, b) => a.at - b.at).map((s) => `<a:gs pos="${int(Math.min(1, Math.max(0, s.at)) * 100000)}">${color(s.color)}</a:gs>`).join("");
  // CSS counts from "up", PowerPoint from "right"; both go clockwise.
  const way = g.type === "linear" ? `<a:lin ang="${int(((((g.angle - 90) % 360) + 360) % 360) * 60000)}" scaled="0"/>`
    : `<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>`;
  return `<a:gradFill rotWithShape="1"><a:gsLst>${stops}</a:gsLst>${way}</a:gradFill>`;
}

/** Shapes PowerPoint has by name, with the same outline as ours. */
const PRESET: Partial<Record<ShapeElement["shape"], string>> = { rect: "rect", circle: "ellipse", diamond: "diamond", triangle: "triangle" };

class Slides {
  readonly files: ZipEntry[] = [];
  readonly kinds = new Set<string>();
  #media = new Map<string, string>();
  /** EMU per design unit */
  readonly u: number;
  constructor(readonly doc: DesignDoc) {
    // PowerPoint slides are 1 to 56 inches a side.
    const inch = 914400 / printDpi(doc), big = Math.max(doc.width, doc.height) * inch, small = Math.min(doc.width, doc.height) * inch;
    this.u = inch * Math.min(1, 51206400 / big) * Math.max(1, 914400 / small);
  }
  get pt() { return this.u / 12700; }

  async media(blob: Blob, key: string): Promise<string> {
    let name = this.#media.get(key);
    if (!name) {
      const ext = ({ "image/jpeg": "jpeg", "image/gif": "gif" } as Record<string, string>)[blob.type] ?? "png";
      name = `image${this.#media.size + 1}.${ext}`;
      this.#media.set(key, name);
      this.kinds.add(ext);
      this.files.push({ name: `ppt/media/${name}`, data: blob });
    }
    return name;
  }
}

class Slide {
  #id = 1;
  #rels: string[] = [];
  readonly shapes: string[] = [];
  constructor(readonly deck: Slides, readonly page: Page, readonly pageCount: number) {}

  rel(type: string, target: string, external = false): string {
    const line = `Type="${type}" Target="${esc(target)}"${external ? ` TargetMode="External"` : ""}`;
    const had = this.#rels.indexOf(line);
    return `rId${had >= 0 ? had + 1 : this.#rels.push(line)}`;
  }
  relsXml() {
    return `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${this.#rels.map((r, i) => `<Relationship Id="rId${i + 1}" ${r}/>`).join("")}</Relationships>`;
  }
  link(to: string | undefined): string {
    const safe = safeLink(to);
    if (!safe) return "";
    const page = /^page:(\d+)$/.exec(safe);
    if (page) {
      if (Number(page[1]) > this.pageCount) return "";
      return `<a:hlinkClick r:id="${this.rel(`${REL}/slide`, `slide${page[1]}.xml`)}" action="ppaction://hlinksldjump"/>`;
    }
    return `<a:hlinkClick r:id="${this.rel(`${REL}/hyperlink`, safe, true)}"/>`;
  }
  props(el: AnyElement, name: string) {
    const link = this.link(el.link);
    return `<p:cNvPr id="${++this.#id}" name="${esc(el.name || `${name} ${this.#id}`)}">${link}</p:cNvPr>`;
  }
  xfrm(el: Pick<AnyElement, "x" | "y" | "w" | "h" | "rotation" | "flipX" | "flipY">, tag = "a:xfrm") {
    const u = this.deck.u, rot = (((el.rotation % 360) + 360) % 360) * 60000;
    return `<${tag}${rot ? ` rot="${int(rot)}"` : ""}${el.flipX ? ` flipH="1"` : ""}${el.flipY ? ` flipV="1"` : ""}><a:off x="${int(el.x * u)}" y="${int(el.y * u)}"/><a:ext cx="${int(Math.max(0, el.w) * u)}" cy="${int(Math.max(0, el.h) * u)}"/></${tag}>`;
  }
  ln(s: Stroke | undefined, scale = 1): string {
    if (!s || !s.width) return "<a:ln><a:noFill/></a:ln>";
    const dash = !s.dash ? "" : `<a:prstDash val="${s.dash[0] <= 1 ? "sysDot" : "dash"}"/>`;
    return `<a:ln w="${int(s.width * scale * this.deck.u)}" cap="${s.cap === "round" || (s.dash?.[0] ?? 9) <= 1 ? "rnd" : "flat"}"><a:solidFill>${color(s.color)}</a:solidFill>${dash}${s.join === "round" ? "<a:round/>" : `<a:miter lim="800000"/>`}</a:ln>`;
  }

  /** Any outline, as free-form geometry over a w x h box. */
  geometry(d: string, w: number, h: number, filled: boolean): string {
    const u = this.deck.u, pt = ([x, y]: readonly [number, number]) => `<a:pt x="${int(x * u)}" y="${int(y * u)}"/>`;
    const cmds = toCubics(d).map((s) => s.c === "M" ? `<a:moveTo>${pt(s.p[0])}</a:moveTo>` : s.c === "L" ? `<a:lnTo>${pt(s.p[0])}</a:lnTo>`
      : s.c === "C" ? `<a:cubicBezTo>${s.p.map(pt).join("")}</a:cubicBezTo>` : "<a:close/>").join("");
    return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${int(Math.max(1 / u, w) * u)}" h="${int(Math.max(1 / u, h) * u)}"${filled ? "" : ` fill="none"`}>${cmds}</a:path></a:pathLst></a:custGeom>`;
  }

  add(el: AnyElement, name: string, geometry: string, fill: string, line: string, body = "", box = false) {
    this.shapes.push(`<p:sp><p:nvSpPr>${this.props(el, name)}<p:cNvSpPr${box ? ` txBox="1"` : ""}/><p:nvPr/></p:nvSpPr><p:spPr>${this.xfrm(el)}${geometry}${fill}${line}</p:spPr>${body}</p:sp>`);
  }

  shape(el: ShapeElement) {
    const ops = elementOps(el, { measure })[0];
    const radius = el.shape === "rounded" || el.shape === "rect" ? el.cornerRadius : 0;
    const stroke = ops.t === "rect" || ops.t === "path" ? ops.stroke : undefined;
    const geo = radius > 0
      ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${int(Math.min(0.5, radius / Math.max(1, Math.min(el.w, el.h))) * 100000)}"/></a:avLst></a:prstGeom>`
      : PRESET[el.shape] ? `<a:prstGeom prst="${PRESET[el.shape]}"><a:avLst/></a:prstGeom>`
        : this.geometry(ops.t === "path" ? ops.d : "", el.w, el.h, true);
    this.add(el, "Shape", geo, fillXml(fade(el.fill, el.opacity)), this.ln(stroke && { ...stroke, color: fade(stroke.color, el.opacity) }));
  }

  /** Lines and drawings: one free-form shape for each path. */
  paths(el: LineElement | VectorElement, name: string) {
    const walk = (ops: Op[], m: readonly number[]) => {
      for (const o of ops) {
        if (o.t === "group") { walk(o.ops, mul(m, o.m)); continue; }
        if (o.t !== "path") continue;
        const at = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
        const d = toCubics(o.d).map((s) => s.c === "Z" ? "Z" : `${s.c}${s.p.map((p) => at(p[0], p[1]).join(" ")).join(" ")}`).join(" ");
        const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
        this.add(el, name, this.geometry(d, el.w, el.h, !!o.fill), fillXml(o.fill && fade(o.fill, el.opacity)), this.ln(o.stroke && { ...o.stroke, color: fade(o.stroke.color, el.opacity) }, scale));
      }
    };
    walk(elementOps(el, { measure }), [1, 0, 0, 1, 0, 0]);
  }

  text(el: TextElement) {
    const base = paragraphOf(el), pt = this.deck.pt;
    const algn = { left: "l", center: "ctr", right: "r", justify: "just" }[el.align];
    const paragraphs: string[] = [];
    let from = 0;
    for (const raw of el.text.split("\n")) {
      const to = from + raw.length;
      const largest = Math.max(el.fontSize, ...(el.spans ?? []).filter((s) => s.start < to && s.end > from).map((s) => s.fontSize ?? 0));
      const line = `<a:lnSpc><a:spcPts val="${int(Math.min(158400, largest * el.lineHeight * pt * 100))}"/></a:lnSpc>`;
      const indent = int(el.fontSize * 1.2 * this.deck.u);
      const list = el.listStyle === "none" ? "<a:buNone/>" : el.listStyle === "number" ? `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"/>` : `<a:buFont typeface="Arial"/><a:buChar char="&#8226;"/>`;
      const runs = raw ? runsIn(el.spans, from, to).map((s) => {
        const st = { ...base, ...commonStyle(el, s.start, s.end) };
        return `<a:r>${this.rPr("a:rPr", el, st, s.start < s.end ? el.spans?.find((x) => x.start <= s.start && x.end > s.start)?.link : undefined)}<a:t>${esc(applyCase(el.text.slice(s.start, s.end), el.textCase, el.text.slice(0, s.start)))}</a:t></a:r>`;
      }).join("") : this.rPr("a:endParaRPr", el, base);
      paragraphs.push(`<a:p><a:pPr algn="${algn}"${el.listStyle === "none" ? "" : ` marL="${indent}" indent="${-indent}"`}>${line}<a:spcBef><a:spcPts val="0"/></a:spcBef>${list}</a:pPr>${runs}</a:p>`);
      from = to + 1;
    }
    const inset = int(textInset(el) * this.deck.u);
    const e = el.effect;
    const fill = el.fill ?? (e.type === "background" ? fade(e.color, 1 - e.transparency / 100) : undefined);
    const r = el.fill ? el.cornerRadius ?? 0 : e.type === "background" ? e.roundness : 0;
    const geo = r > 0
      ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${int(Math.min(0.5, r / Math.max(1, Math.min(el.w, el.h))) * 100000)}"/></a:avLst></a:prstGeom>`
      : `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`;
    const anchor = el.vAlign === "top" ? "t" : el.vAlign === "bottom" ? "b" : "ctr";
    this.add(el, "Text", geo, fillXml(fill && fade(fill, el.opacity)), "<a:ln><a:noFill/></a:ln>",
      `<p:txBody><a:bodyPr wrap="square" lIns="${inset}" tIns="${inset}" rIns="${inset}" bIns="${inset}" anchor="${anchor}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paragraphs.join("")}</p:txBody>`, true);
  }

  rPr(tag: string, el: TextElement, s: ReturnType<typeof paragraphOf>, link?: string): string {
    const pt = this.deck.pt, e = el.effect;
    const size = int(Math.min(400000, Math.max(100, s.fontSize * pt * 100)));
    const ink = fade(s.color, el.opacity);
    let line = "", fill = fillXml(ink), fx = "";
    if (e.type === "outline") line = this.ln({ color: e.color, width: (e.thickness / 100) * (s.fontSize / 12) });
    if (e.type === "hollow") { line = this.ln({ color: ink, width: (e.thickness / 100) * (s.fontSize / 12) }); fill = "<a:noFill/>"; }
    if (e.type === "shadow" || e.type === "lift") {
      const dist = e.type === "shadow" ? (e.offset / 100) * s.fontSize : (e.intensity / 100) * 6;
      const blur = e.type === "shadow" ? e.blur : (e.intensity / 100) * 18;
      const dir = e.type === "shadow" ? ((e.direction % 360) + 360) % 360 : 90;
      const c = e.type === "shadow" ? fade(e.color, (1 - e.transparency / 100) * el.opacity) : `rgba(0,0,0,${0.15 + e.intensity / 400})`;
      fx = `<a:effectLst><a:outerShdw blurRad="${int(blur * this.deck.u)}" dist="${int(dist * this.deck.u)}" dir="${int(dir * 60000)}" algn="tl" rotWithShape="0">${color(c)}</a:outerShdw></a:effectLst>`;
    }
    const face = `<a:latin typeface="${esc(s.fontFamily)}"/><a:ea typeface="${esc(s.fontFamily)}"/><a:cs typeface="${esc(s.fontFamily)}"/>`;
    return `<${tag} lang="en-US" sz="${size}" b="${s.fontWeight >= 600 ? 1 : 0}" i="${s.italic ? 1 : 0}"${s.underline ? ` u="sng"` : ""}${s.strikethrough ? ` strike="sngStrike"` : ""} spc="${int(s.letterSpacing * pt * 100)}">${line}${fill}${fx}${face}${link ? this.link(link) : ""}</${tag}>`;
  }

  table(el: TableElement) {
    const u = this.deck.u, pt = this.deck.pt;
    const cols = el.cols.map((c) => `<a:gridCol w="${int(c * el.w * u)}"/>`).join("");
    const edge = (side: string) => el.borderWidth ? `<a:${side} w="${int(el.borderWidth * u)}"><a:solidFill>${color(el.borderColor)}</a:solidFill></a:${side}>` : `<a:${side} w="0"><a:noFill/></a:${side}>`;
    const borders = ["lnL", "lnR", "lnT", "lnB"].map(edge).join(""), pad = int(el.padding * u);
    const rows = el.cells.map((row, r) => `<a:tr h="${int((el.rows[r] ?? 0) * el.h * u)}">${row.map((c, i) => {
      const head = el.headerRow && r === 0, ink = c.color ?? (head ? el.headerColor : el.color);
      const rp = (tag: string) => `<${tag} lang="en-US" sz="${int(Math.max(100, el.fontSize * pt * 100))}" b="${c.bold ?? head ? 1 : 0}" i="${c.italic ? 1 : 0}"><a:solidFill>${color(ink)}</a:solidFill><a:latin typeface="${esc(el.fontFamily)}"/></${tag}>`;
      const algn = { left: "l", center: "ctr", right: "r" }[c.align ?? "left"];
      const paras = c.text.split("\n").map((t) => `<a:p><a:pPr algn="${algn}"/>${t ? `<a:r>${rp("a:rPr")}<a:t>${esc(t)}</a:t></a:r>` : rp("a:endParaRPr")}</a:p>`).join("");
      return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${paras}</a:txBody><a:tcPr marL="${pad}" marR="${pad}" marT="${int(pad / 2)}" marB="${int(pad / 2)}" anchor="ctr">${borders}${fillXml(cellFill(el, r, i))}</a:tcPr></a:tc>`;
    }).join("")}</a:tr>`).join("");
    this.shapes.push(`<p:graphicFrame><p:nvGraphicFramePr>${this.props(el, "Table")}<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${this.xfrm({ ...el, rotation: 0, flipX: false, flipY: false }, "p:xfrm")}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${el.headerRow ? ` firstRow="1"` : ""}/><a:tblGrid>${cols}</a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`);
  }

  picture(el: AnyElement, file: string, box: Pick<AnyElement, "x" | "y" | "w" | "h" | "rotation" | "flipX" | "flipY">, extra: { crop?: string; radius?: number; opacity?: number } = {}) {
    const id = this.rel(`${REL}/image`, `../media/${file}`);
    const geo = extra.radius
      ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${int(Math.min(0.5, extra.radius / Math.max(1, Math.min(box.w, box.h))) * 100000)}"/></a:avLst></a:prstGeom>`
      : `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`;
    const alpha = extra.opacity !== undefined && extra.opacity < 1 ? `<a:alphaModFix amt="${int(extra.opacity * 100000)}"/>` : "";
    this.shapes.push(`<p:pic><p:nvPicPr>${this.props(el, "Picture")}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${id}">${alpha}</a:blip>${extra.crop ?? ""}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${this.xfrm(box)}${geo}</p:spPr></p:pic>`);
  }

  /** The original file, cropped by PowerPoint, so it can be re-cropped there. */
  async image(el: ImageElement): Promise<boolean> {
    if (!isNeutral(el.filters)) return false;
    const blob = await loadBlob(el.src);
    if (!blob || !["image/png", "image/jpeg", "image/gif"].includes(blob.type)) return false;
    let size: { width: number; height: number };
    try { const b = await createImageBitmap(blob); size = { width: b.width, height: b.height }; b.close(); } catch { return false; }
    const p = placeImage(size.width, size.height, { x: 0, y: 0, w: el.w, h: el.h, fit: el.fit, ox: el.offsetX, oy: el.offsetY, crop: el.crop });
    if (Math.abs(p.w - el.w) > 0.5 || Math.abs(p.h - el.h) > 0.5) return false;
    const pc = (v: number, of: number) => int(Math.max(0, v / of) * 100000);
    const crop = `<a:srcRect l="${pc(p.sx, size.width)}" t="${pc(p.sy, size.height)}" r="${pc(size.width - p.sx - p.sw, size.width)}" b="${pc(size.height - p.sy - p.sh, size.height)}"/>`;
    this.picture(el, await this.deck.media(blob, el.src), el, { crop, radius: el.cornerRadius, opacity: el.opacity });
    return true;
  }

  /** Whatever has no PowerPoint equivalent, drawn once and placed as a picture. */
  async baked(el: AnyElement, child?: ImageElement) {
    const pad = el.kind === "text" ? el.fontSize * 1.2 : 4;
    const ops = elementOps(el, { measure, childOf: () => child });
    const w = el.w + pad * 2, h = el.h + pad * 2;
    const scale = Math.min(2, 3000 / Math.max(w, h));
    const { job, onPage } = await jobFor(ops, { width: Math.ceil(w * scale), height: Math.ceil(h * scale), m: [scale, 0, 0, scale, pad * scale, pad * scale] });
    const blob = await run({ kind: "file", job, type: "image/png" }, { onPage });
    // The picture grows evenly on all sides, so it still turns about the same centre.
    const c = elementMatrix(el), cx = c[0] * (el.w / 2) + c[2] * (el.h / 2) + c[4], cy = c[1] * (el.w / 2) + c[3] * (el.h / 2) + c[5];
    this.picture(el, await this.deck.media(blob, `baked:${this.page.id}:${el.id}`), { ...el, x: cx - w / 2, y: cy - h / 2, w, h }, { opacity: el.opacity });
  }

  async fill() {
    const byId = new Map(this.page.elements.map((e) => [e.id, e]));
    const framed = new Set(this.page.elements.flatMap((e) => (e.kind === "frame" && e.childId ? [e.childId] : [])));
    for (const el of this.page.elements) {
      if (el.hidden || el.kind === "group" || framed.has(el.id)) continue;
      if (el.kind === "shape") this.shape(el);
      else if (el.kind === "line") this.paths(el, "Line");
      else if (el.kind === "vector" && el.paths.length <= 12) this.paths(el, "Drawing");
      else if (el.kind === "table") this.table(el);
      else if (el.kind === "text" && !el.curve && !["neon", "echo", "glitch", "splice"].includes(el.effect.type)) this.text(el);
      else if (el.kind === "image" && await this.image(el)) continue;
      else {
        const child = el.kind === "frame" && (el as FrameElement).childId ? byId.get((el as FrameElement).childId!) : undefined;
        await this.baked(el, child?.kind === "image" ? child : undefined);
      }
    }
  }
}

const mul = (m: readonly number[], n: readonly number[]) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

/** PowerPoint has no opacity for a whole shape, so it goes into each colour. */
function fade(c: string, by: number): string {
  if (by >= 1 || c === "none") return c;
  const g = isGradient(c) ? parseGradient(c) : null;
  const one = (v: string) => { const p = parseColor(v); return p ? `rgba(${Math.round(p.r)},${Math.round(p.g)},${Math.round(p.b)},${+(p.a * by).toFixed(3)})` : v; };
  if (!g) return one(c);
  const stops = g.stops.map((s) => `${one(s.color)} ${+(s.at * 100).toFixed(1)}%`).join(", ");
  return g.type === "linear" ? `linear-gradient(${g.angle}deg, ${stops})` : `radial-gradient(circle, ${stops})`;
}

function theme(): string {
  const c = (n: string, v: string) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  const scheme = [["dk1", "000000"], ["lt1", "FFFFFF"], ["dk2", "1F2937"], ["lt2", "F4F4F5"], ["accent1", "2A78D6"], ["accent2", "EB6834"], ["accent3", "1BAF7A"], ["accent4", "EDA100"], ["accent5", "E87BA4"], ["accent6", "4A3AA7"], ["hlink", "2563EB"], ["folHlink", "7C3AED"]].map(([n, v]) => c(n, v)).join("");
  const flat = `<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>`, line = `<a:ln w="9525">${flat}</a:ln>`, none = `<a:effectStyle><a:effectLst/></a:effectStyle>`;
  const font = `<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>`;
  return `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Design"><a:themeElements><a:clrScheme name="Design">${scheme}</a:clrScheme><a:fontScheme name="Design"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Design"><a:fillStyleLst>${flat.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${line.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${none.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${flat.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

const CLR_MAP = `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>`;
const rels = (list: [string, string][]) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([t, to], i) => `<Relationship Id="rId${i + 1}" Type="${t}" Target="${to}"/>`).join("")}</Relationships>`;

export async function makePptx(doc: DesignDoc, pages: Page[], o: { signal?: AbortSignal; onProgress?: (done: number) => void } = {}): Promise<Blob> {
  const deck = new Slides(doc), files: ZipEntry[] = [];
  const noted = pages.map((p) => !!p.notes?.trim());
  for (const [i, page] of pages.entries()) {
    o.signal?.throwIfAborted();
    const s = new Slide(deck, page, pages.length);
    s.rel(`${REL}/slideLayout`, "../slideLayouts/slideLayout1.xml");
    await s.fill();
    if (noted[i]) s.rel(`${REL}/notesSlide`, `../notesSlides/notesSlide${i + 1}.xml`);
    files.push(
      { name: `ppt/slides/slide${i + 1}.xml`, data: `${HEAD}<p:sld ${NS}><p:cSld><p:bg><p:bgPr>${fillXml(clear(page.background) ? "#ffffff" : page.background)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${TREE}${s.shapes.join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>` },
      { name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: s.relsXml() },
    );
    if (noted[i]) files.push(
      { name: `ppt/notesSlides/notesSlide${i + 1}.xml`, data: `${HEAD}<p:notes ${NS}><p:cSld><p:spTree>${TREE}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${page.notes!.split("\n").map((t) => `<a:p><a:r><a:rPr lang="en-US"/><a:t>${esc(t)}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>` },
      { name: `ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`, data: rels([[`${REL}/notesMaster`, "../notesMasters/notesMaster1.xml"], [`${REL}/slide`, `../slides/slide${i + 1}.xml`]]) },
    );
    o.onProgress?.((i + 1) / pages.length);
  }
  const hasNotes = noted.some(Boolean), cx = int(doc.width * deck.u), cy = int(doc.height * deck.u);
  const main = "application/vnd.openxmlformats-officedocument.presentationml";
  const part = (name: string, type: string) => `<Override PartName="/${name}" ContentType="${type}"/>`;
  const master = `<p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${TREE}</p:spTree></p:cSld>${CLR_MAP}`;
  const list: [string, string][] = [
    [`${REL}/slideMaster`, "slideMasters/slideMaster1.xml"],
    ...pages.map((_, i): [string, string] => [`${REL}/slide`, `slides/slide${i + 1}.xml`]),
    [`${REL}/theme`, "theme/theme1.xml"],
    ...(hasNotes ? [[`${REL}/notesMaster`, "notesMasters/notesMaster1.xml"] as [string, string]] : []),
  ];
  const all: ZipEntry[] = [
    { name: "[Content_Types].xml", data: `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...deck.kinds].map((k) => `<Default Extension="${k}" ContentType="image/${k}"/>`).join("")}${part("ppt/presentation.xml", `${main}.presentation.main+xml`)}${part("ppt/slideMasters/slideMaster1.xml", `${main}.slideMaster+xml`)}${part("ppt/slideLayouts/slideLayout1.xml", `${main}.slideLayout+xml`)}${part("ppt/theme/theme1.xml", "application/vnd.openxmlformats-officedocument.theme+xml")}${pages.map((_, i) => part(`ppt/slides/slide${i + 1}.xml`, `${main}.slide+xml`)).join("")}${hasNotes ? part("ppt/notesMasters/notesMaster1.xml", `${main}.notesMaster+xml`) + part("ppt/theme/theme2.xml", "application/vnd.openxmlformats-officedocument.theme+xml") : ""}${noted.map((y, i) => (y ? part(`ppt/notesSlides/notesSlide${i + 1}.xml`, `${main}.notesSlide+xml`) : "")).join("")}${part("docProps/core.xml", "application/vnd.openxmlformats-package.core-properties+xml")}</Types>` },
    { name: "_rels/.rels", data: rels([[`${REL}/officeDocument`, "ppt/presentation.xml"], ["http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", "docProps/core.xml"]]) },
    { name: "docProps/core.xml", data: `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(doc.title || "Design")}</dc:title></cp:coreProperties>` },
    { name: "ppt/presentation.xml", data: `${HEAD}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${hasNotes ? `<p:notesMasterIdLst><p:notesMasterId r:id="rId${list.length}"/></p:notesMasterIdLst>` : ""}<p:sldIdLst>${pages.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>` },
    { name: "ppt/_rels/presentation.xml.rels", data: rels(list) },
    { name: "ppt/theme/theme1.xml", data: theme() },
    { name: "ppt/slideMasters/slideMaster1.xml", data: `${HEAD}<p:sldMaster ${NS}>${master}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>` },
    { name: "ppt/slideMasters/_rels/slideMaster1.xml.rels", data: rels([[`${REL}/slideLayout`, "../slideLayouts/slideLayout1.xml"], [`${REL}/theme`, "../theme/theme1.xml"]]) },
    { name: "ppt/slideLayouts/slideLayout1.xml", data: `${HEAD}<p:sldLayout ${NS} type="blank"><p:cSld name="Blank"><p:spTree>${TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>` },
    { name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels", data: rels([[`${REL}/slideMaster`, "../slideMasters/slideMaster1.xml"]]) },
    ...(hasNotes ? [
      { name: "ppt/notesMasters/notesMaster1.xml", data: `${HEAD}<p:notesMaster ${NS}>${master}</p:notesMaster>` },
      { name: "ppt/notesMasters/_rels/notesMaster1.xml.rels", data: rels([[`${REL}/theme`, "../theme/theme2.xml"]]) },
      { name: "ppt/theme/theme2.xml", data: theme() },
    ] : []),
    ...files, ...deck.files,
  ];
  return zip(all, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
}
