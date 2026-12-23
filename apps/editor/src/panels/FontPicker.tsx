import { useRef, useState } from "react";
import { Check, Search, Upload } from "lucide-react";
import { addFonts, FONT_FILES, useFonts } from "@/lib/fonts";

export function FontPicker({ value, onChange }: { value: string; onChange: (f: string) => void }) {
  const [q, setQ] = useState("");
  const { own, all } = useFonts();
  const file = useRef<HTMLInputElement>(null);
  const list = all.filter((f) => f.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="space-y-2">
      <label className="flex h-9 items-center gap-2 rounded-xl bg-[var(--subtle)] px-2.5">
        <Search className="size-4 shrink-0 text-fg-subtle" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search fonts"
          className="w-full bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-subtle"
        />
      </label>
      <div className="scrollbar-slim max-h-72 overflow-y-auto">
        {list.map((f) => (
          <button
            key={f}
            onClick={() => onChange(f)}
            className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--hover-layer)]"
          >
            <span className="truncate text-[15px] text-fg" style={{ fontFamily: `"${f}", Inter, sans-serif` }}>{f}</span>
            {f === value ? <Check className="size-4 shrink-0 text-brand" /> : own.includes(f) && <span className="shrink-0 text-[11px] text-fg-subtle">Yours</span>}
          </button>
        ))}
        {!list.length && <p className="px-2 py-6 text-center text-[13px] text-fg-subtle">No fonts match “{q}”.</p>}
      </div>
      <input
        ref={file} type="file" hidden multiple accept={FONT_FILES}
        onChange={async (e) => {
          const picked = [...(e.target.files ?? [])];
          e.target.value = "";
          const [first] = await addFonts(picked);
          if (first) onChange(first);
        }}
      />
      <button onClick={() => file.current?.click()} className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-[13px] font-medium text-fg hover:bg-[var(--hover-layer)] [&_svg]:size-4">
        <Upload /> Upload a font
      </button>
    </div>
  );
}
