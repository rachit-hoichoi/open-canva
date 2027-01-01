import type { TableElement } from "../model/types.ts";
import type { Measure, ParagraphStyle } from "./layout.ts";
import { layoutText } from "./layout.ts";
import type { Op } from "./scene.ts";

const paragraph = (el: TableElement, r: number, c: number): ParagraphStyle => {
  const cell = el.cells[r][c], head = el.headerRow && r === 0;
  return {
    fontFamily: el.fontFamily, fontSize: el.fontSize, fontWeight: cell.bold ?? head ? 700 : 400,
    italic: !!cell.italic, underline: false, strikethrough: false,
    color: cell.color ?? (head ? el.headerColor : el.color), align: cell.align ?? "left",
    lineHeight: 1.3, letterSpacing: 0, textCase: "none", direction: "auto",
  };
};

/** Column edges and row edges in px. A row grows when its text needs the room. */
export function tableGrid(el: TableElement, measure: Measure) {
  const xs = [0], ys = [0];
  for (const c of el.cols) xs.push(xs[xs.length - 1] + c * el.w);
  el.rows.forEach((share, r) => {
    let h = share * el.h;
    el.cells[r]?.forEach((cell, c) => {
      const room = Math.max(1, el.cols[c] * el.w - el.padding * 2);
      h = Math.max(h, layoutText(cell.text || " ", undefined, paragraph(el, r, c), room, measure).height + el.padding * 2);
    });
    ys.push(ys[ys.length - 1] + h);
  });
  return { xs, ys, width: xs[xs.length - 1], height: ys[ys.length - 1] };
}

export function cellFill(el: TableElement, r: number, c: number): string {
  const body = el.headerRow ? r - 1 : r;
  return el.cells[r][c].fill ?? (el.headerRow && r === 0 ? el.headerFill : body % 2 === 1 && el.altFill ? el.altFill : el.fill);
}

/** The words of a cell laid out, and where the block starts so that it sits in the middle of its row. */
export function cellText(el: TableElement, g: ReturnType<typeof tableGrid>, r: number, c: number, measure: Measure) {
  const lay = layoutText(el.cells[r][c].text || " ", undefined, paragraph(el, r, c), Math.max(1, g.xs[c + 1] - g.xs[c] - el.padding * 2), measure);
  return { lay, top: (g.ys[r + 1] - g.ys[r] - lay.height) / 2 };
}

export function tableOps(el: TableElement, measure: Measure): Op[] {
  const g = tableGrid(el, measure);
  const ops: Op[] = [];
  el.cells.forEach((row, r) => row.forEach((_, c) => {
    ops.push({ t: "rect", x: g.xs[c], y: g.ys[r], w: g.xs[c + 1] - g.xs[c], h: g.ys[r + 1] - g.ys[r], r: 0, fill: cellFill(el, r, c) });
  }));
  if (el.borderWidth) {
    const lines = [...g.xs.map((x) => `M${x} 0 V${g.height}`), ...g.ys.map((y) => `M0 ${y} H${g.width}`)].join(" ");
    ops.push({ t: "path", d: lines, box: [0, 0, g.width, g.height], stroke: { color: el.borderColor, width: el.borderWidth } });
  }
  el.cells.forEach((row, r) => row.forEach((cell, c) => {
    if (!cell.text) return;
    const { lay, top: inset } = cellText(el, g, r, c, measure);
    const top = g.ys[r] + inset;
    for (const line of lay.lines) for (const run of line.runs) {
      if (run.text) ops.push({ t: "text", text: run.text, x: g.xs[c] + el.padding + run.x, y: top + line.baseline, width: run.width, font: run.font, spacing: 0, fill: run.color });
    }
  }));
  return ops;
}

const evenly = (n: number) => Array.from({ length: n }, () => 1 / n);
const rescale = (list: number[]) => { const t = list.reduce((a, b) => a + b, 0) || 1; return list.map((v) => v / t); };

/** Add a row or column at `at`; the box grows so existing cells keep their size. */
export function insertLine(el: TableElement, axis: "row" | "col", at: number): Partial<TableElement> {
  if (axis === "row") {
    const cells = [...el.cells];
    cells.splice(at, 0, el.cols.map(() => ({ text: "" })));
    const size = el.rows[Math.min(at, el.rows.length - 1)] ?? 1;
    const rows = [...el.rows]; rows.splice(at, 0, size);
    return { cells, rows: rescale(rows), h: el.h * (1 + size) };
  }
  const cells = el.cells.map((r) => { const n = [...r]; n.splice(at, 0, { text: "" }); return n; });
  const size = el.cols[Math.min(at, el.cols.length - 1)] ?? 1;
  const cols = [...el.cols]; cols.splice(at, 0, size);
  return { cells, cols: rescale(cols) };
}

export function deleteLine(el: TableElement, axis: "row" | "col", at: number): Partial<TableElement> {
  if (axis === "row") {
    if (el.rows.length < 2) return {};
    const rows = el.rows.filter((_, i) => i !== at);
    return { cells: el.cells.filter((_, i) => i !== at), rows: rescale(rows), h: el.h * (1 - el.rows[at]) };
  }
  if (el.cols.length < 2) return {};
  return { cells: el.cells.map((r) => r.filter((_, i) => i !== at)), cols: rescale(el.cols.filter((_, i) => i !== at)) };
}

/** Tab- or comma-separated text, as copied from a spreadsheet. */
export function parseGrid(text: string): string[][] {
  const sep = text.includes("\t") ? "\t" : ",";
  const rows: string[][] = [[]];
  let cell = "", quoted = false;
  const src = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) { rows[rows.length - 1].push(cell.trim()); cell = ""; }
    else if (ch === "\n") { rows[rows.length - 1].push(cell.trim()); cell = ""; rows.push([]); }
    else cell += ch;
  }
  rows[rows.length - 1].push(cell.trim());
  const width = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => [...r, ...Array<string>(width - r.length).fill("")]);
}

export const evenShares = evenly;
