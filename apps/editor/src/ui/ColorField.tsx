import { ColorField as Base } from "@open-canva/ui";
import { formatGradient, GRADIENT_PRESETS, isGradient, parseColor, parseGradient, solidOf, toHex, type Gradient } from "@open-canva/core";
import { useEditor } from "@/store/editor";

/**
 * The editor's colour picker: the presentational control from @open-canva/ui,
 * wired to this app's brand kit. Keeping the connection here is what lets the
 * ui package stay free of store knowledge.
 *
 * `gradient` is for fills that can hold one: shapes, frames and the page.
 */
export function ColorField({ gradient, ...props }: {
  value: string;
  onChange: (c: string, live?: boolean) => void;
  label: string;
  gradient?: boolean;
}) {
  const brandColors = useEditor((s) => s.brand.colors);
  return (
    <Base {...props} brandColors={brandColors}>
      {gradient && <GradientEditor value={props.value} onChange={props.onChange} />}
    </Base>
  );
}

const hex = (c: string) => toHex(parseColor(c) ?? { r: 0, g: 0, b: 0, a: 1 });

function GradientEditor({ value, onChange }: { value: string; onChange: (c: string, live?: boolean) => void }) {
  const g = isGradient(value) ? parseGradient(value) : null;
  const put = (next: Partial<Gradient>, live = false) => g && onChange(formatGradient({ ...g, ...next }), live);
  const slide = { onPointerDown: () => useEditor.getState().commit() };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-fg-muted">
        Gradients
        {g && <button className="text-fg hover:underline" onClick={() => onChange(solidOf(value))}>Use one colour</button>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {GRADIENT_PRESETS.map((p) => (
          <button
            key={p} onClick={() => onChange(p)} aria-label="Gradient" aria-pressed={p === value}
            className={`size-7 rounded-lg border border-[var(--border)] transition-transform hover:scale-110 ${p === value ? "ring-2 ring-[var(--brand)]" : ""}`}
            style={{ background: p }}
          />
        ))}
      </div>
      {g && (
        <div className="mt-2.5 space-y-2 rounded-xl border border-[var(--border)] p-2.5">
          <div className="h-5 rounded-md" style={{ background: value }} />
          {g.stops.map((stop, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type="color" value={hex(stop.color)} aria-label={`Colour ${i + 1}`}
                className="size-6 shrink-0 cursor-pointer border-0 bg-transparent p-0" {...slide}
                onChange={(e) => put({ stops: g.stops.map((x, n) => (n === i ? { ...x, color: e.target.value } : x)) }, true)}
              />
              <input
                type="range" min={0} max={100} value={Math.round(stop.at * 100)} aria-label={`Position of colour ${i + 1}`}
                className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]" {...slide}
                onChange={(e) => put({ stops: g.stops.map((x, n) => (n === i ? { ...x, at: Number(e.target.value) / 100 } : x)) }, true)}
              />
              {g.stops.length > 2 && (
                <button className="px-1 text-sm text-fg-muted hover:text-fg" aria-label={`Remove colour ${i + 1}`}
                  onClick={() => put({ stops: g.stops.filter((_, n) => n !== i) })}>×</button>
              )}
            </div>
          ))}
          <div className="flex items-center gap-2 text-xs text-fg-muted">
            <button className="rounded-md border border-[var(--border)] px-2 py-1 text-fg hover:bg-[var(--hover-layer)]"
              onClick={() => put({ type: g.type === "linear" ? "radial" : "linear" })}>
              {g.type === "linear" ? "Linear" : "Radial"}
            </button>
            {g.stops.length < 4 && (
              <button className="rounded-md border border-[var(--border)] px-2 py-1 text-fg hover:bg-[var(--hover-layer)]"
                onClick={() => {
                  const [a, b] = g.stops.slice(-2);
                  put({ stops: [...g.stops.slice(0, -1), { color: b.color, at: (a.at + b.at) / 2 }, b] });
                }}>
                Add colour
              </button>
            )}
            {g.type === "linear" && (
              <label className="ml-auto flex items-center gap-1.5">
                <input
                  type="range" min={0} max={360} step={5} value={g.angle} aria-label="Angle" {...slide}
                  className="h-1 w-14 cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]"
                  onChange={(e) => put({ angle: Number(e.target.value) }, true)}
                />
                <span className="w-8 text-right tabular-nums">{Math.round(g.angle)}°</span>
              </label>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
