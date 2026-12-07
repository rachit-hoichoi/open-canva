import {
  X, ArrowUp, ArrowDown, ChevronsUp, ChevronsDown,
  AlignStartVertical, AlignCenterVertical, AlignEndVertical,
  AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal, Link2, Link2Off,
} from "lucide-react";
import { useEditor } from "@/store/editor";
import { useSelectedElements } from "@/store/hooks";
import type { ImageElement, TextElement } from "@open-canva/core";
import { NEUTRAL_GRADE, clipDuration, formatTime } from "@open-canva/core";
import { ColorField } from "@/ui/ColorField";

/** Right-hand overlay opened from the contextual toolbar. */
export function SidePanels() {
  const panel = useEditor((s) => s.sidePanel);
  const setPanel = useEditor((s) => s.setSidePanel);
  const video = useEditor((s) => s.doc.video);
  const clipKind = useEditor((s) => s.selectedClip()?.kind);
  if (!panel) return null;

  const title =
    panel === "position" ? "Position" :
    panel === "effects" ? "Effects" :
    panel === "animate" ? "Animate" :
    panel === "filters" ? "Adjust" :
    panel === "adjust" ? (clipKind === "audio" ? "Audio" : "Adjust clip") : "Transparency";

  return (
    /* Floats over the stage, but must never run under the timeline or the page
       strip, so its height is bounded by whichever of those is mounted. */
    <aside
      className="absolute right-3 top-14 z-20 flex w-[320px] flex-col rounded-2xl bg-[var(--raised)] shadow-[var(--shadow-overlay)]"
      style={{ maxHeight: `calc(100% - 3.5rem - ${video ? 232 : 96}px - 12px)` }}
    >
      <header className="flex items-center justify-between px-4 py-3">
        <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
        <button
          onClick={() => setPanel(null)}
          aria-label="Close"
          className="grid size-8 place-items-center rounded-lg text-fg-muted hover:bg-[var(--hover-layer)] [&_svg]:size-4"
        >
          <X />
        </button>
      </header>
      <div className="scrollbar-slim flex-1 overflow-y-auto px-4 pb-4">
        {panel === "position" && <PositionPanel />}
        {panel === "effects" && <EffectsPanel />}
        {panel === "animate" && <AnimatePanel />}
        {panel === "transparency" && <TransparencyPanel />}
        {panel === "filters" && <FiltersPanel />}
        {panel === "adjust" && <ClipAdjustPanel />}
      </div>
    </aside>
  );
}

/** Arrange + Align to page + Advanced W/H/X/Y/Rotate — as observed. */
function PositionPanel() {
  const sel = useSelectedElements();
  const up = useEditor((s) => s.updateSelected);
  const align = useEditor((s) => s.alignSelection);
  const bringForward = useEditor((s) => s.bringForward);
  const sendBackward = useEditor((s) => s.sendBackward);
  const bringToFront = useEditor((s) => s.bringToFront);
  const sendToBack = useEditor((s) => s.sendToBack);
  const one = sel[0];

  if (!one) return <Empty>Select something to position it.</Empty>;

  // `label` is required for the icon-only Align buttons: without it a screen
  // reader announces an empty button.
  const Btn = ({
    onClick, children, label,
  }: { onClick: () => void; children: React.ReactNode; label?: string }) => (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] text-[13px] font-medium text-fg transition-colors hover:bg-[var(--hover-layer)] [&_svg]:size-4"
    >
      {children}
    </button>
  );

  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 text-[12px] font-semibold text-fg-muted">Arrange</h3>
        <div className="grid grid-cols-2 gap-2">
          <Btn onClick={bringForward}><ArrowUp /> Forward</Btn>
          <Btn onClick={sendBackward}><ArrowDown /> Backward</Btn>
          <Btn onClick={bringToFront}><ChevronsUp /> To front</Btn>
          <Btn onClick={sendToBack}><ChevronsDown /> To back</Btn>
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-[12px] font-semibold text-fg-muted">Align to page</h3>
        <div className="grid grid-cols-3 gap-2">
          <Btn label="Align left" onClick={() => align("left")}><AlignStartVertical /></Btn>
          <Btn label="Align centre" onClick={() => align("center")}><AlignCenterVertical /></Btn>
          <Btn label="Align right" onClick={() => align("right")}><AlignEndVertical /></Btn>
          <Btn label="Align top" onClick={() => align("top")}><AlignStartHorizontal /></Btn>
          <Btn label="Align middle" onClick={() => align("middle")}><AlignCenterHorizontal /></Btn>
          <Btn label="Align bottom" onClick={() => align("bottom")}><AlignEndHorizontal /></Btn>
        </div>
      </section>

      {/* One element only: these write absolute values, so with several selected
          typing X stacked them all at that x, and a group's own box is not drawn. */}
      {sel.length === 1 && one.kind !== "group" && <section>
        <h3 className="mb-2 text-[12px] font-semibold text-fg-muted">Advanced</h3>
        <div className="grid grid-cols-2 gap-2">
          <Num label="Width" value={Math.round(one.w)} onChange={(v) => up({ w: Math.max(1, v) })} />
          <Num label="Height" value={Math.round(one.h)} onChange={(v) => up({ h: Math.max(1, v) })} />
          <Num label="X" value={Math.round(one.x)} onChange={(v) => up({ x: v })} />
          <Num label="Y" value={Math.round(one.y)} onChange={(v) => up({ y: v })} />
          <Num label="Rotate" value={Math.round(one.rotation)} onChange={(v) => up({ rotation: v })} suffix="°" />
        </div>
      </section>}
    </div>
  );
}

function Num({
  label, value, onChange, suffix,
}: { label: string; value: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <label className="block rounded-xl border border-[var(--border)] px-3 py-2">
      <span className="block text-[11px] text-fg-subtle">{label}</span>
      <span className="flex items-baseline gap-0.5">
        <input
          type="number"
          value={value}
          aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full bg-transparent text-[14px] font-medium text-fg outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        {suffix && <span className="text-[12px] text-fg-subtle">{suffix}</span>}
      </span>
    </label>
  );
}

/** Text effects, named after the observed Canva set. */
const EFFECTS = [
  { id: "none", label: "None" },
  { id: "shadow", label: "Drop" },
  { id: "lift", label: "Lift" },
  { id: "hollow", label: "Hollow" },
  { id: "splice", label: "Splice" },
  { id: "outline", label: "Outline" },
  { id: "echo", label: "Echo" },
  { id: "glitch", label: "Glitch" },
  { id: "neon", label: "Neon" },
  { id: "background", label: "Background" },
] as const;

function EffectsPanel() {
  const sel = useSelectedElements();
  const up = useEditor((s) => s.updateSelected);
  const one = sel[0] as TextElement | undefined;
  if (!one || one.kind !== "text") return <Empty>Select a text element to add effects.</Empty>;

  const set = (id: (typeof EFFECTS)[number]["id"]) => {
    const presets: Record<string, TextElement["effect"]> = {
      none: { type: "none" },
      shadow: { type: "shadow", offset: 50, direction: 45, blur: 6, color: "#000000", transparency: 60 },
      lift: { type: "lift", intensity: 50 },
      hollow: { type: "hollow", thickness: 50 },
      splice: { type: "splice", thickness: 50, offset: 50, direction: 45, color: "#6d4aff" },
      outline: { type: "outline", thickness: 50, color: "#6d4aff" },
      echo: { type: "echo", offset: 50, direction: 45, color: "#6d4aff" },
      glitch: { type: "glitch", offset: 50, direction: 0 },
      neon: { type: "neon", intensity: 60 },
      background: { type: "background", roundness: 12, spread: 12, color: "#6d4aff", transparency: 0 },
    };
    up({ effect: presets[id] } as Partial<TextElement>);
  };

  const e = one.effect;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {EFFECTS.map((x) => (
          <button
            key={x.id}
            onClick={() => set(x.id)}
            aria-pressed={e.type === x.id || (x.id === "none" && e.type === "none")}
            className={`flex aspect-[4/3] flex-col items-center justify-center rounded-xl border text-[12px] font-medium transition-colors ${
              e.type === x.id ? "border-[var(--brand)] bg-brand-soft text-brand-text" : "border-[var(--border)] text-fg hover:bg-[var(--hover-layer)]"
            }`}
          >
            <span className="text-[17px] font-bold">Ag</span>
            {x.label}
          </button>
        ))}
      </div>

      {"offset" in e && (
        <Slider label="Offset" value={e.offset} onChange={(v) => up({ effect: { ...e, offset: v } } as Partial<TextElement>)} />
      )}
      {"direction" in e && (
        <Slider label="Direction" max={360} value={e.direction} onChange={(v) => up({ effect: { ...e, direction: v } } as Partial<TextElement>)} />
      )}
      {"blur" in e && (
        <Slider label="Blur" max={40} value={e.blur} onChange={(v) => up({ effect: { ...e, blur: v } } as Partial<TextElement>)} />
      )}
      {"thickness" in e && (
        <Slider label="Thickness" value={e.thickness} onChange={(v) => up({ effect: { ...e, thickness: v } } as Partial<TextElement>)} />
      )}
      {"intensity" in e && (
        <Slider label="Intensity" value={e.intensity} onChange={(v) => up({ effect: { ...e, intensity: v } } as Partial<TextElement>)} />
      )}
      {"color" in e && (
        <div className="flex items-center justify-between rounded-xl border border-[var(--border)] px-3 py-2">
          <span className="text-[13px] text-fg">Effect colour</span>
          <ColorField value={e.color} onChange={(c) => up({ effect: { ...e, color: c } } as Partial<TextElement>)} label="Effect colour" />
        </div>
      )}

      <div className="border-t border-[var(--border)] pt-3">
        <Slider label="Curve" min={-100} max={100} value={one.curve}
                onChange={(v) => up({ curve: v } as Partial<TextElement>)} />
      </div>
    </div>
  );
}

/** Animation presets, named after the observed Animate panel. */
const ANIMATIONS = {
  Suggested: ["Typewriter", "Ascend", "Shift", "Merge", "Block", "Burst", "Bounce", "Roll", "Skate", "Spread"],
  General: ["Rise", "Pan", "Fade", "Pop", "Wipe", "Blur", "Breathe", "Drift", "Tumble", "Neon", "Stomp"],
  "Add-on": ["Rotate", "Flicker", "Pulse", "Wiggle"],
};

function AnimatePanel() {
  const sel = useSelectedElements();
  const up = useEditor((s) => s.updateSelected);
  const one = sel[0];
  if (!one) return <Empty>Select something to animate it.</Empty>;

  return (
    <div className="space-y-4">
      <p className="text-[12px] text-fg-subtle">
        Animations are stored on the element and replay in Present mode.
      </p>
      {Object.entries(ANIMATIONS).map(([group, items]) => (
        <section key={group}>
          <h3 className="mb-2 text-[12px] font-semibold text-fg-muted">{group}</h3>
          <div className="grid grid-cols-3 gap-2">
            {items.map((a) => (
              <button
                key={a}
                onClick={() => up({ animation: one.animation === a ? undefined : a })}
                className={`aspect-[4/3] rounded-xl border text-[12px] font-medium transition-colors ${
                  one.animation === a
                    ? "border-[var(--brand)] bg-brand-soft text-brand-text"
                    : "border-[var(--border)] text-fg hover:bg-[var(--hover-layer)]"
                }`}
              >
                {a}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function TransparencyPanel() {
  const sel = useSelectedElements();
  const up = useEditor((s) => s.updateSelected);
  const one = sel[0];
  if (!one) return <Empty>Select something first.</Empty>;
  return (
    <Slider
      label="Transparency"
      value={Math.round((1 - one.opacity) * 100)}
      onChange={(v) => up({ opacity: 1 - v / 100 })}
    />
  );
}

function FiltersPanel() {
  const sel = useSelectedElements();
  const up = useEditor((s) => s.updateSelected);
  const one = sel[0] as ImageElement | undefined;
  if (!one || one.kind !== "image") return <Empty>Select an image to adjust it.</Empty>;
  const f = one.filters;
  const setF = (patch: Partial<ImageElement["filters"]>) =>
    up({ filters: { ...f, ...patch } } as Partial<ImageElement>, true);

  return (
    <div className="space-y-3">
      <Slider label="Brightness" max={200} value={f.brightness} onChange={(v) => setF({ brightness: v })} />
      <Slider label="Contrast" max={200} value={f.contrast} onChange={(v) => setF({ contrast: v })} />
      <Slider label="Saturation" max={200} value={f.saturate} onChange={(v) => setF({ saturate: v })} />
      <Slider label="Blur" max={20} value={f.blur} onChange={(v) => setF({ blur: v })} />
      <Slider label="Greyscale" value={f.grayscale} onChange={(v) => setF({ grayscale: v })} />
      <Slider label="Sepia" value={f.sepia} onChange={(v) => setF({ sepia: v })} />
      <Slider label="Hue" max={360} value={f.hueRotate} onChange={(v) => setF({ hueRotate: v })} />
      <button
        onClick={() =>
          up({ filters: { brightness: 100, contrast: 100, saturate: 100, blur: 0, grayscale: 0, sepia: 0, hueRotate: 0 } } as Partial<ImageElement>)
        }
        className="h-10 w-full rounded-xl border border-[var(--border)] text-[13px] font-medium text-fg hover:bg-[var(--hover-layer)]"
      >
        Reset
      </button>
    </div>
  );
}

/**
 * Clip colour + audio controls, the video counterpart of FiltersPanel.
 *
 * Grouped the way the observed Adjust panel groups them: colour first, then
 * the light/effects block, then clip-level speed and volume. Every slider is
 * transient while dragging and commits once on release, so a sweep is one
 * undo entry.
 */
function ClipAdjustPanel() {
  const clip = useEditor((s) => s.selectedClip());
  const setGrade = useEditor((s) => s.setGrade);
  const updateClip = useEditor((s) => s.updateClip);
  if (!clip) return <Empty>Select a clip on the timeline to adjust it.</Empty>;

  // An audio clip has no picture to grade, so it gets its own controls rather
  // than a panel of sliders that would do nothing.
  if (clip.kind === "audio") return <AudioClipPanel />;

  const g = clip.grade;
  const set = (patch: Partial<typeof g>) => setGrade(clip.id, patch, true);

  return (
    <div className="space-y-4">
      <Group title="Colour">
        <Slider label="Brightness" min={0} max={200} value={g.brightness} onChange={(v) => set({ brightness: v })} />
        <Slider label="Contrast" min={0} max={200} value={g.contrast} onChange={(v) => set({ contrast: v })} />
        <Slider label="Saturation" min={0} max={200} value={g.saturate} onChange={(v) => set({ saturate: v })} />
        <Slider label="Vibrance" min={-100} max={100} value={g.vibrance} onChange={(v) => set({ vibrance: v })} />
        <Slider label="Temperature" min={-100} max={100} value={g.temperature} onChange={(v) => set({ temperature: v })} />
        <Slider label="Tint" min={-100} max={100} value={g.tint} onChange={(v) => set({ tint: v })} />
      </Group>

      <Group title="Effects">
        <Slider label="Blur" min={0} max={20} value={g.blur} onChange={(v) => set({ blur: v })} />
        <Slider label="Vignette" min={0} max={100} value={g.vignette} onChange={(v) => set({ vignette: v })} />
        <Slider label="Fade" min={0} max={100} value={g.fade} onChange={(v) => set({ fade: v })} />
      </Group>

      <Group title="Clip">
        <Slider
          label="Speed" min={25} max={400} value={Math.round(clip.speed * 100)}
          onChange={(v) => updateClip(clip.id, { speed: Math.max(0.25, v / 100) }, true)}
        />
        <Slider
          label="Volume" min={0} max={100} value={clip.volume}
          onChange={(v) => updateClip(clip.id, { volume: v }, true)}
        />
        <Slider
          label="Fade in" min={0} max={5} value={clip.fadeIn}
          onChange={(v) => updateClip(clip.id, { fadeIn: v }, true)}
        />
        <Slider
          label="Fade out" min={0} max={5} value={clip.fadeOut}
          onChange={(v) => updateClip(clip.id, { fadeOut: v }, true)}
        />
        <button
          onClick={() => updateClip(clip.id, { muted: !clip.muted })}
          className="h-9 w-full rounded-lg border border-[var(--border)] text-[13px] font-medium text-fg hover:bg-[var(--hover-layer)]"
        >
          {clip.muted ? "Unmute clip" : "Mute clip"}
        </button>
      </Group>

      <button
        onClick={() => setGrade(clip.id, NEUTRAL_GRADE)}
        className="h-10 w-full rounded-xl border border-[var(--border)] text-[13px] font-medium text-fg hover:bg-[var(--hover-layer)]"
      >
        Reset adjustments
      </button>
    </div>
  );
}

/**
 * Audio clip controls.
 *
 * Volume, fades, speed and looping — the sound counterpart of the colour
 * panel. The fade maxima are deliberately generous (10s): a music bed under a
 * long edit wants a slow fade, and capping at 5s like the video fades do would
 * make the common case impossible.
 */
function AudioClipPanel() {
  const clip = useEditor((s) => s.selectedClip());
  const updateClip = useEditor((s) => s.updateClip);
  const match = useEditor((s) => s.matchAudioToProject);
  const asset = useEditor((s) => (clip?.assetId ? s.audioAssets.find((a) => a.id === clip.assetId) : undefined));
  if (!clip) return <Empty>Select a clip on the timeline to adjust it.</Empty>;

  const visible = clipDuration(clip);
  // A fade cannot be longer than the clip it is on, or the envelope would
  // never reach full gain and the number would silently lie.
  const maxFade = Math.min(10, Math.max(0.1, visible / 2));

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--border)] px-3 py-2.5">
        <p className="truncate text-[13px] font-medium text-fg">{clip.name}</p>
        <p className="mt-0.5 text-[11px] text-fg-subtle tabular-nums">
          {formatTime(visible)} on the timeline
          {asset && ` · ${formatTime(asset.duration)} source`}
        </p>
      </div>

      <Group title="Level">
        <Slider
          label="Volume" min={0} max={100} value={clip.volume}
          onChange={(v) => updateClip(clip.id, { volume: v }, true)}
        />
        <button
          onClick={() => updateClip(clip.id, { muted: !clip.muted })}
          aria-pressed={clip.muted}
          className="h-9 w-full rounded-lg border border-[var(--border)] text-[13px] font-medium text-fg hover:bg-[var(--hover-layer)]"
        >
          {clip.muted ? "Unmute clip" : "Mute clip"}
        </button>
      </Group>

      <Group title="Fades">
        <Slider
          label="Fade in" min={0} max={maxFade} step={0.1} value={clip.fadeIn}
          format={(v) => `${v.toFixed(1)}s`}
          onChange={(v) => updateClip(clip.id, { fadeIn: v }, true)}
        />
        <Slider
          label="Fade out" min={0} max={maxFade} step={0.1} value={clip.fadeOut}
          format={(v) => `${v.toFixed(1)}s`}
          onChange={(v) => updateClip(clip.id, { fadeOut: v }, true)}
        />
      </Group>

      <Group title="Timing">
        <Slider
          label="Speed" min={25} max={400} value={Math.round(clip.speed * 100)}
          format={(v) => `${(v / 100).toFixed(2)}×`}
          onChange={(v) => updateClip(clip.id, { speed: Math.max(0.25, v / 100) }, true)}
        />
        <p className="text-[11px] text-fg-subtle">
          Speed changes pitch, as it does when you speed up a tape.
        </p>
        <button
          onClick={() => match(clip.id)}
          className="h-9 w-full rounded-lg border border-[var(--border)] text-[13px] font-medium text-fg hover:bg-[var(--hover-layer)]"
        >
          Match to project length
        </button>
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-fg-subtle">{title}</h3>
      {children}
    </section>
  );
}

function Slider({
  label, value, onChange, min = 0, max = 100, step, format,
}: {
  label: string; value: number; onChange: (v: number) => void;
  min?: number; max?: number; step?: number;
  /** how the readout is written; defaults to a rounded integer */
  format?: (v: number) => string;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center justify-between text-[12px] text-fg-muted">
        {label}
        <span className="tabular-nums text-fg">{format ? format(value) : Math.round(value)}</span>
      </span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerDown={() => useEditor.getState().commit()}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]"
      />
    </label>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="px-2 py-8 text-center text-[13px] text-fg-subtle">{children}</p>
);
