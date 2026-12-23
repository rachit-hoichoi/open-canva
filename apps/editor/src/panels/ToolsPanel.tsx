import { Eraser, Highlighter, MousePointer2, MoveRight, Pencil, PenLine, Minus, Signature, Spline, Square, StickyNote, Table, Type, X, CornerDownRight } from "lucide-react";
import { STICKY_COLORS, STICKY_NAMES, shapePath, type ShapeKind, type Tool } from "@open-canva/core";
import { useEditor, type PenKind } from "@/store/editor";
import { ColorField } from "@/ui/ColorField";
import { track } from "@/ui/controls";

/**
 * Tools is a narrow bar rather than a full panel. A tool that has settings
 * shows them in a card beside the bar, so the page keeps its room.
 */
const TOOLS: { id: Tool; label: string; key?: string; icon: React.ReactNode }[] = [
  { id: "select", label: "Select", key: "V", icon: <MousePointer2 /> },
  { id: "draw", label: "Draw", key: "D", icon: <Pencil /> },
  { id: "shape", label: "Shapes", key: "R", icon: <Square /> },
  { id: "line", label: "Lines", key: "L", icon: <Minus /> },
  { id: "sticky", label: "Sticky notes", key: "S", icon: <StickyNote /> },
  { id: "text", label: "Text", key: "T", icon: <Type /> },
  { id: "signature", label: "Signature", icon: <Signature /> },
  { id: "table", label: "Tables", icon: <Table /> },
];

export function ToolsPanel() {
  const tool = useEditor((s) => s.tool);
  const setTool = useEditor((s) => s.setTool);
  const setRail = useEditor((s) => s.setRail);

  return (
    <div className="relative flex h-full w-14 flex-col items-center gap-1 py-2">
      <button
        onClick={() => { setTool("select"); setRail(null); }}
        aria-label="Close"
        className="grid size-9 place-items-center rounded-xl text-fg-muted hover:bg-[var(--hover-layer)] [&_svg]:size-[18px]"
      >
        <X />
      </button>
      <div className="my-1 h-px w-7 bg-[var(--border)]" />
      {TOOLS.map((t) => (
        <button
          key={t.id}
          onClick={() => setTool(t.id)}
          title={t.key ? `${t.label} (${t.key})` : t.label}
          aria-label={t.label}
          aria-pressed={tool === t.id}
          className={`grid size-10 place-items-center rounded-xl transition-colors [&_svg]:size-[20px] ${
            tool === t.id ? "bg-brand-soft text-brand-text" : "text-fg hover:bg-[var(--hover-layer)]"
          }`}
        >
          {t.icon}
        </button>
      ))}
    </div>
  );
}

/* ——— the settings of the tool in hand ——— */

const PENS: { id: PenKind; label: string; icon: React.ReactNode; width: number; color?: string }[] = [
  { id: "pen", label: "Pen", icon: <PenLine />, width: 6 },
  { id: "marker", label: "Marker", icon: <Pencil />, width: 16 },
  { id: "highlighter", label: "Highlighter", icon: <Highlighter />, width: 36, color: "#ffe14d" },
  { id: "eraser", label: "Eraser", icon: <Eraser />, width: 24 },
];
const SHAPES: ShapeKind[] = ["rect", "rounded", "circle", "triangle", "diamond", "hexagon", "star5", "arrow-right", "speech", "heart"];
const LINES = [["straight", "Straight", <Minus key="s" />], ["elbow", "Corner", <CornerDownRight key="e" />], ["curved", "Curved", <Spline key="c" />]] as const;
const HELP: Partial<Record<Tool, string>> = {
  shape: "Click or drag on the page. Hold Shift for equal sides.",
  line: "Drag on the page. Hold Shift to keep it level.",
  sticky: "Click where the note should go.",
  text: "Click where the text should start.",
  table: "Click for a table, or drag to size it.",
};

const chip = (on: boolean) => `grid size-9 place-items-center rounded-lg transition-colors [&_svg]:size-[18px] ${on ? "bg-brand-soft text-brand-text" : "text-fg hover:bg-[var(--hover-layer)]"}`;

/** Floats over the canvas while a tool is in hand, whichever way it was picked up. */
export function ToolOptions() {
  const tool = useEditor((s) => s.tool);
  const pen = useEditor((s) => s.pen);
  const shapeTool = useEditor((s) => s.shapeTool);
  const lineTool = useEditor((s) => s.lineTool);
  const stickyColor = useEditor((s) => s.stickyColor);
  const setTool = useEditor((s) => s.setTool);
  if (tool === "select" || tool === "signature") return null;
  const set = useEditor.setState;

  return (
    <div
      role="toolbar" aria-label="Tool settings"
      className="absolute left-1/2 top-3 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center gap-1 rounded-2xl border border-[var(--border)] bg-[var(--raised)] p-1.5 text-[13px] text-fg shadow-[var(--shadow-overlay)]"
    >
      {tool === "draw" && (
        <>
          {PENS.map((p) => (
            <button
              key={p.id} title={p.label} aria-label={p.label} aria-pressed={pen.kind === p.id} className={chip(pen.kind === p.id)}
              onClick={() => set({ pen: { kind: p.id, width: p.width, color: p.color ?? (pen.kind === "highlighter" ? "#111319" : pen.color) } })}
            >
              {p.icon}
            </button>
          ))}
          <label className="flex items-center gap-2 px-2 text-fg-muted">
            Size
            <input
              type="range" min={1} max={100} value={pen.width} aria-valuetext={`${pen.width} pixels`}
              onChange={(e) => set({ pen: { ...pen, width: Number(e.target.value) } })} className={`${track} w-24`}
            />
            <span className="w-6 tabular-nums">{pen.width}</span>
          </label>
          {pen.kind !== "eraser" && <ColorField value={pen.color} onChange={(color) => set({ pen: { ...pen, color } })} label="Pen colour" />}
        </>
      )}
      {tool === "shape" && SHAPES.map((k) => (
        <button key={k} title={k} aria-label={k} aria-pressed={shapeTool === k} className={chip(shapeTool === k)} onClick={() => set({ shapeTool: k })}>
          <svg viewBox="0 0 100 100"><path d={shapePath(k)} fill="currentColor" /></svg>
        </button>
      ))}
      {tool === "line" && (
        <>
          {LINES.map(([type, label, icon]) => (
            <button key={type} title={label} aria-label={label} aria-pressed={lineTool.type === type} className={chip(lineTool.type === type)} onClick={() => set({ lineTool: { ...lineTool, type } })}>
              {icon}
            </button>
          ))}
          <button title="Arrow head" aria-label="Arrow head" aria-pressed={lineTool.arrow} className={chip(lineTool.arrow)} onClick={() => set({ lineTool: { ...lineTool, arrow: !lineTool.arrow } })}>
            <MoveRight />
          </button>
        </>
      )}
      {tool === "sticky" && STICKY_COLORS.map((c, i) => (
        <button
          key={c} aria-label={`${STICKY_NAMES[i]} note`} aria-pressed={stickyColor === c} onClick={() => set({ stickyColor: c })}
          className={`size-7 rounded-md border border-[var(--border)] ${stickyColor === c ? "ring-2 ring-[var(--brand)] ring-offset-2 ring-offset-[var(--raised)]" : ""}`} style={{ background: c }}
        />
      ))}
      {HELP[tool] && <span className="px-2 text-fg-muted max-md:hidden">{HELP[tool]}</span>}
      <button className="h-9 rounded-lg px-3 font-medium hover:bg-[var(--hover-layer)]" onClick={() => setTool("select")}>Done</button>
    </div>
  );
}
