import { Blend, Copy, Group, LayoutPanelTop, Palette, Sparkles, Trash2, Ungroup } from "lucide-react";
import { useEditor } from "@/store/editor";
import { useSelectedElements } from "@/store/hooks";
import { copyStyle } from "./useShortcuts";
import type { AnyElement } from "@open-canva/core";
import { Divider, Pill, Toggle } from "@/ui/controls";
import {
  ChartControls, FrameControls, ImageControls, LineControls, ShapeControls,
  TableControls, TextControls, VectorControls, VideoControls,
} from "./ElementControls";

/**
 * Floating contextual toolbar, pinned under the topbar over the stage, as a
 * rounded pill. Type-specific controls on the left; the universal Animate /
 * Position / Copy-style trio on the right, after a rule. This ordering is what
 * the observed Canva toolbars use.
 */
export function ContextToolbar() {
  const sel = useSelectedElements();
  const viewing = useEditor((s) => s.viewing);
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);
  if (viewing || !sel.length) return null;

  const store = useEditor.getState();
  const same = sel.every((e) => e.kind === sel[0].kind);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-1.5 z-20 flex justify-center px-3">
      {/* 40px band, not a 56px pill: measured on Canva (E-08). Controls inside
          are 32x32 on a 36px pitch. */}
      <div className="pointer-events-auto flex h-10 max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-[var(--raised)] px-1.5 shadow-[var(--shadow-overlay)] scrollbar-none">
        {same && <Controls el={sel[0]} many={sel.length > 1} />}
        {sel.length > 1 && (
          <>
            <span className="whitespace-nowrap px-2 text-[13px] font-medium text-fg-muted">{sel.length} selected</span>
            <Pill onClick={() => store.groupSelection()}><Group /> Group</Pill>
          </>
        )}
        {sel.length === 1 && sel[0].kind === "group" && (
          <Pill onClick={() => store.ungroupSelection()}><Ungroup /> Ungroup</Pill>
        )}

        <Divider />

        <Pill onClick={() => setSidePanel("animate")} active={sidePanel === "animate"}><Sparkles /> Animate</Pill>
        <Pill onClick={() => setSidePanel("position")} active={sidePanel === "position"}><LayoutPanelTop /> Position</Pill>
        <Toggle on={sidePanel === "transparency"} onClick={() => setSidePanel("transparency")} title="Transparency"><Blend /></Toggle>
        {/* wrote the literal text "style" to the system clipboard; now feeds ⌥⌘V */}
        <Toggle onClick={copyStyle} title="Copy style (paste with ⌥⌘V)"><Palette /></Toggle>
        <Toggle onClick={() => store.duplicateSelected()} title="Duplicate"><Copy /></Toggle>
        <Toggle onClick={() => store.removeSelected()} title="Delete"><Trash2 /></Toggle>
      </div>
    </div>
  );
}

/** Controls for one element, or for several of the same kind at once. */
function Controls({ el, many }: { el: AnyElement; many: boolean }) {
  switch (el.kind) {
    case "text": return <TextControls el={el} />;
    case "shape": return <ShapeControls el={el} />;
    case "line": return <LineControls el={el} />;
    case "vector": return <VectorControls el={el} />;
    case "image": return <ImageControls el={el} many={many} />;
    case "video": return many ? null : <VideoControls el={el} />;
    case "frame": return many ? null : <FrameControls el={el} />;
    case "table": return many ? null : <TableControls el={el} />;
    case "chart": return many ? null : <ChartControls el={el} />;
    default: return null;
  }
}
