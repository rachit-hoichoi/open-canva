import {
  Bold, Italic, Underline, Strikethrough, CaseSensitive, List, ListOrdered,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, Minus, Plus, Sparkles,
  LayoutPanelTop, Blend, PaintBucket, Palette, Copy, ChevronDown, Wand2, Crop, Trash2,
  AlignVerticalSpaceAround,
} from "lucide-react";
import { useEditor } from "@/store/editor";
import { useSelectedElements } from "@/store/hooks";
import { copyStyle } from "./useShortcuts";
import type { ImageElement, LineElement, ShapeElement, TextElement } from "@open-canva/core";
import { Popover } from "@open-canva/ui";
import { ColorField } from "@/ui/ColorField";
import { FontPicker } from "@/panels/FontPicker";

/**
 * Floating contextual toolbar — 56px tall, pinned under the topbar over the
 * stage, as a rounded pill. Type-specific controls on the left; the universal
 * Animate / Position / Copy-style trio on the right, after a rule. This
 * ordering is what the observed Canva toolbars use.
 */
export function ContextToolbar() {
  const sel = useSelectedElements();
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);

  if (!sel.length) return null;
  const kinds = new Set(sel.map((e) => e.kind));
  const one = sel.length === 1 ? sel[0] : null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-1.5 z-20 flex justify-center px-3">
      {/* 40px band, not a 56px pill: measured on Canva (E-08). Controls inside
          are 32x32 on a 36px pitch. */}
      <div className="pointer-events-auto flex h-10 max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-[var(--raised)] px-1.5 shadow-[var(--shadow-overlay)] scrollbar-none">
        {one?.kind === "text" && <TextControls el={one as TextElement} />}
        {one?.kind === "shape" && <ShapeControls el={one as ShapeElement} />}
        {one?.kind === "line" && <LineControls el={one as LineElement} />}
        {one?.kind === "image" && <ImageControls el={one as ImageElement} />}
        {sel.length > 1 && (
          <span className="px-2 text-[13px] font-medium text-fg-muted">{sel.length} items selected</span>
        )}

        <Divider />

        <Pill onClick={() => setSidePanel("animate")} active={sidePanel === "animate"}>
          <Sparkles className="size-4" /> Animate
        </Pill>
        <Pill onClick={() => setSidePanel("position")} active={sidePanel === "position"}>
          <LayoutPanelTop className="size-4" /> Position
        </Pill>
        <Pill onClick={() => setSidePanel("transparency")} active={sidePanel === "transparency"} title="Transparency">
          <Blend className="size-4" />
        </Pill>
        {/* wrote the literal text "style" to the system clipboard; now feeds ⌥⌘V */}
        <Pill onClick={copyStyle} title="Copy style (paste with ⌥⌘V)">
          <Palette className="size-4" />
        </Pill>
        <Pill onClick={() => useEditor.getState().removeSelected()} title="Delete">
          <Trash2 className="size-4" />
        </Pill>
      </div>
    </div>
  );
}

const Divider = () => <div className="mx-1 h-6 w-px shrink-0 bg-[var(--border)]" />;

function Pill({
  children, onClick, active, title,
}: { children: React.ReactNode; onClick?: () => void; active?: boolean; title?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors ${
        active ? "bg-brand-soft text-brand-text" : "text-fg hover:bg-[var(--hover-layer)]"
      }`}
    >
      {children}
    </button>
  );
}

function Toggle({
  on, onClick, title, children,
}: { on: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={on}
      className={`grid size-8 shrink-0 place-items-center rounded-lg transition-colors [&_svg]:size-[18px] ${
        on ? "bg-brand-soft text-brand-text" : "text-fg hover:bg-[var(--hover-layer)]"
      }`}
    >
      {children}
    </button>
  );
}

function TextControls({ el }: { el: TextElement }) {
  const up = useEditor((s) => s.updateSelected);
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);

  const aligns = [
    { v: "left", icon: <AlignLeft /> },
    { v: "center", icon: <AlignCenter /> },
    { v: "right", icon: <AlignRight /> },
    { v: "justify", icon: <AlignJustify /> },
  ] as const;
  const nextAlign = aligns[(aligns.findIndex((a) => a.v === el.align) + 1) % aligns.length];

  return (
    <>
      <Popover
        width={320}
        trigger={
          <button className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-fg hover:bg-[var(--hover-layer)]">
            <span className="max-w-[128px] truncate">{el.fontFamily}</span>
            <ChevronDown className="size-3.5 opacity-60" />
          </button>
        }
      >
        {() => <FontPicker value={el.fontFamily} onChange={(f) => up({ fontFamily: f } as Partial<TextElement>)} />}
      </Popover>

      <div className="flex h-8 shrink-0 items-center rounded-lg bg-[var(--subtle)]">
        <button
          className="grid size-8 place-items-center rounded-l-lg text-fg hover:bg-[var(--hover-layer)] [&_svg]:size-4"
          onClick={() => up({ fontSize: Math.max(4, el.fontSize - 2) } as Partial<TextElement>)}
          aria-label="Decrease font size"
        >
          <Minus />
        </button>
        <input
          type="number"
          value={Math.round(el.fontSize)}
          onChange={(e) => up({ fontSize: Math.max(4, Number(e.target.value) || 4) } as Partial<TextElement>)}
          aria-label="Font size"
          className="h-8 w-11 bg-transparent text-center text-[13px] font-medium text-fg outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button
          className="grid size-8 place-items-center rounded-r-lg text-fg hover:bg-[var(--hover-layer)] [&_svg]:size-4"
          onClick={() => up({ fontSize: el.fontSize + 2 } as Partial<TextElement>)}
          aria-label="Increase font size"
        >
          <Plus />
        </button>
      </div>

      <ColorField value={el.color} onChange={(c) => up({ color: c } as Partial<TextElement>)} label="Text colour" />

      <Toggle on={el.fontWeight >= 700} onClick={() => up({ fontWeight: el.fontWeight >= 700 ? 400 : 700 } as Partial<TextElement>)} title="Bold"><Bold /></Toggle>
      <Toggle on={el.italic} onClick={() => up({ italic: !el.italic } as Partial<TextElement>)} title="Italic"><Italic /></Toggle>
      <Toggle on={el.underline} onClick={() => up({ underline: !el.underline } as Partial<TextElement>)} title="Underline"><Underline /></Toggle>
      <Toggle on={el.strikethrough} onClick={() => up({ strikethrough: !el.strikethrough } as Partial<TextElement>)} title="Strikethrough"><Strikethrough /></Toggle>
      <Toggle on={el.textCase === "upper"} onClick={() => up({ textCase: el.textCase === "upper" ? "none" : "upper" } as Partial<TextElement>)} title="Uppercase"><CaseSensitive /></Toggle>

      <Toggle on={false} onClick={() => up({ align: nextAlign.v } as Partial<TextElement>)} title={`Align: ${el.align}`}>
        {aligns.find((a) => a.v === el.align)?.icon}
      </Toggle>
      <Toggle
        on={el.listStyle !== "none"}
        onClick={() => up({ listStyle: el.listStyle === "none" ? "bullet" : el.listStyle === "bullet" ? "number" : "none" } as Partial<TextElement>)}
        title="List"
      >
        {el.listStyle === "number" ? <ListOrdered /> : <List />}
      </Toggle>

      {/* Spacing lives behind its own popover, as observed: two sliders that
          were already in the model and already rendered and exported, but
          which nothing in the interface could set. */}
      <Popover
        width={248}
        trigger={
          <button
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] text-fg hover:bg-[var(--hover-layer)]"
            title="Spacing"
          >
            <AlignVerticalSpaceAround className="size-4" /> Spacing
          </button>
        }
      >
        {() => <SpacingPopover el={el} />}
      </Popover>

      <Divider />
      <Pill onClick={() => setSidePanel("effects")} active={sidePanel === "effects"}>
        <Wand2 className="size-4" /> Effects
      </Pill>
    </>
  );
}

/** Letter spacing (em) and line height (multiple), with a reset for each. */
function SpacingPopover({ el }: { el: TextElement }) {
  const up = useEditor((s) => s.updateSelected);
  return (
    <div className="flex flex-col gap-3 p-3">
      <SpacingSlider
        label="Letter spacing"
        min={-20} max={100} step={1}
        // Stored in em; the slider works in hundredths so the step is a
        // sensible size at any font size.
        value={Math.round(el.letterSpacing * 100)}
        display={el.letterSpacing.toFixed(2)}
        onChange={(v) => up({ letterSpacing: v / 100 } as Partial<TextElement>, true)}
        onReset={() => up({ letterSpacing: 0 } as Partial<TextElement>)}
      />
      <SpacingSlider
        label="Line spacing"
        // Step 1, not 5: a template at 1.02 cannot be represented on a
        // coarser scale, so the thumb would snap to 1.00 and report a value
        // the element does not have.
        min={50} max={300} step={1}
        value={Math.round(el.lineHeight * 100)}
        display={el.lineHeight.toFixed(2)}
        onChange={(v) => up({ lineHeight: v / 100 } as Partial<TextElement>, true)}
        onReset={() => up({ lineHeight: 1.25 } as Partial<TextElement>)}
      />
    </div>
  );
}

function SpacingSlider({
  label, min, max, step, value, display, onChange, onReset,
}: {
  label: string; min: number; max: number; step: number;
  value: number; display: string;
  onChange: (v: number) => void; onReset: () => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <button
          className="text-[12px] text-fg-muted hover:text-fg"
          onClick={onReset}
          title={`Reset ${label.toLowerCase()}`}
        >
          {label}
        </button>
        <span className="text-[12px] tabular-nums text-fg">{display}</span>
      </div>
      <input
        type="range"
        min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        // One history entry per drag, not one per pixel of travel.
        onPointerDown={() => useEditor.getState().commit()}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]"
        aria-label={label}
      />
    </div>
  );
}

function ShapeControls({ el }: { el: ShapeElement }) {
  const up = useEditor((s) => s.updateSelected);
  return (
    <>
      <ColorField value={el.fill} onChange={(c) => up({ fill: c } as Partial<ShapeElement>)} label="Fill colour" />
      <ColorField value={el.stroke} onChange={(c) => up({ stroke: c, strokeWidth: el.strokeWidth || 2 } as Partial<ShapeElement>)} label="Border colour" />
      <div className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2">
        <span className="text-[12px] text-fg-muted">Border</span>
        <input
          type="range" min={0} max={40} value={el.strokeWidth}
          onChange={(e) => up({ strokeWidth: Number(e.target.value) } as Partial<ShapeElement>, true)}
          onPointerDown={() => useEditor.getState().commit()}
          className="h-1 w-20 cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]"
          aria-label="Border weight"
        />
      </div>
      <div className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2">
        <span className="text-[12px] text-fg-muted">Corner</span>
        <input
          type="range" min={0} max={120} value={el.cornerRadius}
          onChange={(e) => up({ cornerRadius: Number(e.target.value) } as Partial<ShapeElement>, true)}
          onPointerDown={() => useEditor.getState().commit()}
          className="h-1 w-20 cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]"
          aria-label="Corner radius"
        />
      </div>
    </>
  );
}

function LineControls({ el }: { el: LineElement }) {
  const up = useEditor((s) => s.updateSelected);
  const caps = ["none", "arrow", "dot", "square", "diamond"] as const;
  const cycle = <T,>(arr: readonly T[], v: T) => arr[(arr.indexOf(v) + 1) % arr.length];
  return (
    <>
      <ColorField value={el.stroke} onChange={(c) => up({ stroke: c } as Partial<LineElement>)} label="Line colour" />
      <div className="flex h-8 shrink-0 items-center gap-1.5 px-2">
        <span className="text-[12px] text-fg-muted">Weight</span>
        <input
          type="range" min={1} max={40} value={el.strokeWidth}
          onChange={(e) => up({ strokeWidth: Number(e.target.value) } as Partial<LineElement>, true)}
          onPointerDown={() => useEditor.getState().commit()}
          className="h-1 w-20 cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]"
          aria-label="Line weight"
        />
      </div>
      <Pill onClick={() => up({ strokeStyle: cycle(["solid", "dashed", "dotted"] as const, el.strokeStyle) } as Partial<LineElement>)}>
        {el.strokeStyle}
      </Pill>
      <Pill onClick={() => up({ startCap: cycle(caps, el.startCap) } as Partial<LineElement>)} title="Line start">
        start: {el.startCap}
      </Pill>
      <Pill onClick={() => up({ endCap: cycle(caps, el.endCap) } as Partial<LineElement>)} title="Line end">
        end: {el.endCap}
      </Pill>
      <Pill onClick={() => up({ lineType: cycle(["straight", "elbow", "curved"] as const, el.lineType) } as Partial<LineElement>)} title="Line type">
        {el.lineType}
      </Pill>
    </>
  );
}

function ImageControls({ el }: { el: ImageElement }) {
  const up = useEditor((s) => s.updateSelected);
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);
  return (
    <>
      <Pill onClick={() => setSidePanel("filters")} active={sidePanel === "filters"}>
        <PaintBucket className="size-4" /> Adjust
      </Pill>
      <Pill onClick={() => up({ fit: el.fit === "cover" ? "contain" : el.fit === "contain" ? "fill" : "cover" } as Partial<ImageElement>)}>
        <Crop className="size-4" /> {el.fit}
      </Pill>
      <div className="flex h-8 shrink-0 items-center gap-1.5 px-2">
        <span className="text-[12px] text-fg-muted">Corner</span>
        <input
          type="range" min={0} max={200} value={el.cornerRadius}
          onChange={(e) => up({ cornerRadius: Number(e.target.value) } as Partial<ImageElement>, true)}
          onPointerDown={() => useEditor.getState().commit()}
          className="h-1 w-20 cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]"
          aria-label="Corner radius"
        />
      </div>
    </>
  );
}
