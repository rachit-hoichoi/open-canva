import { Plus, X } from "lucide-react";
import { useEditor } from "@/store/editor";
import { SectionRow } from "./PanelChrome";
import { FONTS } from "./FontPicker";

/**
 * Brand kit. Observed Canva nav: All assets · Guidelines · Brand Templates ·
 * Logos · Colours · Fonts · Brand voice · Photos · Graphics · Icons · Charts.
 * Here we implement the three that actually drive the editor — colours, fonts,
 * logos — since the rest are content libraries we have nothing to fill with.
 */
export function BrandPanel() {
  const brand = useEditor((s) => s.brand);
  const setBrand = useEditor((s) => s.setBrand);
  const addUpload = useEditor((s) => s.addUpload);

  const setColor = (i: number, c: string) => {
    const colors = [...brand.colors];
    colors[i] = c;
    setBrand({ colors });
  };

  return (
    <div className="scrollbar-slim flex h-full flex-col overflow-y-auto pb-6">
      <div className="px-4 pb-1 pt-3">
        <h2 className="text-[15px] font-semibold text-fg">Brand Kit</h2>
        <p className="mt-0.5 text-[12px] text-fg-subtle">
          Applied across the colour pickers and text panel.
        </p>
      </div>

      <SectionRow title="Colours">
        <div className="flex flex-wrap gap-2 px-4">
          {brand.colors.map((c, i) => (
            <div key={i} className="group relative">
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(c) ? c : "#000000"}
                onChange={(e) => setColor(i, e.target.value)}
                aria-label={`Brand colour ${i + 1}`}
                className="size-12 cursor-pointer rounded-xl border border-[var(--border)] bg-transparent p-0"
              />
              <button
                onClick={() => setBrand({ colors: brand.colors.filter((_, k) => k !== i) })}
                className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-fg text-[var(--bg)] opacity-0 transition-opacity group-hover:opacity-100 [&_svg]:size-3"
                aria-label="Remove colour"
              >
                <X />
              </button>
            </div>
          ))}
          <button
            onClick={() => setBrand({ colors: [...brand.colors, "#6d4aff"] })}
            className="grid size-12 place-items-center rounded-xl border border-dashed border-[var(--border)] text-fg-muted transition-colors hover:bg-[var(--hover-layer)] [&_svg]:size-5"
            aria-label="Add brand colour"
          >
            <Plus />
          </button>
        </div>
      </SectionRow>

      <SectionRow title="Fonts">
        <div className="space-y-2 px-4">
          {(["heading", "subheading", "body"] as const).map((slot) => (
            <label key={slot} className="block rounded-xl border border-[var(--border)] p-3">
              <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{slot}</span>
              <select
                value={brand.fonts[slot]}
                onChange={(e) => setBrand({ fonts: { ...brand.fonts, [slot]: e.target.value } })}
                className="w-full bg-transparent text-[16px] text-fg outline-none"
                style={{ fontFamily: `"${brand.fonts[slot]}", sans-serif` }}
              >
                {FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </label>
          ))}
        </div>
      </SectionRow>

      <SectionRow title="Logos">
        <div className="px-4">
          <label className="flex h-24 cursor-pointer items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-[13px] text-fg-muted transition-colors hover:bg-[var(--hover-layer)]">
            <input
              type="file" accept="image/*" hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const src = await new Promise<string>((res) => {
                  const r = new FileReader();
                  r.onload = () => res(String(r.result));
                  r.readAsDataURL(f);
                });
                setBrand({ logos: [...brand.logos, src] });
                addUpload({ id: `u_${Date.now()}`, name: f.name, src, w: 400, h: 400, kind: "image" });
              }}
            />
            Upload a logo
          </label>
          {brand.logos.length > 0 && (
            <div className="mt-2 grid grid-cols-3 gap-2">
              {brand.logos.map((l, i) => (
                <img key={i} src={l} alt="" className="checker h-16 w-full rounded-lg border border-[var(--border)] object-contain" />
              ))}
            </div>
          )}
        </div>
      </SectionRow>
    </div>
  );
}
