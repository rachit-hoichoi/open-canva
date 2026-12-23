import { useRef, useState } from "react";
import { Minus, Plus, Upload } from "lucide-react";
import {
  CHART_COLORS, deleteLine, insertLine, parseGrid,
  type ChartElement, type TableElement,
} from "@open-canva/core";
import { pasteGrid, withCell } from "@/canvas/TableEditor";
import { useEditor } from "@/store/editor";
import { useSingleSelected } from "@/store/hooks";
import { Check, Heading, fieldClass, softButton, useTyping } from "@/ui/controls";
import { ColorField } from "@/ui/ColorField";

/** The numbers and words behind a table or a chart, laid out as a small spreadsheet. */
export function DataPanel() {
  const el = useSingleSelected();
  if (el?.kind === "table") return <TableData key={el.id} el={el} />;
  if (el?.kind === "chart") return <ChartData key={el.id} el={el} />;
  return <p className="px-2 py-8 text-center text-[13px] text-fg-subtle">Select a table or a chart to edit its data.</p>;
}

/** The same patch through the store: `live` ones join the entry opened when the field was entered. */
const patch = <T,>(id: string, p: Partial<T>, live = false) =>
  useEditor.getState().updateElement(id, p as never, live);

/* ——— the grid ——— */

function Grid({ rows, onCell, onPaste, label }: {
  rows: string[][];
  onCell: (row: number, col: number, text: string) => void;
  onPaste: (row: number, col: number, grid: string[][]) => void;
  label: (row: number, col: number) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const go = (r: number, c: number) => box.current?.querySelector<HTMLInputElement>(`[data-cell="${r}:${c}"]`)?.focus();
  return (
    <div ref={box} className="scrollbar-slim max-h-[46vh] overflow-auto rounded-xl border border-[var(--border)]">
      <table className="border-collapse text-[13px] text-fg">
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} className="border-b border-r border-[var(--border-soft)] p-0">
                  <Cell
                    at={`${i}:${j}`} value={v} label={label(i, j)} head={i === 0 || j === 0}
                    onChange={(t) => onCell(i, j, t)}
                    onPaste={(g) => onPaste(i, j, g)}
                    onStep={(dr, dc) => go(i + dr, j + dc)}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Keeps what is being typed as typed ("1." is on its way to "1.5"), and passes on each change. */
function Cell({ at, value, label, head, onChange, onPaste, onStep }: {
  at: string; value: string; label: string; head: boolean;
  onChange: (t: string) => void; onPaste: (g: string[][]) => void; onStep: (row: number, col: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const typing = useTyping();
  return (
    <input
      data-cell={at} aria-label={label} value={draft ?? value}
      onFocus={() => { typing.onFocus(); setDraft(value); }}
      onBlur={() => setDraft(null)}
      onChange={(e) => { typing.begin(); setDraft(e.target.value); onChange(e.target.value); }}
      onKeyDown={(e) => {
        const step = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        if (step) { onStep(step, 0); e.preventDefault(); }
      }}
      onPaste={(e) => {
        const text = e.clipboardData.getData("text/plain");
        if (!/[\t\n]/.test(text.trim())) return;
        e.preventDefault();
        onPaste(parseGrid(text));
        e.currentTarget.blur();
      }}
      className={`h-8 w-[92px] bg-transparent px-2 outline-none focus:bg-brand-soft ${head ? "font-medium" : ""}`}
    />
  );
}

function CsvButton({ onRows }: { onRows: (g: string[][]) => void }) {
  const pick = () => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = ".csv,.tsv,.txt,text/csv";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const grid = parseGrid(await file.text());
      if (grid.length && grid[0].length) onRows(grid);
      else useEditor.setState({ notice: `${file.name} has no rows in it.` });
    };
    input.click();
  };
  return <button className={`${softButton} w-full`} onClick={pick}><Upload /> Import a CSV file</button>;
}

/** "Rows  − 4 +" */
function Count({ label, n, min, max, onAdd, onRemove }: {
  label: string; n: number; min: number; max: number; onAdd: () => void; onRemove: () => void;
}) {
  const b = "grid size-7 place-items-center rounded-lg text-fg hover:bg-[var(--hover-layer)] disabled:opacity-35 [&_svg]:size-3.5";
  return (
    <div className="flex items-center justify-between rounded-xl border border-[var(--border)] py-1 pl-3 pr-1 text-[13px]">
      <span className="text-fg-muted">{label}</span>
      <span className="flex items-center">
        <button className={b} disabled={n <= min} onClick={onRemove} aria-label={`Remove from ${label.toLowerCase()}`}><Minus /></button>
        <span className="w-6 text-center tabular-nums text-fg">{n}</span>
        <button className={b} disabled={n >= max} onClick={onAdd} aria-label={`Add to ${label.toLowerCase()}`}><Plus /></button>
      </span>
    </div>
  );
}

/* ——— tables ——— */

function TableData({ el }: { el: TableElement }) {
  const up = (p: Partial<TableElement>, live = false) => patch<TableElement>(el.id, p, live);
  return (
    <div className="space-y-4">
      <Grid
        rows={el.cells.map((r) => r.map((c) => c.text))}
        label={(r, c) => `Row ${r + 1}, column ${c + 1}`}
        onCell={(r, c, text) => up(withCell(el, r, c, { text }), true)}
        onPaste={(r, c, g) => up(pasteGrid(el, r, c, g))}
      />
      <div className="grid grid-cols-2 gap-2">
        <Count label="Rows" n={el.rows.length} min={1} max={100} onAdd={() => up(insertLine(el, "row", el.rows.length))} onRemove={() => up(deleteLine(el, "row", el.rows.length - 1))} />
        <Count label="Columns" n={el.cols.length} min={1} max={30} onAdd={() => up(insertLine(el, "col", el.cols.length))} onRemove={() => up(deleteLine(el, "col", el.cols.length - 1))} />
      </div>
      <Check label="First row is a heading" checked={el.headerRow} onChange={(headerRow) => up({ headerRow })} />
      <CsvButton onRows={(g) => up(pasteGrid(el, 0, 0, g))} />
      <p className="text-[12px] text-fg-subtle">Cells copied from a spreadsheet can be pasted straight into a cell above.</p>
    </div>
  );
}

/* ——— charts ——— */

const MAX_SERIES = 8, MAX_LABELS = 60;
/** "1,240", "45%" and "£12" are all numbers to a person. */
/** The first number in what was typed: "£1,200", "12 euros" and "-5.5%" all count. */
const num = (t: string) => {
  const n = Number(/-?\d*\.?\d+(e[+-]?\d+)?/i.exec(t.replace(/,/g, ""))?.[0]);
  return Number.isFinite(n) ? n : 0;
};

/** Rows of text as chart data: names along the top, labels down the side. */
function fromGrid(el: ChartElement, g: string[][]): Partial<ChartElement> {
  const [head, ...body] = g;
  const rows = body.slice(0, MAX_LABELS), n = Math.min(MAX_SERIES, Math.max(1, head.length - 1));
  return {
    labels: rows.map((r) => r[0] ?? ""),
    series: Array.from({ length: n }, (_, i) => ({
      name: head[i + 1]?.trim() || `Series ${i + 1}`,
      color: el.series[i]?.color ?? CHART_COLORS[i % CHART_COLORS.length],
      values: rows.map((r) => num(r[i + 1] ?? "")),
    })),
  };
}

function ChartData({ el }: { el: ChartElement }) {
  const up = (p: Partial<ChartElement>, live = false) => patch<ChartElement>(el.id, p, live);
  const typing = useTyping();
  // a pie, a ring and progress bars show one set of numbers, coloured by label
  const parts = el.chart === "pie" || el.chart === "donut" || el.chart === "progress";
  const shown = parts ? el.series.slice(0, 1) : el.series;
  const grid = [["", ...shown.map((s) => s.name)], ...el.labels.map((l, i) => [l, ...shown.map((s) => String(s.values[i] ?? 0))])];

  const setCell = (r: number, c: number, text: string) => {
    if (r === 0 && c === 0) return;
    if (r === 0) return up({ series: el.series.map((s, i) => (i === c - 1 ? { ...s, name: text } : s)) }, true);
    if (c === 0) return up({ labels: el.labels.map((l, i) => (i === r - 1 ? text : l)) }, true);
    up({ series: el.series.map((s, i) => (i === c - 1 ? { ...s, values: el.labels.map((_, n) => (n === r - 1 ? num(text) : s.values[n] ?? 0)) } : s)) }, true);
  };
  const paste = (r: number, c: number, g: string[][]) => {
    const full = [["", ...el.series.map((s) => s.name)], ...el.labels.map((l, i) => [l, ...el.series.map((s) => String(s.values[i] ?? 0))])];
    g.forEach((row, i) => row.forEach((v, j) => {
      while (full.length <= r + i) full.push([]);
      full[r + i][c + j] = v;
    }));
    const width = Math.max(...full.map((x) => x.length));
    up(fromGrid(el, full.map((x) => Array.from({ length: width }, (_, i) => x[i] ?? ""))));
  };

  const colours = parts
    ? el.labels.slice(0, 12).map((name, i) => ({ name: name || `Part ${i + 1}`, color: el.palette[i % el.palette.length], set: (color: string, live?: boolean) => up({ palette: Array.from({ length: Math.max(el.palette.length, i + 1) }, (_, n) => (n === i ? color : el.palette[n % el.palette.length])) }, live) }))
    : el.series.map((s, i) => ({ name: s.name || `Series ${i + 1}`, color: s.color, set: (color: string, live?: boolean) => up({ series: el.series.map((x, n) => (n === i ? { ...x, color } : x)) }, live) }));

  return (
    <div className="space-y-4">
      <label className="block">
        <Heading>Title</Heading>
        <input
          className={fieldClass} value={el.title} placeholder="No title"
          onFocus={typing.onFocus} onChange={(e) => { typing.begin(); up({ title: e.target.value }, true); }}
        />
      </label>
      <Grid
        rows={grid} onCell={setCell} onPaste={paste}
        label={(r, c) => (r === 0 && c === 0 ? "Corner, unused" : r === 0 ? `Name of series ${c}` : c === 0 ? `Label ${r}` : `${el.series[c - 1]?.name ?? ""} at ${el.labels[r - 1] ?? ""}`)}
      />
      <div className="grid grid-cols-2 gap-2">
        <Count
          label="Labels" n={el.labels.length} min={1} max={MAX_LABELS}
          onAdd={() => up({ labels: [...el.labels, `Label ${el.labels.length + 1}`], series: el.series.map((s) => ({ ...s, values: [...s.values, 0] })) })}
          onRemove={() => up({ labels: el.labels.slice(0, -1), series: el.series.map((s) => ({ ...s, values: s.values.slice(0, el.labels.length - 1) })) })}
        />
        {!parts && (
          <Count
            label="Series" n={el.series.length} min={1} max={MAX_SERIES}
            onAdd={() => up({ series: [...el.series, { name: `Series ${el.series.length + 1}`, color: CHART_COLORS[el.series.length % CHART_COLORS.length], values: el.labels.map(() => 0) }] })}
            onRemove={() => up({ series: el.series.slice(0, -1) })}
          />
        )}
      </div>
      <section>
        <Heading>Colours</Heading>
        <div className="space-y-1">
          {colours.map((c, i) => (
            <div key={i} className="flex items-center justify-between gap-2 text-[13px] text-fg">
              <span className="min-w-0 truncate">{c.name}</span>
              <ColorField value={c.color} onChange={c.set} label={`Colour of ${c.name}`} />
            </div>
          ))}
        </div>
      </section>
      <section>
        <Check label="Legend" checked={el.showLegend} onChange={(showLegend) => up({ showLegend })} />
        <Check label="Values" checked={el.showValues} onChange={(showValues) => up({ showValues })} />
        {!parts && <Check label="Grid lines" checked={el.showGrid} onChange={(showGrid) => up({ showGrid })} />}
      </section>
      <CsvButton
        onRows={(g) => (g.length > 1
          ? up(fromGrid(el, g))
          : useEditor.setState({ notice: "A chart needs a row of names and at least one row of numbers under it." }))}
      />
    </div>
  );
}
