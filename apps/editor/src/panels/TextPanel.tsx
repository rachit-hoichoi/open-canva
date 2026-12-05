import { useState } from "react";
import { Type, Hash } from "lucide-react";
import { useEditor } from "@/store/editor";
import { makeText, type TextPreset } from "@open-canva/core";
import { PanelSearch, SectionRow } from "./PanelChrome";
import { FONTS } from "./FontPicker";

/**
 * Text panel. Mirrors the observed layout: search, a primary "Add a text box"
 * button, the brand-kit row, then the three default text styles rendered at
 * their real sizes, then font combinations.
 */
export function TextPanel() {
  const [q, setQ] = useState("");
  const doc = useEditor((s) => s.doc);
  const add = useEditor((s) => s.addElement);
  const brand = useEditor((s) => s.brand);
  const setRail = useEditor((s) => s.setRail);

  const cx = doc.width / 2, cy = doc.height / 2;
  // Scale preset sizes to the document so a business card does not get 72px type.
  const k = Math.min(doc.width, doc.height) / 1080;

  const insert = (p: TextPreset, font?: string) => {
    const t = makeText(p, cx, cy, font ?? (p === "body" ? brand.fonts.body : p === "heading" ? brand.fonts.heading : brand.fonts.subheading));
    t.fontSize = Math.max(8, Math.round(t.fontSize * k));
    t.w = Math.round(t.w * k);
    t.h = Math.round(t.h * k);
    t.x = cx - t.w / 2;
    t.y = cy - t.h / 2;
    add(t);
  };

  const combos = [
    { head: "Playfair Display", body: "Inter" },
    { head: "Archivo Black", body: "Space Grotesk" },
    { head: "DM Serif Display", body: "Lora" },
    { head: "Anton", body: "Poppins" },
    { head: "Lobster", body: "Montserrat" },
    { head: "Abril Fatface", body: "Inter" },
  ].filter((c) => !q || `${c.head} ${c.body}`.toLowerCase().includes(q.toLowerCase()));

  const fonts = FONTS.filter((f) => !q || f.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="flex h-full flex-col">
      <PanelSearch value={q} onChange={setQ} placeholder="Search fonts and combinations" />

      <div className="scrollbar-slim flex-1 overflow-y-auto pb-6">
        <div className="space-y-2 px-4 pb-4">
          <button
            onClick={() => insert("body")}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            <Type className="size-[18px]" /> Add a text box
          </button>
          <button
            onClick={() => {
              const t = makeText("body", cx, cy, brand.fonts.body);
              t.text = `Page ${useEditor.getState().pageIndex + 1}`;
              t.fontSize = Math.max(8, Math.round(24 * k));
              add(t);
            }}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-sm font-medium text-fg transition-colors hover:bg-[var(--hover-layer)]"
          >
            <Hash className="size-4" /> Page number
          </button>
        </div>

        <SectionRow title="Default text styles">
          <div className="space-y-2 px-4">
            <StyleCard onClick={() => insert("heading")} font={brand.fonts.heading} size={26} weight={700}>
              Add a heading
            </StyleCard>
            <StyleCard onClick={() => insert("subheading")} font={brand.fonts.subheading} size={18} weight={600}>
              Add a subheading
            </StyleCard>
            <StyleCard onClick={() => insert("body")} font={brand.fonts.body} size={13} weight={400}>
              Add a little bit of body text
            </StyleCard>
          </div>
        </SectionRow>

        <SectionRow title="Font combinations">
          <div className="space-y-2 px-4">
            {combos.map((c) => (
              <button
                key={c.head}
                onClick={() => insert("heading", c.head)}
                className="w-full rounded-xl border border-[var(--border)] px-3 py-3 text-left transition-colors hover:bg-[var(--hover-layer)]"
              >
                <div className="truncate text-[19px] leading-tight text-fg" style={{ fontFamily: `"${c.head}", serif` }}>
                  {c.head}
                </div>
                <div className="mt-0.5 truncate text-[12px] text-fg-muted" style={{ fontFamily: `"${c.body}", sans-serif` }}>
                  with {c.body}
                </div>
              </button>
            ))}
          </div>
        </SectionRow>

        <SectionRow title="All fonts">
          <div className="space-y-1 px-4">
            {fonts.map((f) => (
              <button
                key={f}
                onClick={() => insert("heading", f)}
                className="w-full truncate rounded-lg px-2 py-2 text-left text-[17px] text-fg hover:bg-[var(--hover-layer)]"
                style={{ fontFamily: `"${f}", sans-serif` }}
              >
                {f}
              </button>
            ))}
          </div>
        </SectionRow>
      </div>
    </div>
  );
}

function StyleCard({
  children, onClick, font, size, weight,
}: { children: React.ReactNode; onClick: () => void; font: string; size: number; weight: number }) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center rounded-xl border border-[var(--border)] px-4 py-3 text-left transition-colors hover:bg-[var(--hover-layer)]"
      style={{ fontFamily: `"${font}", sans-serif`, fontSize: size, fontWeight: weight }}
    >
      <span className="truncate text-fg">{children}</span>
    </button>
  );
}
