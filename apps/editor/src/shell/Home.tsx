import { useMemo, useState } from "react";
import { ArrowRight, Folder, FolderPlus, LayoutGrid, Plus, Search, Trash2, Upload } from "lucide-react";
import { PRESETS } from "@open-canva/core";
import { useEditor } from "@/store/editor";
import { useDesigns, type Designs } from "@/lib/designs";
import { DesignCard } from "@/ui/DesignCard";
import { importJson, importPowerPoint } from "@/lib/transfer";
import { fieldClass, softButton } from "@/ui/controls";

/** Every saved design in one place: search, folders and starting something new. */
export function Home() {
  const view = useEditor((s) => s.view);
  return view === "home" ? <HomeScreen /> : null;
}

function HomeScreen() {
  const designs = useDesigns();
  const folders = useEditor((s) => s.folders);
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState<string | null>(null);
  const [custom, setCustom] = useState(false);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (designs.designs ?? []).filter((d) =>
      (!folder || folders.of[d.id] === folder) && (!q || d.title.toLowerCase().includes(q) || d.preset.toLowerCase().includes(q)));
  }, [designs.designs, query, folder, folders]);
  const count = (name: string) => (designs.designs ?? []).filter((d) => folders.of[d.id] === name).length;

  return (
    <div className="fixed inset-0 z-40 flex bg-[var(--bg)] text-fg" role="region" aria-label="Home">
      <aside className="flex w-60 shrink-0 flex-col gap-1 border-r border-[var(--border)] p-3 max-md:hidden">
        <button onClick={() => useEditor.setState({ view: "editor" })} className={`${softButton} mb-3 justify-between`}>
          Back to the open design <ArrowRight className="size-4" />
        </button>
        <FolderRow icon={<LayoutGrid />} label="All designs" count={designs.designs?.length ?? 0} on={!folder} onClick={() => setFolder(null)} />
        {folders.names.map((n) => (
          <FolderRow key={n} icon={<Folder />} label={n} count={count(n)} on={folder === n} onClick={() => setFolder(n)}
            onRemove={() => {
              if (folder === n) setFolder(null);
              useEditor.setState((s) => ({
                folders: {
                  names: s.folders.names.filter((x) => x !== n),
                  of: Object.fromEntries(Object.entries(s.folders.of).filter(([, f]) => f !== n)),
                },
              }));
            }}
          />
        ))}
        <NewFolder taken={folders.names} onAdd={(n) => { useEditor.setState((s) => ({ folders: { ...s.folders, names: [...s.folders.names, n] } })); setFolder(n); }} />
      </aside>

      <main className="scrollbar-slim min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1180px] px-8 py-8 max-md:px-4">
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <h1 className="text-[26px] font-semibold tracking-tight">{folder ?? "Your designs"}</h1>
            <label className="ml-auto flex h-10 w-72 items-center gap-2 rounded-xl bg-[var(--subtle)] px-3">
              <Search className="size-[18px] shrink-0 text-fg-subtle" />
              <input
                autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your designs" aria-label="Search your designs"
                className="w-full bg-transparent text-sm outline-none placeholder:text-fg-subtle"
              />
            </label>
            <button className={softButton} onClick={() => void importPowerPoint()}><Upload className="size-4" /> PowerPoint</button>
            <button className={softButton} onClick={() => void importJson()}><Upload className="size-4" /> JSON</button>
            <button className={`${softButton} md:hidden`} onClick={() => useEditor.setState({ view: "editor" })}>Back</button>
          </div>

          {folders.names.length > 0 && (
            <div className="scrollbar-none -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 md:hidden" aria-label="Folders">
              {[null, ...folders.names].map((n) => (
                <button key={n ?? ""} onClick={() => setFolder(n)} aria-pressed={folder === n}
                  className={`h-8 shrink-0 rounded-full border px-3 text-[13px] font-medium ${folder === n ? "border-transparent bg-brand-soft text-brand-text" : "border-[var(--border)]"}`}>
                  {n ?? "All designs"}
                </button>
              ))}
            </div>
          )}

          {!query && (
            <section className="mb-9" aria-label="Start a new design">
              <h2 className="mb-3 text-[14px] font-semibold">Start something new</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] scrollbar-none gap-3 max-md:-mx-4 max-md:flex max-md:overflow-x-auto max-md:px-4 max-md:[&>*]:w-32 max-md:[&>*]:shrink-0">
                {Object.entries(PRESETS).filter(([k]) => k !== "custom").map(([k, p]) => (
                  <button key={k} onClick={() => void designs.create(k)} className="group text-left">
                    <span className="grid h-24 place-items-center rounded-xl bg-[var(--subtle)] transition-colors group-hover:bg-[var(--hover-layer)]">
                      <span className="block rounded-[3px] border border-[var(--border)] bg-white shadow-sm" style={{ aspectRatio: `${p.w} / ${p.h}`, ...(p.w >= p.h ? { width: 72 } : { height: 66 }) }} />
                    </span>
                    <span className="mt-1.5 block truncate text-[13px] font-medium">{p.label}</span>
                    <span className="block text-[12px] tabular-nums text-fg-subtle">{p.w} × {p.h}</span>
                  </button>
                ))}
                <button onClick={() => setCustom((c) => !c)} aria-expanded={custom} className="group text-left">
                  <span className="grid h-24 place-items-center rounded-xl border border-dashed border-[var(--border)] text-fg-muted group-hover:bg-[var(--hover-layer)]"><Plus className="size-6" /></span>
                  <span className="mt-1.5 block text-[13px] font-medium">Custom size</span>
                </button>
              </div>
              {custom && <CustomSize designs={designs} />}
            </section>
          )}

          <h2 className="mb-3 text-[14px] font-semibold">{query ? `Matches for “${query.trim()}”` : folder ? "In this folder" : "Recent"}</h2>
          {designs.designs === null ? null : shown.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-4 gap-y-6">
              {shown.map((d) => <DesignCard key={d.id} design={d} designs={designs} />)}
            </div>
          ) : (
            <p className="text-[14px] text-fg-subtle">
              {query ? "No design has that in its name." : folder ? "Nothing here yet. Use a design's menu to move it into this folder." : "Nothing saved yet."}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

function FolderRow({ icon, label, count, on, onClick, onRemove }: { icon: React.ReactNode; label: string; count: number; on: boolean; onClick: () => void; onRemove?: () => void }) {
  return (
    <div className={`group flex items-center rounded-lg ${on ? "bg-brand-soft text-brand-text" : "hover:bg-[var(--hover-layer)]"}`}>
      <button onClick={onClick} aria-current={on || undefined} className="flex h-9 min-w-0 flex-1 items-center gap-2 px-2.5 text-left text-[13px] font-medium [&_svg]:size-4 [&_svg]:shrink-0">
        {icon}<span className="truncate">{label}</span><span className="ml-auto text-[12px] font-normal tabular-nums opacity-70">{count}</span>
      </button>
      {onRemove && (
        <button onClick={onRemove} title="Remove folder; its designs stay" aria-label={`Remove folder ${label}`} className="grid size-8 place-items-center opacity-0 focus-visible:opacity-100 group-hover:opacity-70 [&_svg]:size-3.5"><Trash2 /></button>
      )}
    </div>
  );
}

function NewFolder({ taken, onAdd }: { taken: string[]; onAdd: (n: string) => void }) {
  const [on, setOn] = useState(false);
  if (!on) return <button onClick={() => setOn(true)} className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] text-fg-muted hover:bg-[var(--hover-layer)]"><FolderPlus className="size-4" /> New folder</button>;
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      const n = String(new FormData(e.currentTarget).get("name") ?? "").trim();
      if (n && !taken.includes(n)) onAdd(n);
      setOn(false);
    }}>
      <input name="name" autoFocus maxLength={60} placeholder="Folder name" aria-label="Folder name" onBlur={(e) => { if (!e.target.value.trim()) setOn(false); }} onKeyDown={(e) => { if (e.key === "Escape") setOn(false); }} className={`${fieldClass} w-full`} />
    </form>
  );
}

function CustomSize({ designs }: { designs: Designs }) {
  const [w, setW] = useState(1200);
  const [h, setH] = useState(800);
  const ok = (n: number) => Number.isFinite(n) && n >= 40 && n <= 8000;
  return (
    <form className="mt-4 flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (ok(w) && ok(h)) void designs.create("custom", Math.round(w), Math.round(h)); }}>
      <label className="w-28 text-[12px] text-fg-muted">Width (px)<input type="number" min={40} max={8000} value={w} onChange={(e) => setW(+e.target.value)} className={`${fieldClass} mt-1 block`} /></label>
      <label className="w-28 text-[12px] text-fg-muted">Height (px)<input type="number" min={40} max={8000} value={h} onChange={(e) => setH(+e.target.value)} className={`${fieldClass} mt-1 block`} /></label>
      <button disabled={!ok(w) || !ok(h)} className={softButton}>Create</button>
      <span className="pb-2 text-[12px] text-fg-subtle">40 to 8000</span>
    </form>
  );
}
