import type { AnyElement, DesignDoc, ImageElement, Page, TextElement } from "@open-canva/core";
import { curvedTextPath, curveAnchor } from "@open-canva/core";
import { shapePath } from "@open-canva/core";

export type ExportFormat = "png" | "jpg" | "svg" | "pdf";

/**
 * Rendering for export is done by building an SVG of the page and drawing it
 * into a canvas. This keeps one code path for raster and vector output, and
 * avoids a DOM-screenshot dependency.
 *
 * Caveat worth knowing: images must be same-origin or CORS-enabled or the
 * canvas is tainted and toDataURL throws. Uploads are data: URLs, so they are
 * fine; remote URLs may not be.
 */
export function pageToSvg(doc: DesignDoc, page: Page): string {
  const body = page.elements
    .filter((e) => !e.hidden && e.kind !== "group")
    .map((e) => elementToSvg(e, page))
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${doc.width}" height="${doc.height}" viewBox="0 0 ${doc.width} ${doc.height}">
<rect width="${doc.width}" height="${doc.height}" fill="${page.background}"/>
${body}
</svg>`;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function transform(e: AnyElement) {
  if (!e.rotation) return "";
  const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
  return ` transform="rotate(${e.rotation} ${cx} ${cy})"`;
}

function elementToSvg(e: AnyElement, page: Page): string {
  const op = e.opacity !== 1 ? ` opacity="${e.opacity}"` : "";
  switch (e.kind) {
    case "shape": {
      const dash =
        e.strokeStyle === "dashed" ? ` stroke-dasharray="8 6"` :
        e.strokeStyle === "dotted" ? ` stroke-dasharray="1 6"` : "";
      if (e.shape === "rounded" || (e.shape === "rect" && e.cornerRadius > 0)) {
        return `<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" rx="${e.cornerRadius}" fill="${e.fill}"${
          e.strokeWidth ? ` stroke="${e.stroke}" stroke-width="${e.strokeWidth}"${dash}` : ""
        }${transform(e)}${op}/>`;
      }
      // scale the 0..100 path into the element box
      const d = shapePath(e.shape);
      return `<g${transform(e)}${op}><g transform="translate(${e.x} ${e.y}) scale(${e.w / 100} ${e.h / 100})"><path d="${d}" fill="${e.fill}"${
        e.strokeWidth ? ` stroke="${e.stroke}" stroke-width="${(e.strokeWidth * 100) / Math.max(e.w, e.h)}"${dash}` : ""
      }/></g></g>`;
    }
    case "line": {
      const y = e.y + e.h / 2;
      const dash =
        e.strokeStyle === "dashed" ? ` stroke-dasharray="10 7"` :
        e.strokeStyle === "dotted" ? ` stroke-dasharray="1 7"` : "";
      const d =
        e.lineType === "curved"
          ? `M${e.x},${y} Q${e.x + e.w / 2},${y - Math.min(60, e.w / 4)} ${e.x + e.w},${y}`
          : `M${e.x},${y} H${e.x + e.w}`;
      return `<path d="${d}" fill="none" stroke="${e.stroke}" stroke-width="${e.strokeWidth}" stroke-linecap="round"${dash}${transform(e)}${op}/>`;
    }
    case "image": {
      const f = e.filters;
      const filter =
        `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%)` +
        (f.blur ? ` blur(${f.blur}px)` : "") +
        (f.grayscale ? ` grayscale(${f.grayscale}%)` : "") +
        (f.sepia ? ` sepia(${f.sepia}%)` : "") +
        (f.hueRotate ? ` hue-rotate(${f.hueRotate}deg)` : "");
      const clip = e.cornerRadius
        ? ` clip-path="inset(0 round ${e.cornerRadius}px)"`
        : "";
      return `<image href="${esc(e.src)}" x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" preserveAspectRatio="${
        e.fit === "contain" ? "xMidYMid meet" : e.fit === "fill" ? "none" : "xMidYMid slice"
      }" style="filter:${filter}"${clip}${transform(e)}${op}/>`;
    }
    case "frame": {
      const child = e.childId ? (page.elements.find((c) => c.id === e.childId) as ImageElement | undefined) : undefined;
      const id = `fc_${e.id}`;
      const d = shapePath(e.shape);
      return `<g${transform(e)}${op}>
<defs><clipPath id="${id}"><g transform="translate(${e.x} ${e.y}) scale(${e.w / 100} ${e.h / 100})"><path d="${d}"/></g></clipPath></defs>
<g clip-path="url(#${id})">${
        child
          ? `<image href="${esc(child.src)}" x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" preserveAspectRatio="xMidYMid slice"/>`
          : `<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" fill="${e.fill}"/>`
      }</g></g>`;
    }
    case "text":
      return textToSvg(e);
    default:
      return "";
  }
}

function textToSvg(e: TextElement): string {
  const lines = e.text.split("\n");
  const lh = e.fontSize * e.lineHeight;
  const anchor = e.align === "center" ? "middle" : e.align === "right" ? "end" : "start";
  const tx = e.align === "center" ? e.x + e.w / 2 : e.align === "right" ? e.x + e.w : e.x;
  // vertically centre the block inside the box, matching the flex layout used on screen
  const blockH = lines.length * lh;
  const first = e.y + (e.h - blockH) / 2 + e.fontSize * 0.82;

  const deco = [e.underline && "underline", e.strikethrough && "line-through"].filter(Boolean).join(" ");
  const caseFn = (t: string) =>
    e.textCase === "upper" ? t.toUpperCase() :
    e.textCase === "lower" ? t.toLowerCase() :
    e.textCase === "title" ? t.replace(/\b\w/g, (c) => c.toUpperCase()) : t;

  // `fill` is written once, below. Emitting it here as well produced a
  // duplicate attribute, which is not well-formed XML: the whole SVG failed
  // to parse and every export silently produced nothing.
  const stroke =
    e.effect.type === "hollow" ? ` stroke="${e.color}" stroke-width="${(e.effect.thickness / 100) * (e.fontSize / 12)}"` :
    e.effect.type === "outline" ? ` stroke="${e.effect.color}" stroke-width="${(e.effect.thickness / 100) * (e.fontSize / 12)}" paint-order="stroke"` : "";

  // Hollow is an outline with no interior, so the glyph fill is dropped.
  const fill = e.effect.type === "hollow" ? "none" : e.color;

  const common =
    `font-family="${esc(e.fontFamily)}, Inter, sans-serif" font-size="${e.fontSize}" font-weight="${e.fontWeight}"${
      e.italic ? ' font-style="italic"' : ""
    } fill="${fill}"${stroke}${deco ? ` text-decoration="${deco}"` : ""} letter-spacing="${e.letterSpacing * e.fontSize}"`;

  // Curved text rides a baseline arc, so it cannot use tspans at fixed y
  // positions. The arc comes from the same core routine the canvas uses, which
  // is what keeps the exported file identical to what was on screen.
  if (e.curve !== 0) {
    const blockTop = -((lines.length - 1) * lh) / 2;
    const { startOffset, anchor: curveAnchorName } = curveAnchor(e.align);
    const paths: string[] = [];
    const texts: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const p = curvedTextPath(e.w, e.h, e.curve, e.fontSize, blockTop + i * lh);
      if (!p) continue;
      const id = `c_${e.id}_${i}`;
      paths.push(`<path id="${esc(id)}" d="${p.d}" fill="none"/>`);
      texts.push(
        `<text ${common} text-anchor="${curveAnchorName}">` +
        `<textPath href="#${esc(id)}" startOffset="${startOffset}">${esc(caseFn(lines[i])) || " "}</textPath>` +
        `</text>`,
      );
    }

    if (paths.length) {
      // The arc is authored in the element's own coordinate space, so the
      // group carries the translation to the element's position; `transform`
      // on the group also keeps rotation applying to the whole curved block.
      const rot = e.rotation ? ` rotate(${e.rotation} ${e.w / 2} ${e.h / 2})` : "";
      return `<g transform="translate(${e.x} ${e.y})${rot}"${e.opacity !== 1 ? ` opacity="${e.opacity}"` : ""}>` +
        `<defs>${paths.join("")}</defs>${texts.join("")}</g>`;
    }
    // A curve that rounds to nothing falls through to straight text below.
  }

  const tspans = lines
    .map((l, i) => `<tspan x="${tx}" y="${(first + i * lh).toFixed(2)}">${esc(caseFn(l)) || " "}</tspan>`)
    .join("");

  return `<text ${common} text-anchor="${anchor}"${transform(e)}${
    e.opacity !== 1 ? ` opacity="${e.opacity}"` : ""
  }>${tspans}</text>`;
}

/** Rasterise an SVG string to a canvas at `scale`. */
export async function svgToCanvas(svg: string, w: number, h: number, scale = 2): Promise<HTMLCanvasElement> {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("Could not rasterise the page"));
      img.src = url;
    });
    const c = document.createElement("canvas");
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function triggerDownload(blobOrUrl: Blob | string, filename: string) {
  const url = typeof blobOrUrl === "string" ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  if (typeof blobOrUrl !== "string") setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadDesign(
  state: { doc: DesignDoc; pageIndex: number },
  format: ExportFormat,
  opts: { scale?: number; allPages?: boolean; transparent?: boolean } = {},
) {
  const { doc, pageIndex } = state;
  const scale = opts.scale ?? 2;
  const name = (doc.title || "design").replace(/[^\w\- ]+/g, "").trim() || "design";

  const pages = opts.allPages || format === "pdf" ? doc.pages : [doc.pages[pageIndex]];

  if (format === "svg") {
    const svg = pageToSvg(doc, pages[0]);
    triggerDownload(new Blob([svg], { type: "image/svg+xml" }), `${name}.svg`);
    return;
  }

  if (format === "pdf") {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({
      orientation: doc.width >= doc.height ? "landscape" : "portrait",
      unit: "px",
      format: [doc.width, doc.height],
    });
    for (let i = 0; i < pages.length; i++) {
      const svg = pageToSvg(doc, pages[i]);
      const c = await svgToCanvas(svg, doc.width, doc.height, scale);
      if (i) pdf.addPage([doc.width, doc.height], doc.width >= doc.height ? "landscape" : "portrait");
      pdf.addImage(c.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, doc.width, doc.height);
    }
    pdf.save(`${name}.pdf`);
    return;
  }

  // png / jpg
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const svg = pageToSvg(doc, opts.transparent && format === "png" ? { ...p, background: "transparent" } : p);
    const c = await svgToCanvas(svg, doc.width, doc.height, scale);
    const mime = format === "png" ? "image/png" : "image/jpeg";
    const data = c.toDataURL(mime, 0.92);
    const suffix = pages.length > 1 ? `-${i + 1}` : "";
    triggerDownload(data, `${name}${suffix}.${format}`);
  }
}

/** Small PNG thumbnail for the page strip. */
export async function pageThumb(doc: DesignDoc, page: Page, w = 160): Promise<string> {
  const svg = pageToSvg(doc, page);
  const scale = w / doc.width;
  const c = await svgToCanvas(svg, doc.width, doc.height, scale);
  return c.toDataURL("image/png");
}
