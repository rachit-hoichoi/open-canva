import type { ReactNode } from "react";
import {
  CHART_COLORS, CHART_KINDS, FRAME_SHAPES, PHOTO_GRIDS, SHAPE_GROUPS, STICKY_COLORS, STICKY_NAMES,
  makeChart, makeFrame, makeFrameFromPath, makeLineBetween, makePhotoGrid, makeShape, makeSticky, makeTable, makeVector, shapePath,
  type AnyElement, type ChartType, type LineElement, type ShapeKind, type TableElement,
} from "@open-canva/core";
import { ICONS, pathsOf } from "./icons";
import { PORTED_SHAPE_SECTIONS, type PortedShape } from "./shape-library";
import { FRAME_PRESETS, type FramePreset, makeFramePreset } from "./frame-library";

export interface PageSize { width: number; height: number }

/** One thing the Elements panel can put on a page. */
export interface LibraryItem {
  key: string;
  label: string;
  /** more words it is found by */
  words: string;
  art: ReactNode;
  /** `svg` is the drawing on the tile, which is where an icon's outlines come from */
  make: (page: PageSize, svg: SVGSVGElement | null) => AnyElement[];
  /** covers the page, so it is put exactly where it is */
  fills?: boolean;
}

export interface LibrarySection { title: string; items: LibraryItem[] }
export type LibraryView = "shapes" | "lines" | "icons" | "tables" | "charts" | "frames" | "grids" | "stickies";

const unit = (p: PageSize) => Math.min(p.width, p.height);
const named = (id: string) => { const t = id.replace("star5", "star, 5 points").replace("star6", "star, 6 points").replace("star8", "star, 8 points").replace("-", " "); return t[0].toUpperCase() + t.slice(1); };
const NAMES: Partial<Record<ShapeKind, string>> = { rect: "Rectangle", rounded: "Rounded rectangle", "triangle-down": "Triangle, point down", "arrow-both": "Arrow both ways", speech: "Speech bubble" };
const nameOf = (k: ShapeKind) => NAMES[k] ?? named(k);

const outline = (k: ShapeKind) => <svg viewBox="0 0 100 100" className="size-full"><path d={shapePath(k)} fill="currentColor" /></svg>;

// Extra shapes ported from OpenCanvas: a single filled path placed as a
// recolourable vector, previewed in its own view box.
const vshapeItem = (section: string, sh: PortedShape): LibraryItem => ({
  key: `vshape:${sh.id}`,
  label: sh.name,
  words: `shape ${section} ${sh.kw}`,
  art: <svg viewBox={`0 0 ${sh.w} ${sh.h}`} className="size-full"><path d={sh.d} fill="currentColor" /></svg>,
  make: (p) => [makeVector([{ d: sh.d, fill: "currentColor" }], sh.w, sh.h, p.width / 2, p.height / 2, Math.round(unit(p) * 0.28))],
});
const portedByTitle = new Map(PORTED_SHAPE_SECTIONS.map((g) => [g.title, g.items.map((sh) => vshapeItem(g.title, sh))]));

const baseShape = (k: ShapeKind, title: string): LibraryItem => ({
  key: `shape:${k}`, label: nameOf(k), words: `shape ${title}`, art: outline(k),
  make: (p) => [makeShape(k, p.width / 2, p.height / 2, Math.round(unit(p) * 0.28))],
});
// Ported shapes merge into the matching open-canva group, or follow as new groups.
const baseShapes: LibrarySection[] = SHAPE_GROUPS.map((g) => ({
  title: g.title,
  items: [...g.items.map((k) => baseShape(k, g.title)), ...(portedByTitle.get(g.title) ?? [])],
}));
const baseTitles = new Set(SHAPE_GROUPS.map((g) => g.title));
const shapes: LibrarySection[] = [
  ...baseShapes,
  ...PORTED_SHAPE_SECTIONS.filter((g) => !baseTitles.has(g.title)).map((g) => ({ title: g.title, items: portedByTitle.get(g.title)! })),
];

/* ——— lines ——— */

const CAPS: [LineElement["endCap"], string][] = [["none", "Plain"], ["arrow", "Arrow"], ["dot", "Dot"], ["square", "Square"], ["diamond", "Diamond"]];
const RUN = { straight: "M4,20 H88", elbow: "M4,34 H46 V8 H88", curved: "M4,34 C46,34 46,8 88,8" };
const head = (cap: string, y: number) =>
  cap === "arrow" ? <path d={`M84,${y - 6} L97,${y} L84,${y + 6} Z`} fill="currentColor" />
  : cap === "dot" ? <circle cx="91" cy={y} r="5.5" fill="currentColor" />
  : cap === "square" ? <rect x="86" y={y - 5} width="10" height="10" fill="currentColor" />
  : cap === "diamond" ? <path d={`M91,${y - 7} L98,${y} L91,${y + 7} L84,${y} Z`} fill="currentColor" /> : null;

const lines: LibrarySection[] = ([["straight", "Lines"], ["elbow", "Connectors"], ["curved", "Curves"]] as const).map(([type, title]) => ({
  title,
  items: CAPS.map(([cap, label]) => ({
    key: `line:${type}:${cap}`, label: `${label} ${type === "straight" ? "line" : type === "elbow" ? "connector" : "curve"}`, words: "line arrow connector",
    art: (
      <svg viewBox="0 0 100 40" className="w-full">
        <path d={RUN[type]} fill="none" stroke="currentColor" strokeWidth="3" />
        {head(cap, type === "straight" ? 20 : 8)}
      </svg>
    ),
    make: (p) => {
      const reach = p.width * 0.18, drop = type === "straight" ? 0 : unit(p) * 0.1, cx = p.width / 2, cy = p.height / 2;
      const line = makeLineBetween(cx - reach, cy + drop, cx + reach, cy - drop, Math.max(2, Math.round(unit(p) / 270)));
      return [{ ...line, lineType: type, endCap: cap }];
    },
  })),
}));
// the same line, broken up or with both ends marked
lines[0].items.push(...([["dashed", "Dashed line", "14 8"], ["dotted", "Dotted line", "1 8"]] as const).map(([style, label, dash]): LibraryItem => ({
  key: `line:${style}`, label, words: "line divider",
  art: <svg viewBox="0 0 100 40" className="w-full"><path d="M4,20 H96" fill="none" stroke="currentColor" strokeWidth="4" strokeDasharray={dash} strokeLinecap={style === "dotted" ? "round" : "butt"} /></svg>,
  make: (p) => [{ ...makeLineBetween(p.width * 0.3, p.height / 2, p.width * 0.7, p.height / 2, Math.max(3, Math.round(unit(p) / 220))), strokeStyle: style }],
})), {
  key: "line:both", label: "Arrow both ways", words: "line arrow",
  art: <svg viewBox="0 0 100 40" className="w-full"><path d="M12,20 H88" stroke="currentColor" strokeWidth="3" />{head("arrow", 20)}<path d="M16,14 L3,20 L16,26 Z" fill="currentColor" /></svg>,
  make: (p) => [{ ...makeLineBetween(p.width * 0.3, p.height / 2, p.width * 0.7, p.height / 2, Math.max(2, Math.round(unit(p) / 270))), startCap: "arrow", endCap: "arrow" }],
});

/* ——— tables ——— */

const TABLES: { id: string; label: string; look: Partial<TableElement> }[] = [
  { id: "plain", label: "Plain", look: { headerRow: false, altFill: "transparent" } },
  { id: "heading", label: "With a heading", look: {} },
  { id: "striped", label: "Striped", look: { altFill: "#eef2f7", borderWidth: 0, headerFill: "#1e293b", headerColor: "#ffffff" } },
  { id: "lines", label: "Lines only", look: { fill: "transparent", altFill: "transparent", headerFill: "transparent", headerColor: "#111319", borderColor: "#111319" } },
  { id: "violet", label: "Violet", look: { fill: "#ffffff", altFill: "#f4effe", headerFill: "#6d28d9", headerColor: "#ffffff", borderColor: "#d9ccf7" } },
  { id: "green", label: "Green", look: { fill: "#ffffff", altFill: "#eaf6ef", headerFill: "#11603e", headerColor: "#ffffff", borderColor: "#bfe0cd" } },
];

function TableArt({ look }: { look: Partial<TableElement> }) {
  const t = { ...makeTable(4, 3, 0, 0, 90, 60), ...look };
  return (
    <svg viewBox="-2 -2 94 64" className="w-full">
      {[0, 1, 2, 3].map((r) => (
        <rect key={r} x="0" y={r * 15} width="90" height="15" fill={r === 0 && t.headerRow ? t.headerFill : r % 2 ? t.fill : t.altFill === "transparent" ? t.fill : t.altFill} />
      ))}
      {(t.borderWidth ? [0, 15, 30, 45, 60] : []).map((y) => <path key={y} d={`M0,${y}H90`} stroke={t.borderColor} />)}
      {(t.borderWidth ? [0, 30, 60, 90] : []).map((x) => <path key={x} d={`M${x},0V60`} stroke={t.borderColor} />)}
      {[0, 1, 2, 3].flatMap((r) => [0, 1, 2].map((c) => (
        <rect key={`${r}${c}`} x={c * 30 + 5} y={r * 15 + 6} width={r ? 14 : 18} height="3" rx="1.5" fill={r === 0 && t.headerRow ? t.headerColor : t.color} opacity={r ? 0.45 : 0.9} />
      )))}
    </svg>
  );
}

const tables: LibrarySection[] = [{
  title: "Tables",
  items: TABLES.map((t) => ({
    key: `table:${t.id}`, label: t.label, words: "table grid cells rows columns", art: <TableArt look={t.look} />,
    make: (p) => {
      const table = makeTable(4, 3, p.width / 2, p.height / 2, p.width * 0.6, p.height * 0.4);
      return [{ ...table, ...t.look }];
    },
  })),
}];

/* ——— charts ——— */

const [A, B, C] = CHART_COLORS;
const CHART_ART: Record<ChartType, ReactNode> = {
  column: <><path d="M10,52h12v-24h-12zM30,52h12v-38h-12zM50,52h12v-30h-12zM70,52h12v-46h-12z" fill={A} /></>,
  stacked: <><path d="M10,52h12v-18h-12zM30,52h12v-22h-12zM50,52h12v-16h-12zM70,52h12v-26h-12z" fill={A} /><path d="M10,32h12v-10h-12zM30,28h12v-14h-12zM50,34h12v-12h-12zM70,24h12v-18h-12z" fill={B} /></>,
  bar: <path d="M8,6h50v9h-50zM8,20h72v9h-72zM8,34h36v9h-36zM8,48h60v9h-60z" fill={A} />,
  line: <><path d="M8,44L28,28L48,36L68,14L84,20" stroke={A} strokeWidth="3.5" fill="none" strokeLinejoin="round" /><path d="M8,52L28,46L48,50L68,38L84,34" stroke={B} strokeWidth="3.5" fill="none" strokeLinejoin="round" /></>,
  area: <><path d="M8,54V40L28,26L48,34L68,12L84,20V54Z" fill={A} opacity=".35" /><path d="M8,40L28,26L48,34L68,12L84,20" stroke={A} strokeWidth="3" fill="none" /></>,
  pie: <><circle cx="46" cy="30" r="26" fill={A} /><path d="M46,30V4A26,26 0 0 1 70.7,38Z" fill={B} /><path d="M46,30L70.7,38A26,26 0 0 1 46,56Z" fill={C} /></>,
  donut: <><circle cx="46" cy="30" r="20" fill="none" stroke={A} strokeWidth="11" /><path d="M46,10A20,20 0 0 1 65,36" fill="none" stroke={B} strokeWidth="11" /></>,
  progress: <>{[12, 28, 44].map((y, i) => <g key={y}><rect x="8" y={y} width="76" height="7" rx="3.5" fill="currentColor" opacity=".15" /><rect x="8" y={y} width={[56, 34, 66][i]} height="7" rx="3.5" fill={[A, B, C][i]} /></g>)}</>,
};

const charts: LibrarySection[] = [{
  title: "Charts",
  items: CHART_KINDS.map((c) => ({
    key: `chart:${c.id}`, label: c.label, words: "chart graph data", art: <svg viewBox="0 0 92 60" className="w-full">{CHART_ART[c.id]}</svg>,
    make: (p) => {
      const round = c.id === "pie" || c.id === "donut";
      return [makeChart(c.id, p.width / 2, p.height / 2, Math.min(p.width * 0.8, unit(p) * (round ? 0.7 : 0.85)), unit(p) * 0.55)];
    },
  })),
}];

/* ——— frames, photo grids, sticky notes and icons ——— */

// Shape sections whose outlines make good photo frames (skip arrows, banners, signs, flowchart…).
const FRAME_SHAPE_SECTIONS = new Set(["Basic shapes", "Soft shapes", "Organic and patterns", "Stars and badges"]);

// Flat preview of a composite frame preset: each child drawn in the preset's own w×h box.
const presetArt = (pr: FramePreset) => (
  <svg viewBox={`0 0 ${pr.w} ${pr.h}`} className="size-full">
    {pr.children.map((c, i) =>
      c.role === "slot" ? <rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} fill="#d4d4d8" />
      : c.role === "vector" ? <path key={i} d={c.d} transform={`translate(${c.x} ${c.y})`} fill={c.fill ?? "#111319"} />
      : c.shape === "circle" ? <ellipse key={i} cx={c.x + c.w / 2} cy={c.y + c.h / 2} rx={c.w / 2} ry={c.h / 2} fill={c.fill ?? "none"} />
      : <rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} rx={c.r ?? 0} fill={c.fill ?? "none"} />,
    )}
  </svg>
);
const frames: LibrarySection[] = [
  {
    title: "Frames",
    items: FRAME_SHAPES.map((k) => ({
      key: `frame:${k}`, label: `${nameOf(k)} frame`, words: "frame photo mask", art: <span className="block size-full opacity-60">{outline(k)}</span>,
      make: (p) => [makeFrame(k, p.width / 2, p.height / 2, Math.round(unit(p) * 0.38))],
    })),
  },
  {
    title: "Photo frames",
    items: FRAME_PRESETS.map((pr) => ({
      key: `preset:${pr.id}`, label: pr.name, words: `frame photo ${pr.name}`, fills: true, art: presetArt(pr),
      make: (p: PageSize) => makeFramePreset(pr, p.width / 2, p.height / 2, Math.round(unit(p) * 0.42)),
    })),
  },
  ...PORTED_SHAPE_SECTIONS.filter((g) => FRAME_SHAPE_SECTIONS.has(g.title)).map((g) => ({
    title: `${g.title} frames`,
    items: g.items.map((sh) => ({
      key: `vframe:${sh.id}`, label: `${sh.name} frame`, words: `frame photo mask ${sh.name} ${sh.kw}`,
      art: <span className="block size-full opacity-60"><svg viewBox={`0 0 ${sh.w} ${sh.h}`} className="size-full"><path d={sh.d} fill="currentColor" /></svg></span>,
      make: (p: PageSize) => [makeFrameFromPath(sh.d, sh.w, sh.h, p.width / 2, p.height / 2, Math.round(unit(p) * 0.38))],
    })),
  })),
];

const grids: LibrarySection[] = [{
  title: "Photo grids",
  items: PHOTO_GRIDS.map((g) => ({
    key: `grid:${g.id}`, label: g.label, words: "photo grid collage layout", fills: true,
    art: (
      <svg viewBox="0 0 90 60" className="w-full">
        {g.cells.map(([x, y, w, h], i) => <rect key={i} x={x * 90 + 1} y={y * 60 + 1} width={w * 90 - 2} height={h * 60 - 2} rx="1.5" fill="currentColor" opacity=".3" />)}
      </svg>
    ),
    make: (p) => makePhotoGrid(g.id, 0, 0, p.width, p.height, Math.round(unit(p) * 0.015)),
  })),
}];

const stickies: LibrarySection[] = [{
  title: "Sticky notes",
  items: STICKY_COLORS.map((fill, i) => ({
    key: `sticky:${i}`, label: `${STICKY_NAMES[i]} note`, words: "sticky note post-it", art: <span className="block size-full rounded-md shadow-sm" style={{ background: fill }} />,
    make: (p) => [makeSticky(p.width / 2, p.height / 2, Math.max(120, Math.round(unit(p) * 0.24)), fill)],
  })),
}];

const icons: LibrarySection[] = ICONS.map((g) => ({
  title: g.title,
  items: g.items.map(([label, Icon, words = ""]) => ({
    key: `icon:${label}`, label, words: `${words} icon ${g.title}`, art: <Icon className="size-full" strokeWidth={1.75} />,
    make: (p, svg) => {
      const paths = svg ? pathsOf(svg) : [];
      return paths.length ? [{ ...makeVector(paths, 24, 24, p.width / 2, p.height / 2, Math.round(unit(p) * 0.18)), strokeWidth: 1.75, name: label }] : [];
    },
  })),
}));

export const LIBRARY: Record<LibraryView, LibrarySection[]> = { shapes, lines, icons, tables, charts, frames, grids, stickies };

const byKey = new Map(Object.values(LIBRARY).flat().flatMap((s) => s.items).map((i) => [i.key, i]));
export const libraryItem = (key: string) => byKey.get(key);

/** Everything whose name or subject holds every word that was typed. */
export function searchLibrary(q: string, within?: LibraryView): LibrarySection[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const from = within ? LIBRARY[within] : Object.values(LIBRARY).flat();
  return from
    .map((s) => ({ ...s, items: s.items.filter((i) => { const hay = `${i.label} ${i.words}`.toLowerCase(); return words.every((w) => hay.includes(w)); }) }))
    .filter((s) => s.items.length);
}
