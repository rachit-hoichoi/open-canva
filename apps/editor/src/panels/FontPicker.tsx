import { useState } from "react";
import { Check, Search } from "lucide-react";

/** Fonts loaded in index.html. Keep the two lists in sync. */
export const FONTS = [
  "Inter", "Playfair Display", "Lora", "Montserrat", "Oswald", "Poppins",
  "Bebas Neue", "Pacifico", "Caveat", "Space Grotesk", "DM Serif Display",
  "Archivo Black", "Lobster", "Anton", "Abril Fatface", "JetBrains Mono",
];

export function FontPicker({ value, onChange }: { value: string; onChange: (f: string) => void }) {
  const [q, setQ] = useState("");
  const list = FONTS.filter((f) => f.toLowerCase().includes(q.toLowerCase()));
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
            {f === value && <Check className="size-4 shrink-0 text-brand" />}
          </button>
        ))}
        {!list.length && <p className="px-2 py-6 text-center text-[13px] text-fg-subtle">No fonts match “{q}”.</p>}
      </div>
    </div>
  );
}
