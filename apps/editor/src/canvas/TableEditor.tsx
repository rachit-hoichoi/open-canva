import { useEffect, useRef } from "react";
import { cellFill, cellText, insertLine, parseGrid, tableGrid, type AnyElement, type TableCell, type TableElement } from "@open-canva/core";
import { measure } from "@open-canva/render";
import { useEditor } from "@/store/editor";
import { boxStyle, useFontsVersion } from "./ElementView";

/** Which cell a point in the table's own box falls in. */
export function cellAt(el: TableElement, x: number, y: number) {
  const g = tableGrid(el, measure);
  const find = (lines: number[], v: number) => {
    const i = lines.findIndex((_, k) => k > 0 && v < lines[k]);
    return Math.max(0, i < 0 ? lines.length - 2 : i - 1);
  };
  return { row: find(g.ys, y), col: find(g.xs, x) };
}

/** Change one cell, keeping every other cell the same object. */
export function withCell(el: TableElement, row: number, col: number, patch: Partial<TableCell>): Partial<TableElement> {
  return { cells: el.cells.map((r, i) => (i === row ? r.map((c, j) => (j === col ? { ...c, ...patch } : c)) : r)) };
}

/** Lay pasted rows over the table from one cell on, growing it when they do not fit. */
export function pasteGrid(el: TableElement, row: number, col: number, grid: string[][]): Partial<TableElement> {
  let t = el;
  const width = Math.max(...grid.map((r) => r.length));
  while (t.rows.length < row + grid.length && t.rows.length < 100) t = { ...t, ...insertLine(t, "row", t.rows.length) };
  while (t.cols.length < col + width && t.cols.length < 30) t = { ...t, ...insertLine(t, "col", t.cols.length) };
  const cells = t.cells.map((r, i) => r.map((c, j) => {
    const v = grid[i - row]?.[j - col];
    return v === undefined ? c : { ...c, text: v };
  }));
  return { cells, rows: t.rows, cols: t.cols, w: t.w, h: t.h };
}

/** Typing in the active cell, and the lines between rows and columns. */
export function TableEditor({ el, zoom }: { el: TableElement; zoom: number }) {
  const cell = useEditor((s) => s.cell);
  useFontsVersion();
  const area = useRef<HTMLTextAreaElement>(null);
  const typed = useRef("");
  const line = useRef<{ axis: "row" | "col"; i: number; at: number; el: TableElement } | null>(null);
  const g = tableGrid(el, measure);
  const row = Math.min(cell?.row ?? 0, el.rows.length - 1), col = Math.min(cell?.col ?? 0, el.cols.length - 1);
  const key = `${row}:${col}`;
  const patch = (p: Partial<TableElement>, transient = false) => useEditor.getState().updateElement(el.id, p as Partial<AnyElement>, transient);
  const go = (r: number, c: number) => useEditor.setState({ cell: { row: r, col: c } });

  useEffect(() => { if (cell) { area.current?.focus({ preventScroll: true }); area.current?.select(); } }, [key, !!cell]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cell) return null;
  const c = el.cells[row][col];
  const head = el.headerRow && row === 0;

  const drag = (axis: "row" | "col", i: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation(); e.preventDefault();
      useEditor.getState().commit();
      line.current = { axis, i, at: axis === "col" ? e.clientX : e.clientY, el };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = line.current;
      if (!d) return;
      e.stopPropagation();
      const sizes = [...(axis === "col" ? d.el.cols : d.el.rows)];
      const full = axis === "col" ? d.el.w : d.el.h;
      const move = ((axis === "col" ? e.clientX : e.clientY) - d.at) / zoom / full;
      const pair = sizes[i] + sizes[i + 1], min = Math.min(0.03, pair / 3);
      sizes[i] = Math.min(pair - min, Math.max(min, sizes[i] + move));
      sizes[i + 1] = pair - sizes[i];
      patch(axis === "col" ? { cols: sizes } : { rows: sizes }, true);
    },
    onPointerUp: (e: React.PointerEvent) => { e.stopPropagation(); line.current = null; },
  });
  const grip = 10 / zoom;

  return (
    <div style={{ ...boxStyle(el), pointerEvents: "none", zIndex: 6 }}>
      <textarea
        ref={area}
        value={c.text}
        aria-label={`Row ${row + 1}, column ${col + 1}`}
        spellCheck={false}
        onChange={(e) => {
          if (typed.current !== key) { useEditor.getState().commit(); typed.current = key; }
          patch(withCell(el, row, col, { text: e.target.value }), true);
        }}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text/plain");
          if (!/[\t]/.test(text)) return; // one value: an ordinary paste
          e.preventDefault();
          patch(pasteGrid(el, row, col, parseGrid(text)));
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          const n = el.cols.length;
          if (e.key === "Escape") { e.preventDefault(); useEditor.setState({ cell: null }); }
          else if (e.key === "Tab") {
            e.preventDefault();
            const at = row * n + col + (e.shiftKey ? -1 : 1);
            if (at < 0) return;
            if (at >= el.rows.length * n) patch(insertLine(el, "row", el.rows.length));
            go(Math.floor(at / n), at % n);
          } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
            e.preventDefault();
            typed.current = "";
            const s = useEditor.getState();
            if (e.shiftKey) s.redo(); else s.undo();
          }
        }}
        style={{
          position: "absolute", left: g.xs[col], top: g.ys[row], width: g.xs[col + 1] - g.xs[col], height: g.ys[row + 1] - g.ys[row],
          boxSizing: "border-box", padding: `${cellText(el, g, row, col, measure).top}px ${el.padding}px 0`, margin: 0, border: "none", resize: "none", overflow: "hidden", pointerEvents: "auto",
          outline: `${2 / zoom}px solid var(--brand)`, background: cellFill(el, row, col) === "transparent" ? "#fff" : cellFill(el, row, col),
          color: c.color ?? (head ? el.headerColor : el.color), fontFamily: `"${el.fontFamily}", Inter, sans-serif`, fontSize: el.fontSize,
          fontWeight: c.bold ?? head ? 700 : 400, fontStyle: c.italic ? "italic" : "normal", textAlign: c.align ?? "left", lineHeight: 1.3,
        }}
      />
      {g.xs.slice(1, -1).map((x, i) => (
        <div
          key={`c${i}`} {...drag("col", i)} aria-label={`Resize column ${i + 1}`}
          style={{ position: "absolute", left: x - grip / 2, top: 0, width: grip, height: g.height, cursor: "col-resize", pointerEvents: "auto" }}
        />
      ))}
      {g.ys.slice(1, -1).map((y, i) => (
        <div
          key={`r${i}`} {...drag("row", i)} aria-label={`Resize row ${i + 1}`}
          style={{ position: "absolute", left: 0, top: y - grip / 2, height: grip, width: g.width, cursor: "row-resize", pointerEvents: "auto" }}
        />
      ))}
    </div>
  );
}
