import { useRef, useState } from "react";
import { Check, ChevronDown, Pencil, Plus, Trash2, X } from "lucide-react";
import { solidOf } from "@open-canva/core";
import { Menu } from "@open-canva/ui";
import { useUrl } from "@/canvas/ElementView";
import { addFonts, FONT_FILES, useFonts } from "@/lib/fonts";
import { importFiles, placeUpload } from "@/lib/importFiles";
import { useEditor } from "@/store/editor";
import { SectionRow } from "./PanelChrome";

const nameOf = (k: { name?: string }) => k.name || "Brand kit";

/**
 * Brand kits: colours, fonts and logos. The kit in use feeds the colour pickers
 * and the text panel, and there can be one for each brand.
 */
export function BrandPanel() {
  const brand = useEditor((s) => s.brand);
  const kits = useEditor((s) => s.brandKits);
  const setBrand = useEditor((s) => s.setBrand);
  const addKit = useEditor((s) => s.addBrandKit);
  const useKit = useEditor((s) => s.useBrandKit);
  const removeKit = useEditor((s) => s.removeBrandKit);
  const { all } = useFonts();
  const [naming, setNaming] = useState<"new" | "rename" | null>(null);
  const fontFile = useRef<HTMLInputElement>(null);

  const setColor = (i: number, c: string) => setBrand({ colors: brand.colors.map((x, k) => (k === i ? c : x)) });

  return (
    <div className="scrollbar-slim flex h-full flex-col overflow-y-auto pb-6">
      <div className="px-4 pb-1 pt-3">
        {naming ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get("name")).trim();
              if (name) { if (naming === "new") addKit(name); else setBrand({ name }); }
              setNaming(null);
            }}
          >
            <input
              name="name" autoFocus defaultValue={naming === "rename" ? nameOf(brand) : ""} placeholder="Name of the brand" aria-label="Name of the brand"
              onKeyDown={(e) => e.key === "Escape" && setNaming(null)}
              className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-fg outline-none focus:border-[var(--brand)]"
            />
            <button className="grid size-10 place-items-center rounded-xl bg-[var(--brand)] text-white [&_svg]:size-4" aria-label="Save"><Check /></button>
          </form>
        ) : (
          <Menu
            align="start"
            trigger={
              <button className="flex h-10 max-w-full items-center gap-1.5 rounded-xl px-2 text-[15px] font-semibold text-fg hover:bg-[var(--hover-layer)] [&_svg]:size-4 [&_svg]:shrink-0">
                <span className="truncate">{nameOf(brand)}</span> <ChevronDown />
              </button>
            }
            entries={[
              ...kits.map((k) => ({ kind: "item" as const, label: nameOf(k), selected: k.id === brand.id, control: "radio" as const, onSelect: () => useKit(k.id!) })),
              { kind: "sep" },
              { kind: "item", label: "New brand kit", icon: <Plus />, onSelect: () => setNaming("new") },
              { kind: "item", label: "Rename", icon: <Pencil />, onSelect: () => setNaming("rename") },
              { kind: "item", label: "Delete this kit", icon: <Trash2 />, danger: true, disabled: kits.length < 2, onSelect: () => removeKit(brand.id!) },
            ]}
          />
        )}
        <p className="mb-3 mt-0.5 px-2 text-[12px] text-fg-subtle">Used in the colour pickers and the text panel.</p>
      </div>

      <SectionRow title="Colours">
        <div className="flex flex-wrap gap-2 px-4">
          {brand.colors.map((c, i) => (
            <div key={i} className="group relative">
              <input
                type="color" value={solidOf(c).slice(0, 7)} onChange={(e) => setColor(i, e.target.value)} aria-label={`Brand colour ${i + 1}`}
                className="size-12 cursor-pointer rounded-xl border border-[var(--border)] bg-transparent p-0"
              />
              <button
                onClick={() => setBrand({ colors: brand.colors.filter((_, k) => k !== i) })} aria-label={`Remove colour ${i + 1}`}
                className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-fg text-[var(--bg)] opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [&_svg]:size-3"
              >
                <X />
              </button>
            </div>
          ))}
          <button
            onClick={() => setBrand({ colors: [...brand.colors, "#6d4aff"] })} aria-label="Add brand colour"
            className="grid size-12 place-items-center rounded-xl border border-dashed border-[var(--border)] text-fg-muted transition-colors hover:bg-[var(--hover-layer)] [&_svg]:size-5"
          >
            <Plus />
          </button>
        </div>
      </SectionRow>

      <SectionRow title="Fonts">
        <div className="space-y-2 px-4">
          {(["heading", "subheading", "body"] as const).map((slot) => (
            <label key={slot} className="block rounded-xl border border-[var(--border)] p-3">
              <span className="mb-1.5 block text-[12px] font-medium capitalize text-fg-subtle">{slot}</span>
              <select
                value={brand.fonts[slot]} onChange={(e) => setBrand({ fonts: { ...brand.fonts, [slot]: e.target.value } })}
                className="w-full bg-transparent text-[16px] text-fg outline-none" style={{ fontFamily: `"${brand.fonts[slot]}", sans-serif` }}
              >
                {all.map((f) => <option key={f}>{f}</option>)}
              </select>
            </label>
          ))}
          <input
            ref={fontFile} type="file" hidden multiple accept={FONT_FILES}
            onChange={async (e) => {
              const picked = [...(e.target.files ?? [])];
              e.target.value = "";
              const [first] = await addFonts(picked);
              if (first) setBrand({ fonts: { ...useEditor.getState().brand.fonts, heading: first } });
            }}
          />
          <button onClick={() => fontFile.current?.click()} className="h-10 w-full rounded-xl border border-[var(--border)] text-[13px] font-medium text-fg hover:bg-[var(--hover-layer)]">
            Upload a font
          </button>
        </div>
      </SectionRow>

      <SectionRow title="Logos">
        <div className="grid grid-cols-3 gap-2 px-4">
          {brand.logos.map((src) => <Logo key={src} src={src} onRemove={() => setBrand({ logos: brand.logos.filter((l) => l !== src) })} />)}
          <label className="grid h-20 cursor-pointer place-items-center rounded-xl border border-dashed border-[var(--border)] text-center text-[12px] text-fg-muted transition-colors focus-within:border-[var(--brand)] hover:bg-[var(--hover-layer)]">
            <input
              type="file" accept="image/*" multiple className="sr-only"
              onChange={async (e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                const { added, problems } = await importFiles(files);
                setBrand({ logos: [...useEditor.getState().brand.logos, ...added.filter((u) => u.kind === "image").map((u) => u.src)] });
                if (problems.length) useEditor.getState().set({ notice: problems.join(" ") });
              }}
            />
            Add a logo
          </label>
        </div>
      </SectionRow>
    </div>
  );
}

function Logo({ src, onRemove }: { src: string; onRemove: () => void }) {
  const url = useUrl(src);
  const place = () => {
    const known = useEditor.getState().uploads.find((u) => u.src === src);
    if (known) return placeUpload(known);
    const img = new Image();
    img.onload = () => placeUpload({ id: "", name: "Logo", src, w: img.naturalWidth || 400, h: img.naturalHeight || 400, kind: "image" });
    img.src = url ?? "";
  };
  return (
    <div className="group relative">
      <button onClick={place} title="Add to the page" className="checker block h-20 w-full overflow-hidden rounded-xl border border-[var(--border)] p-1.5">
        {url && <img src={url} alt="Logo" className="size-full object-contain" />}
      </button>
      <button
        onClick={onRemove} aria-label="Remove logo"
        className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-fg text-[var(--bg)] opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [&_svg]:size-3"
      >
        <X />
      </button>
    </div>
  );
}
