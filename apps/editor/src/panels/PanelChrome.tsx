import { ArrowLeft, Search, SlidersHorizontal } from "lucide-react";

/** Shared panel header: optional back arrow + title, matching the drilldown
 *  pattern seen in Elements → Shapes. */
export function PanelHeader({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <div className="flex items-center gap-2 px-4 pb-2 pt-3">
      {onBack && (
        <button
          onClick={onBack}
          aria-label="Back"
          className="grid size-8 place-items-center rounded-lg text-fg hover:bg-[var(--hover-layer)] [&_svg]:size-[18px]"
        >
          <ArrowLeft />
        </button>
      )}
      <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
    </div>
  );
}

/** Panel search field; `filter` adds the sliders button seen in Templates. */
export function PanelSearch({
  value, onChange, placeholder, filter,
}: { value: string; onChange: (v: string) => void; placeholder: string; filter?: boolean }) {
  return (
    <div className="px-4 pb-3 pt-1">
      <label className="flex h-11 items-center gap-2 rounded-xl bg-[var(--subtle)] px-3">
        <Search className="size-[18px] shrink-0 text-fg-subtle" />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle"
        />
        {filter && (
          <button className="grid size-7 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-[var(--hover-layer)] [&_svg]:size-4" aria-label="Show filters">
            <SlidersHorizontal />
          </button>
        )}
      </label>
    </div>
  );
}

/** Section row with a "See all" affordance, as used throughout Canva's panels. */
export function SectionRow({
  title, onSeeAll, children,
}: { title: string; onSeeAll?: () => void; children: React.ReactNode }) {
  return (
    <section className="pb-4">
      <div className="flex items-center justify-between px-4 pb-2">
        <h3 className="text-[13px] font-semibold text-fg">{title}</h3>
        {onSeeAll && (
          <button onClick={onSeeAll} className="rounded-lg px-1.5 py-0.5 text-[13px] text-fg-muted hover:bg-[var(--hover-layer)] hover:text-fg">
            See all
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

/** Horizontally scrolling chip row (template categories). */
export function ChipRow({
  items, value, onChange,
}: { items: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="scrollbar-none flex gap-2 overflow-x-auto px-4 pb-3">
      {items.map((c) => (
        <button
          key={c}
          onClick={() => onChange(value === c ? "" : c)}
          className={`h-8 shrink-0 rounded-full border px-3 text-[13px] font-medium transition-colors ${
            value === c
              ? "border-transparent bg-fg text-[var(--bg)]"
              : "border-[var(--border)] text-fg hover:bg-[var(--hover-layer)]"
          }`}
        >
          {c}
        </button>
      ))}
    </div>
  );
}
