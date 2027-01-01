import { gradientLine, isGradient, isNeutral, parseColor, parseGradient, placeImage } from "@open-canva/core";
import type { Mat, Op, PathOp, Shadow, Stroke, TextOp } from "@open-canva/core";
import { filterSteps } from "./filters.ts";
import { cleanFamily } from "./measure.ts";

export interface SvgOptions {
  /** keeps ids apart when several drawings share one document */
  prefix: string;
  /** where a picture is served from; undefined leaves it out */
  href?: (src: string, video?: string) => string | undefined;
  sizeOf?: (src: string, video?: string) => { w: number; h: number } | undefined;
}

/**
 * Designs arrive from files and links other people made, and this string ends
 * up as markup, so nothing goes in without passing through one of these.
 */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const n = (v: number) => (Number.isFinite(v) ? String(+v.toFixed(3)) : "0");
const safeHref = (s: string | undefined) => (s && /^(data:image\/|blob:|https?:\/\/)/i.test(s) ? s : undefined);
const matrix = (m: Mat) => `matrix(${m.map((v) => (Number.isFinite(v) ? +v.toFixed(6) : 0)).join(" ")})`;
const paintAttr = (name: "fill" | "stroke", color: string) => {
  const c = parseColor(color);
  if (!c) return `${name}="${esc(color)}"`;
  return `${name}="rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})"${c.a < 1 ? ` ${name}-opacity="${n(c.a)}"` : ""}`;
};

/** Where the lines under and through a run go, as fractions of its size. */
export const DECORATION = { underline: 0.1, strike: -0.3, weight: 0.055 };

export function opsToSvg(ops: Op[], o: SvgOptions): string {
  let seq = 0;
  const id = () => `${o.prefix}${(seq++).toString(36)}`;

  // Drop shadow as an feDropShadow filter. ponytail: objectBoundingBox region (-50%..200%)
  // covers typical frame shadows; a very large offset could clip.
  const shadowFilter = (sh: Shadow | undefined): [string, string] => {
    if (!sh || !sh.color || sh.color === "none") return ["", ""];
    const ref = id();
    let color = sh.color, opacity = "";
    if (/^#[0-9a-fA-F]{8}$/.test(color)) { opacity = ` flood-opacity="${n(parseInt(color.slice(7), 16) / 255)}"`; color = color.slice(0, 7); }
    return [`<filter id="${ref}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${n(sh.dx)}" dy="${n(sh.dy)}" stdDeviation="${n(sh.blur / 2)}" flood-color="${color}"${opacity}/></filter>`, ` filter="url(#${ref})"`];
  };

  const fillAttr = (fill: string | undefined, box: PathOp["box"]): [string, string] => {
    if (!fill || fill === "none") return ["", `fill="none"`];
    const g = isGradient(fill) ? parseGradient(fill) : null;
    if (!g) return ["", paintAttr("fill", fill)];
    const [x, y, w, h] = box;
    const ref = id();
    const stops = g.stops.map((s) => {
      const c = parseColor(s.color);
      return `<stop offset="${n(s.at)}" stop-color="${c ? `rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})` : esc(s.color)}"${c && c.a < 1 ? ` stop-opacity="${n(c.a)}"` : ""}/>`;
    }).join("");
    if (g.type === "radial") {
      return [`<radialGradient id="${ref}" gradientUnits="userSpaceOnUse" cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" r="${n(Math.hypot(w, h) / 2)}">${stops}</radialGradient>`, `fill="url(#${ref})"`];
    }
    const l = gradientLine(g.angle, w, h);
    return [`<linearGradient id="${ref}" gradientUnits="userSpaceOnUse" x1="${n(x + l.x0)}" y1="${n(y + l.y0)}" x2="${n(x + l.x1)}" y2="${n(y + l.y1)}">${stops}</linearGradient>`, `fill="url(#${ref})"`];
  };
  const strokeAttr = (s: Stroke | undefined) => !s ? "" :
    ` ${paintAttr("stroke", s.color)} stroke-width="${n(s.width)}"${s.dash ? ` stroke-dasharray="${s.dash.map(n).join(" ")}"` : ""}` +
    `${s.cap ? ` stroke-linecap="${s.cap}"` : ""}${s.join ? ` stroke-linejoin="${s.join}"` : ""}`;

  const text = (t: TextOp): string => {
    const f = t.font;
    const at = (x: number, y: number) =>
      `x="${n(x)}" y="${n(y)}" xml:space="preserve" font-family="${esc(`"${cleanFamily(f.family)}", system-ui, sans-serif`)}" font-size="${n(f.size)}" font-weight="${n(f.weight)}"` +
      `${f.italic ? ` font-style="italic"` : ""}${t.spacing ? ` letter-spacing="${n(t.spacing)}"` : ""}`;
    const body = esc(t.text);
    // RTL runs: anchor at the end so the visual left edge lands at t.x (SVG has no "left" anchor).
    const dir = t.rtl ? ` direction="rtl" text-anchor="end"` : "";
    const deco = (color: string, dx = 0, dy = 0) => [t.underline && DECORATION.underline, t.strike && DECORATION.strike]
      .filter((v): v is number => typeof v === "number")
      .map((k) => `<rect x="${n(t.x + dx)}" y="${n(t.y + dy + k * f.size)}" width="${n(t.width)}" height="${n(f.size * DECORATION.weight)}" ${paintAttr("fill", color)}/>`).join("");
    let out = "";
    for (const s of [...(t.shadows ?? [])].reverse()) {
      let filter = "";
      if (s.blur > 0) {
        const ref = id(), pad = s.blur * 2 + f.size;
        out += `<filter id="${ref}" filterUnits="userSpaceOnUse" x="${n(t.x + s.dx - pad)}" y="${n(t.y + s.dy - f.size - pad)}" width="${n(t.width + pad * 2)}" height="${n(f.size * 2 + pad * 2)}"><feGaussianBlur stdDeviation="${n(s.blur / 2)}"/></filter>`;
        filter = ` filter="url(#${ref})"`;
      }
      out += `<g${filter}><text ${at(t.x + s.dx, t.y + s.dy)}${dir} ${paintAttr("fill", s.color)}>${body}</text>${deco(s.color, s.dx, s.dy)}</g>`;
    }
    const main = `<text ${at(t.x, t.y)}${dir} ${t.fill ? paintAttr("fill", t.fill) : `fill="none"`}${strokeAttr(t.stroke)}${t.stroke ? ` paint-order="stroke"` : ""}>${body}</text>`;
    out += main + deco(t.fill ?? t.stroke?.color ?? "#000");
    if (t.angle) out = `<g transform="rotate(${n((t.angle * 180) / Math.PI)} ${n(t.x)} ${n(t.y)})">${out}</g>`;
    const link = t.link && /^(https?:|mailto:|tel:)/i.test(t.link) ? t.link : undefined;
    return link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${out}</a>` : out;
  };

  const draw = (op: Op): string => {
    switch (op.t) {
      case "group": {
        let defs = "", attrs = "";
        if (op.clip !== undefined) {
          const ref = id();
          defs += `<clipPath id="${ref}"><path d="${esc(op.clip)}"/></clipPath>`;
          attrs += ` clip-path="url(#${ref})"`;
        }
        if (op.blur) {
          const ref = id();
          defs += `<filter id="${ref}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${n(op.blur)}"/></filter>`;
          attrs += ` filter="url(#${ref})"`;
        }
        if (op.opacity < 1) attrs += ` opacity="${n(op.opacity)}"`;
        if (op.blend === "multiply") attrs += ` style="mix-blend-mode:multiply"`;
        return `${defs}<g transform="${matrix(op.m)}"${attrs}>${op.ops.map(draw).join("")}</g>`;
      }
      case "rect": {
        const [defs, fill] = fillAttr(op.fill, [op.x, op.y, op.w, op.h]);
        const [sdef, sfilter] = shadowFilter(op.shadow);
        const r = Math.min(op.r, op.w / 2, op.h / 2);
        return `${defs}${sdef}<rect x="${n(op.x)}" y="${n(op.y)}" width="${n(Math.max(0, op.w))}" height="${n(Math.max(0, op.h))}"${r > 0 ? ` rx="${n(r)}"` : ""} ${fill}${strokeAttr(op.stroke)}${sfilter}/>`;
      }
      case "path": {
        const [defs, fill] = fillAttr(op.fill, op.box);
        const [sdef, sfilter] = shadowFilter(op.shadow);
        return `${defs}${sdef}<path d="${esc(op.d)}" ${fill}${op.evenodd ? ` fill-rule="evenodd"` : ""}${strokeAttr(op.stroke)}${sfilter}/>`;
      }
      case "text": return text(op);
      case "image": {
        const href = safeHref(o.href ? o.href(op.src, op.video) : op.src);
        if (!href) return `<rect x="${n(op.x)}" y="${n(op.y)}" width="${n(op.w)}" height="${n(op.h)}" rx="${n(Math.min(op.r, op.w / 2, op.h / 2))}" fill="#e5e7eb"/>`;
        let defs = "", filter = "";
        if (op.filters && !isNeutral(op.filters)) {
          const ref = id();
          defs += `<filter id="${ref}" color-interpolation-filters="sRGB" x="-10%" y="-10%" width="120%" height="120%">${filterSteps(op.filters).map((s) =>
            "blur" in s ? `<feGaussianBlur stdDeviation="${n(s.blur)}"/>` : `<feColorMatrix type="matrix" values="${s.matrix.map(n).join(" ")}"/>`).join("")}</filter>`;
          filter = ` filter="url(#${ref})"`;
        }
        const size = o.sizeOf?.(op.src, op.video);
        let pic: string;
        if (size) {
          const p = placeImage(size.w, size.h, op);
          const k = p.w / p.sw, ky = p.h / p.sh;
          pic = `<svg x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}" overflow="hidden">` +
            `<image href="${esc(href)}" x="${n(-p.sx * k)}" y="${n(-p.sy * ky)}" width="${n(size.w * k)}" height="${n(size.h * ky)}" preserveAspectRatio="none"${filter}/></svg>`;
        } else {
          const par = op.fit === "fill" ? "none" : op.fit === "contain" ? "xMidYMid meet" : "xMidYMid slice";
          pic = `<image href="${esc(href)}" x="${n(op.x)}" y="${n(op.y)}" width="${n(op.w)}" height="${n(op.h)}" preserveAspectRatio="${par}"${filter}/>`;
        }
        if (op.r <= 0) return defs + pic;
        const ref = id();
        return `${defs}<clipPath id="${ref}"><rect x="${n(op.x)}" y="${n(op.y)}" width="${n(op.w)}" height="${n(op.h)}" rx="${n(Math.min(op.r, op.w / 2, op.h / 2))}"/></clipPath><g clip-path="url(#${ref})">${pic}</g>`;
      }
    }
  };
  return ops.map(draw).join("");
}
