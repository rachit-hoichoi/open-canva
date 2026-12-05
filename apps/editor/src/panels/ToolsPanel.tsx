import { MousePointer2, Pencil, Square, Minus, StickyNote, Type, Signature, Table, X } from "lucide-react";
import { useEditor } from "@/store/editor";
import type { Tool } from "@open-canva/core";

/**
 * Tools is not a 361px panel in Canva — it is a narrow (56px) floating
 * vertical toolbar with a close button. Reproduced here with the same items:
 * Select · Draw · Shapes · Lines · Sticky notes · Text · Signature · Tables.
 */
const TOOLS: { id: Tool; label: string; icon: React.ReactNode; enabled?: boolean }[] = [
  { id: "select", label: "Select", icon: <MousePointer2 />, enabled: true },
  { id: "draw", label: "Draw", icon: <Pencil /> },
  { id: "shape", label: "Shapes", icon: <Square />, enabled: true },
  { id: "line", label: "Lines", icon: <Minus />, enabled: true },
  { id: "sticky", label: "Sticky notes", icon: <StickyNote />, enabled: true },
  { id: "text", label: "Text", icon: <Type />, enabled: true },
  { id: "signature", label: "Signature", icon: <Signature /> },
  { id: "table", label: "Tables", icon: <Table /> },
];

export function ToolsPanel() {
  const tool = useEditor((s) => s.tool);
  const setTool = useEditor((s) => s.setTool);
  const setRail = useEditor((s) => s.setRail);

  return (
    <div className="flex h-full w-14 flex-col items-center gap-1 py-2">
      <button
        onClick={() => setRail(null)}
        aria-label="Close"
        className="grid size-9 place-items-center rounded-xl text-fg-muted hover:bg-[var(--hover-layer)] [&_svg]:size-[18px]"
      >
        <X />
      </button>
      <div className="my-1 h-px w-7 bg-[var(--border)]" />
      {TOOLS.map((t) => (
        <button
          key={t.id}
          onClick={() => t.enabled && setTool(t.id)}
          disabled={!t.enabled}
          title={t.enabled ? t.label : `${t.label} — not implemented`}
          aria-label={t.label}
          aria-pressed={tool === t.id}
          className={`grid size-10 place-items-center rounded-xl transition-colors [&_svg]:size-[20px] disabled:opacity-35 ${
            tool === t.id ? "bg-brand-soft text-brand-text" : "text-fg hover:bg-[var(--hover-layer)]"
          }`}
        >
          {t.icon}
        </button>
      ))}
    </div>
  );
}
