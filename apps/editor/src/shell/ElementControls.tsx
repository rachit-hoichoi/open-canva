import { useState } from "react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, AlignVerticalSpaceAround, Bold, CaseSensitive,
  ChevronDown, Crop, Eraser, FlipHorizontal2, FlipVertical2, ImageOff, Italic, Link2, List, ListOrdered,
  Minus, Pause, Play, Plus, Rows3, Columns3, Scissors, SlidersHorizontal, Strikethrough, Table2, Underline,
  Volume2, VolumeX, Wand2, Repeat,
} from "lucide-react";
import {
  CHART_KINDS, deleteLine, formatTime, insertLine,
  type AnyElement, type ChartElement, type ChartType, type FrameElement, type ImageElement, type LineElement,
  type ShapeElement, type TableCell, type TableElement, type TextElement, type VectorElement, type VideoElement,
} from "@open-canva/core";
import { Menu, Popover, type MenuEntry } from "@open-canva/ui";
import { run } from "@open-canva/render";
import { useEditor } from "@/store/editor";
import { useCurrentPage } from "@/store/hooks";
import { LinkForm } from "@/canvas/QuickActions";
import { withCell } from "@/canvas/TableEditor";
import { toggleStyle, useActiveStyle } from "@/lib/textStyle";
import { putAsset } from "@/lib/assets";
import { pictureFile } from "@/lib/importFiles";
import { FontPicker } from "@/panels/FontPicker";
import { ColorField } from "@/ui/ColorField";
import { BarSlider, Check, Divider, mainButton, Pill, Slider, Toggle } from "@/ui/controls";

/** Write to every selected element. A slider passes `live`, having committed on press. */
function patch<T extends AnyElement>(p: Partial<T>, live = false) {
  useEditor.getState().updateSelected(p as Partial<AnyElement>, live);
}
const cycle = <T,>(all: readonly T[], now: T) => all[(all.indexOf(now) + 1) % all.length];

function FontButton({ value, onChange }: { value: string; onChange: (f: string) => void }) {
  return (
    <Popover width={320} trigger={<Pill title="Font"><span className="max-w-[128px] truncate">{value}</span><ChevronDown className="opacity-60" /></Pill>}>
      {() => <FontPicker value={value} onChange={onChange} />}
    </Popover>
  );
}

function SizeBox({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  // typed freely and applied when finished: "1" on the way to "120" is not a size
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    const v = Number(draft);
    if (draft !== null && v > 0) onChange(Math.min(2000, Math.max(4, v)));
    setDraft(null);
  };
  const edge = "grid size-8 place-items-center text-fg hover:bg-[var(--hover-layer)] [&_svg]:size-4";
  return (
    <div className="flex h-8 shrink-0 items-center overflow-hidden rounded-lg bg-[var(--subtle)]">
      <button className={edge} onClick={() => onChange(Math.max(4, value - 2))} aria-label="Decrease font size"><Minus /></button>
      <input
        inputMode="decimal" aria-label="Font size" value={draft ?? String(Math.round(value))}
        onChange={(e) => setDraft(e.target.value)} onBlur={finish} onFocus={(e) => e.target.select()}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setDraft(null); e.stopPropagation(); } }}
        className="h-8 w-11 bg-transparent text-center text-[13px] font-medium text-fg outline-none"
      />
      <button className={edge} onClick={() => onChange(value + 2)} aria-label="Increase font size"><Plus /></button>
    </div>
  );
}

const ALIGN = {
  left: <AlignLeft />, center: <AlignCenter />, right: <AlignRight />, justify: <AlignJustify />,
} as const;

export function TextControls({ el }: { el: TextElement }) {
  const style = useActiveStyle() ?? el;
  const restyle = useEditor((s) => s.styleText);
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);
  return (
    <>
      <FontButton value={style.fontFamily} onChange={(fontFamily) => restyle({ fontFamily })} />
      <SizeBox value={style.fontSize} onChange={(fontSize) => restyle({ fontSize })} />
      <ColorField value={style.color} onChange={(color, live) => restyle({ color }, live)} label="Text colour" />

      <Toggle on={style.fontWeight >= 600} onClick={() => toggleStyle("bold")} title="Bold"><Bold /></Toggle>
      <Toggle on={style.italic} onClick={() => toggleStyle("italic")} title="Italic"><Italic /></Toggle>
      <Toggle on={style.underline} onClick={() => toggleStyle("underline")} title="Underline"><Underline /></Toggle>
      <Toggle on={style.strikethrough} onClick={() => toggleStyle("strikethrough")} title="Strikethrough"><Strikethrough /></Toggle>
      <Toggle on={el.textCase === "upper"} onClick={() => patch<TextElement>({ textCase: el.textCase === "upper" ? "none" : "upper" })} title="Uppercase"><CaseSensitive /></Toggle>

      <Toggle onClick={() => patch<TextElement>({ align: cycle(["left", "center", "right", "justify"] as const, el.align) })} title={`Align: ${el.align}`}>
        {ALIGN[el.align]}
      </Toggle>
      <Toggle on={el.listStyle !== "none"} onClick={() => patch<TextElement>({ listStyle: cycle(["none", "bullet", "number"] as const, el.listStyle) })} title="List">
        {el.listStyle === "number" ? <ListOrdered /> : <List />}
      </Toggle>
      <Popover width={280} trigger={<Toggle on={!!style.link} title="Link"><Link2 /></Toggle>}>
        {({ close }) => <LinkForm value={style.link ?? ""} onPick={(link) => { restyle({ link }); close(); }} />}
      </Popover>
      <Popover width={248} trigger={<Toggle title="Spacing"><AlignVerticalSpaceAround /></Toggle>}>
        {() => <SpacingForm el={el} />}
      </Popover>
      <Pill onClick={() => setSidePanel("effects")} active={sidePanel === "effects"}><Wand2 /> Effects</Pill>
    </>
  );
}

/** Letter spacing (em), line height (multiple), padding and where the text sits. */
function SpacingForm({ el }: { el: TextElement }) {
  return (
    <div className="flex flex-col gap-3 p-1">
      {/* Stored in em; the slider works in hundredths so the step is a sensible
          size at any font size. */}
      <Slider
        label="Letter spacing" min={-20} max={100} value={Math.round(el.letterSpacing * 100)} display={el.letterSpacing.toFixed(2)}
        onChange={(v) => patch<TextElement>({ letterSpacing: v / 100 }, true)} onReset={() => patch<TextElement>({ letterSpacing: 0 })}
      />
      {/* Step 1, not 5: a template at 1.02 cannot be represented on a coarser
          scale, so the thumb would report a value the element does not have. */}
      <Slider
        label="Line spacing" min={50} max={300} value={Math.round(el.lineHeight * 100)} display={el.lineHeight.toFixed(2)}
        onChange={(v) => patch<TextElement>({ lineHeight: v / 100 }, true)} onReset={() => patch<TextElement>({ lineHeight: 1.25 })}
      />
      <Slider
        label="Padding" min={0} max={200} value={el.padding ?? 0}
        onChange={(v) => patch<TextElement>({ padding: v }, true)} onReset={() => patch<TextElement>({ padding: 0 })}
      />
      <div className="flex items-center justify-between text-[12px] text-fg-muted">
        Anchor text
        <span className="flex gap-1">
          {(["top", "middle", "bottom"] as const).map((v) => (
            <Pill key={v} active={(el.vAlign ?? "top") === v} onClick={() => patch<TextElement>({ vAlign: v })} className="!px-2 !text-[12px] capitalize">{v}</Pill>
          ))}
        </span>
      </div>
      <div className="flex items-center justify-between text-[12px] text-fg-muted">
        Box colour
        <ColorField value={el.fill ?? "transparent"} label="Box colour" onChange={(c, live) => patch<TextElement>({ fill: c === "transparent" ? undefined : c }, live)} />
      </div>
    </div>
  );
}

const STROKES = ["solid", "dashed", "dotted"] as const;

export function ShapeControls({ el }: { el: ShapeElement }) {
  const width = el.strokeWidth;
  return (
    <>
      <ColorField gradient value={el.fill} onChange={(fill, live) => patch<ShapeElement>({ fill }, live)} label="Fill colour" />
      <ColorField value={el.stroke} onChange={(stroke, live) => patch<ShapeElement>({ stroke, strokeWidth: width || 2 }, live)} label="Border colour" />
      <BarSlider label="Border" min={0} max={40} value={width} onChange={(strokeWidth) => patch<ShapeElement>({ strokeWidth }, true)} />
      {width > 0 && <Pill title="Border style" onClick={() => patch<ShapeElement>({ strokeStyle: cycle(STROKES, el.strokeStyle) })} className="capitalize">{el.strokeStyle}</Pill>}
      {(el.shape === "rect" || el.shape === "rounded") && (
        <BarSlider label="Corner" min={0} max={120} value={el.cornerRadius} onChange={(cornerRadius) => patch<ShapeElement>({ cornerRadius }, true)} />
      )}
    </>
  );
}

const CAPS = ["none", "arrow", "dot", "square", "diamond"] as const;

export function LineControls({ el }: { el: LineElement }) {
  const pick = (key: "startCap" | "endCap"): MenuEntry[] => CAPS.map((c) => ({
    kind: "item", label: c[0].toUpperCase() + c.slice(1), selected: el[key] === c, onSelect: () => patch<LineElement>({ [key]: c }),
  }));
  return (
    <>
      <ColorField value={el.stroke} onChange={(stroke, live) => patch<LineElement>({ stroke }, live)} label="Line colour" />
      <BarSlider label="Weight" min={1} max={40} value={el.strokeWidth} onChange={(strokeWidth) => patch<LineElement>({ strokeWidth }, true)} />
      <Pill title="Line style" onClick={() => patch<LineElement>({ strokeStyle: cycle(STROKES, el.strokeStyle) })} className="capitalize">{el.strokeStyle}</Pill>
      <Menu width={180} entries={pick("startCap")} trigger={<Pill title="Line start">Start: {el.startCap}</Pill>} />
      <Menu width={180} entries={pick("endCap")} trigger={<Pill title="Line end">End: {el.endCap}</Pill>} />
      <Pill title="Line type" onClick={() => patch<LineElement>({ lineType: cycle(["straight", "elbow", "curved"] as const, el.lineType) })} className="capitalize">{el.lineType}</Pill>
    </>
  );
}

export function VectorControls({ el }: { el: VectorElement }) {
  return (
    <>
      <ColorField value={el.color} onChange={(color, live) => patch<VectorElement>({ color }, live)} label="Colour" />
      {el.paths.some((p) => p.fill === "none" || p.stroke) && (
        <BarSlider label="Weight" min={0.5} max={12} step={0.5} value={el.strokeWidth} onChange={(strokeWidth) => patch<VectorElement>({ strokeWidth }, true)} />
      )}
      <Flip el={el} />
    </>
  );
}

function Flip({ el }: { el: AnyElement }) {
  return (
    <>
      <Toggle on={!!el.flipX} title="Flip left to right" onClick={() => patch({ flipX: !el.flipX })}><FlipHorizontal2 /></Toggle>
      <Toggle on={!!el.flipY} title="Flip top to bottom" onClick={() => patch({ flipY: !el.flipY })}><FlipVertical2 /></Toggle>
    </>
  );
}

export function ImageControls({ el, many }: { el: ImageElement; many: boolean }) {
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);
  return (
    <>
      <Pill onClick={() => setSidePanel("filters")} active={sidePanel === "filters"}><SlidersHorizontal /> Adjust</Pill>
      {!many && <Pill onClick={() => useEditor.getState().set({ cropId: el.id })}><Crop /> Crop</Pill>}
      {!many && (
        <Popover width={264} trigger={<Pill><Eraser /> Remove background</Pill>}>
          {({ close }) => <CutoutForm el={el} close={close} />}
        </Popover>
      )}
      <Flip el={el} />
      {!el.frameId && <BarSlider label="Corner" min={0} max={200} value={el.cornerRadius} onChange={(cornerRadius) => patch<ImageElement>({ cornerRadius }, true)} />}
    </>
  );
}

/** Works in from the edges of the picture, so it suits a plain backdrop. */
function CutoutForm({ el, close }: { el: ImageElement; close: () => void }) {
  const [amount, setAmount] = useState(18);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true); setError("");
    try {
      const picture = await pictureFile(el);
      if (!picture) throw new Error("This picture could not be read.");
      const src = await putAsset(await run({ kind: "cutout", picture, tolerance: amount }, { urgent: true }));
      useEditor.getState().updateElement(el.id, { src } as Partial<AnyElement>);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "This picture could not be changed.");
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 p-1">
      <p className="text-[12px] text-fg-muted">Clears a plain backdrop, working in from the edges. Busy backgrounds will not come away cleanly.</p>
      <label className="block text-[12px] text-fg-muted">
        <span className="mb-1.5 flex justify-between">How much to clear <span className="text-fg">{amount}</span></span>
        <input
          type="range" min={2} max={60} value={amount} onChange={(e) => setAmount(Number(e.target.value))}
          className="h-1 w-full cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]"
        />
      </label>
      {error && <p role="alert" className="text-[12px] text-[#ff6b6b]">{error}</p>}
      <button className={`${mainButton} w-full`} disabled={busy} onClick={() => void go()}>{busy ? "Clearing…" : "Remove background"}</button>
    </div>
  );
}

export function FrameControls({ el }: { el: FrameElement }) {
  const page = useCurrentPage();
  const child = page.elements.find((e) => e.id === el.childId);
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);
  return (
    <>
      {child ? (
        <>
          <Pill onClick={() => setSidePanel("filters")} active={sidePanel === "filters"}><SlidersHorizontal /> Adjust</Pill>
          <Pill onClick={() => useEditor.getState().set({ cropId: el.id })}><Crop /> Crop</Pill>
          <Pill onClick={() => useEditor.getState().emptyFrame(el.id)}><ImageOff /> Take out photo</Pill>
        </>
      ) : <span className="whitespace-nowrap px-2 text-[13px] text-fg-muted">Drop a photo on this frame</span>}
      <ColorField gradient value={el.fill} onChange={(fill, live) => patch<FrameElement>({ fill }, live)} label="Frame colour" />
    </>
  );
}

export function VideoControls({ el }: { el: VideoElement }) {
  const playing = useEditor((s) => s.previewVideoId === el.id);
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);
  const set = useEditor((s) => s.set);
  return (
    <>
      <Pill onClick={() => set({ previewVideoId: playing ? null : el.id })}>{playing ? <><Pause /> Pause</> : <><Play /> Play</>}</Pill>
      <Popover width={280} trigger={<Pill title="Trim"><Scissors /> {formatTime(el.trimEnd - el.trimStart)}</Pill>}>
        {() => (
          <div className="space-y-3 p-1">
            <Slider
              label="Start" min={0} max={el.duration} step={0.1} value={el.trimStart} display={`${el.trimStart.toFixed(1)} s`}
              onChange={(v) => patch<VideoElement>({ trimStart: Math.max(0, Math.min(v, el.trimEnd - 0.2)) }, true)}
              onReset={() => patch<VideoElement>({ trimStart: 0 })}
            />
            <Slider
              label="End" min={0} max={el.duration} step={0.1} value={el.trimEnd} display={`${el.trimEnd.toFixed(1)} s`}
              onChange={(v) => patch<VideoElement>({ trimEnd: Math.min(el.duration, Math.max(v, el.trimStart + 0.2)) }, true)}
              onReset={() => patch<VideoElement>({ trimEnd: el.duration })}
            />
          </div>
        )}
      </Popover>
      <Popover width={232} trigger={<Toggle title="Volume">{el.muted || !el.volume ? <VolumeX /> : <Volume2 />}</Toggle>}>
        {() => (
          <div className="space-y-2 p-1">
            <Slider label="Volume" min={0} max={100} value={el.volume} display={`${el.volume}%`}
              onChange={(v) => patch<VideoElement>({ volume: v, muted: false }, true)} />
            <Check label="Mute" checked={el.muted} onChange={(muted) => patch<VideoElement>({ muted })} />
          </div>
        )}
      </Popover>
      <Toggle on={el.loop} title="Repeat" onClick={() => patch<VideoElement>({ loop: !el.loop })}><Repeat /></Toggle>
      <Pill onClick={() => setSidePanel("filters")} active={sidePanel === "filters"}><SlidersHorizontal /> Adjust</Pill>
      <Flip el={el} />
      <BarSlider label="Corner" min={0} max={200} value={el.cornerRadius} onChange={(cornerRadius) => patch<VideoElement>({ cornerRadius }, true)} />
    </>
  );
}

export function TableControls({ el }: { el: TableElement }) {
  const cell = useEditor((s) => s.cell);
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);
  const rows = el.rows.length, cols = el.cols.length;
  const row = Math.min(cell?.row ?? rows - 1, rows - 1), col = Math.min(cell?.col ?? cols - 1, cols - 1);
  const now = el.cells[row]?.[col];
  const style = (p: Partial<TableCell>, live = false) => patch<TableElement>(
    cell ? withCell(el, row, col, p) : { cells: el.cells.map((r) => r.map((c) => ({ ...c, ...p }))) }, live);

  const change = (axis: "row" | "col", at: number, remove = false) => {
    patch<TableElement>(remove ? deleteLine(el, axis, at) : insertLine(el, axis, at));
    useEditor.getState().set({ cell: null });
  };
  const lines = (axis: "row" | "col"): MenuEntry[] => {
    const at = axis === "row" ? row : col, count = axis === "row" ? rows : cols, name = axis === "row" ? "row" : "column";
    return [
      { kind: "item", label: axis === "row" ? "Add row above" : "Add column to the left", onSelect: () => change(axis, at) },
      { kind: "item", label: axis === "row" ? "Add row below" : "Add column to the right", onSelect: () => change(axis, at + 1) },
      { kind: "sep" },
      { kind: "item", label: `Delete ${name} ${at + 1}`, disabled: count < 2, onSelect: () => change(axis, at, true) },
    ];
  };

  return (
    <>
      <Menu width={220} entries={lines("row")} trigger={<Pill><Rows3 /> Rows</Pill>} />
      <Menu width={240} entries={lines("col")} trigger={<Pill><Columns3 /> Columns</Pill>} />
      <Divider />
      <FontButton value={el.fontFamily} onChange={(fontFamily) => patch<TableElement>({ fontFamily })} />
      <SizeBox value={el.fontSize} onChange={(fontSize) => patch<TableElement>({ fontSize })} />
      <ColorField label={cell ? "Cell colour" : "Colour of every cell"} value={now?.fill ?? el.fill} onChange={(fill, live) => style({ fill }, live)} />
      <ColorField label={cell ? "Cell text colour" : "Text colour"} value={now?.color ?? el.color} onChange={(color, live) => style({ color }, live)} />
      <Toggle on={!!now?.bold} title="Bold" onClick={() => style({ bold: !now?.bold })}><Bold /></Toggle>
      <Toggle on={!!now?.italic} title="Italic" onClick={() => style({ italic: !now?.italic })}><Italic /></Toggle>
      <Toggle title={`Align: ${now?.align ?? "left"}`} onClick={() => style({ align: cycle(["left", "center", "right"] as const, now?.align ?? "left") })}>
        {ALIGN[now?.align ?? "left"]}
      </Toggle>
      <Pill onClick={() => setSidePanel("data")} active={sidePanel === "data"}><Table2 /> Table</Pill>
    </>
  );
}

export function ChartControls({ el }: { el: ChartElement }) {
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);
  return (
    <>
      <Pill onClick={() => setSidePanel("data")} active={sidePanel === "data"}><Table2 /> Edit data</Pill>
      <Menu
        width={200}
        entries={CHART_KINDS.map((k) => ({
          kind: "item" as const, label: k.label, selected: k.id === el.chart, onSelect: () => patch<ChartElement>({ chart: k.id as ChartType }),
        }))}
        trigger={<Pill title="Chart type">{CHART_KINDS.find((k) => k.id === el.chart)?.label}<ChevronDown className="opacity-60" /></Pill>}
      />
      <FontButton value={el.fontFamily} onChange={(fontFamily) => patch<ChartElement>({ fontFamily })} />
      <SizeBox value={el.fontSize} onChange={(fontSize) => patch<ChartElement>({ fontSize })} />
      <ColorField value={el.color} onChange={(color, live) => patch<ChartElement>({ color }, live)} label="Text colour" />
    </>
  );
}
