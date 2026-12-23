import { useRef, useState } from "react";
import { Hash, Type, Upload } from "lucide-react";
import { useEditor } from "@/store/editor";
import { makeText, type TextElement, type TextPreset } from "@open-canva/core";
import { PanelSearch, SectionRow } from "./PanelChrome";
import { addFonts, FONT_FILES, PAIRS, useFonts } from "@/lib/fonts";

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
  const addMany = useEditor((s) => s.addElements);
  const { all } = useFonts();
  const file = useRef<HTMLInputElement>(null);

  const cx = doc.width / 2, cy = doc.height / 2;
  // Scale preset sizes to the document so a business card does not get 72px type.
  const k = Math.min(doc.width, doc.height) / 1080;

  const sized = (p: TextPreset, font: string): TextElement => {
    const t = makeText(p, cx, cy, font);
    const w = Math.round(t.w * k), h = Math.round(t.h * k);
    return { ...t, fontSize: Math.max(8, Math.round(t.fontSize * k)), w, h, x: cx - w / 2, y: cy - h / 2 };
  };
  const insert = (p: TextPreset, font = brand.fonts[p === "body" ? "body" : p === "heading" ? "heading" : "subheading"]) => add(sized(p, font));

  /** A heading with a line of text under it, in two fonts that go together. */
  const insertPair = (head: string, body: string) => {
    const a = { ...sized("heading", head), text: head, align: "center" as const };
    const b = { ...sized("body", body), text: `Set with ${body}`, align: "center" as const };
    const top = cy - (a.h + b.h) / 2;
    addMany([{ ...a, y: top }, { ...b, y: top + a.h }]);
  };

  const match = (t: string) => t.toLowerCase().includes(q.trim().toLowerCase());
  const pairs = PAIRS.filter(([h, b]) => match(`${h} ${b}`));
  const fonts = all.filter(match);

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
            {pairs.map(([head, body]) => (
              <button
                key={head}
                onClick={() => insertPair(head, body)}
                className="w-full rounded-xl border border-[var(--border)] px-3 py-3 text-left transition-colors hover:bg-[var(--hover-layer)]"
              >
                <div className="truncate text-[19px] leading-tight text-fg" style={{ fontFamily: `"${head}", serif` }}>{head}</div>
                <div className="mt-0.5 truncate text-[12px] text-fg-muted" style={{ fontFamily: `"${body}", sans-serif` }}>with {body}</div>
              </button>
            ))}
          </div>
        </SectionRow>

        <SectionRow title="All fonts">
          <div className="space-y-1 px-4">
            <input
              ref={file} type="file" hidden multiple accept={FONT_FILES}
              onChange={async (e) => { const picked = [...(e.target.files ?? [])]; e.target.value = ""; await addFonts(picked); }}
            />
            <button
              onClick={() => file.current?.click()}
              className="mb-1 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-[13px] font-medium text-fg hover:bg-[var(--hover-layer)] [&_svg]:size-4"
            >
              <Upload /> Upload a font
            </button>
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
