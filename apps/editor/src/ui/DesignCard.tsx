import { useState } from "react";
import { MoreHorizontal, Copy, Trash2, PencilLine, FolderInput, Film } from "lucide-react";
import type { DesignSummary } from "@open-canva/api";
import { Menu, type MenuEntry } from "@open-canva/ui";
import { useEditor } from "@/store/editor";
import { ago, type Designs } from "@/lib/designs";

/** One saved design: its first page, its name, and a menu. */
export function DesignCard({ design: d, designs, small }: { design: DesignSummary; designs: Designs; small?: boolean }) {
  const folders = useEditor((s) => s.folders);
  const [naming, setNaming] = useState(false);
  const [asking, setAsking] = useState(false);
  const here = designs.current === d.id;

  const move = (folder: string | null) => useEditor.setState((s) => {
    const of = { ...s.folders.of };
    if (folder) of[d.id] = folder; else delete of[d.id];
    return { folders: { ...s.folders, of } };
  });

  const entries: MenuEntry[] = [
    { kind: "item", label: "Rename", icon: <PencilLine />, onSelect: () => setNaming(true) },
    { kind: "item", label: "Make a copy", icon: <Copy />, onSelect: () => void designs.duplicate(d.id) },
    ...(folders.names.length ? [{
      kind: "item" as const, label: "Move to folder", icon: <FolderInput />,
      submenu: [
        { kind: "item" as const, label: "No folder", control: "radio" as const, selected: !folders.of[d.id], onSelect: () => move(null) },
        ...folders.names.map((n) => ({ kind: "item" as const, label: n, control: "radio" as const, selected: folders.of[d.id] === n, onSelect: () => move(n) })),
      ],
    }] : []),
    { kind: "sep" },
    { kind: "item", label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => setAsking(true) },
  ];

  return (
    <div className="group relative min-w-0">
      <button
        onClick={() => void designs.open(d.id)}
        aria-label={`Open ${d.title}`}
        className={`grid w-full place-items-center overflow-hidden rounded-xl border bg-[var(--subtle)] p-2 transition-shadow hover:shadow-[var(--shadow-card)] ${
          here ? "border-[var(--brand)]" : "border-[var(--border)]"
        } ${small ? "h-28" : "h-44"}`}
      >
        {d.thumbnail
          ? <img src={d.thumbnail} alt="" className="max-h-full max-w-full rounded object-contain shadow-sm" />
          : <span className="rounded border border-dashed border-[var(--border)]" style={{ aspectRatio: d.width / d.height, height: "70%" }} />}
        {d.video && <Film aria-label="Video" className="absolute left-2.5 top-2.5 size-4 rounded bg-black/55 p-0.5 text-white" />}
      </button>

      <div className="mt-1.5 flex items-start gap-1">
        <div className="min-w-0 flex-1">
          {naming ? (
            <input
              autoFocus
              defaultValue={d.title}
              aria-label="Design name"
              onFocus={(e) => e.target.select()}
              onBlur={(e) => { setNaming(false); if (e.target.value !== d.title) void designs.rename(d.id, e.target.value); }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") { e.currentTarget.value = d.title; e.currentTarget.blur(); }
              }}
              className="w-full rounded-md border border-[var(--brand)] bg-[var(--bg)] px-1.5 text-[13px] text-fg outline-none"
            />
          ) : (
            <p className="truncate text-[13px] font-medium text-fg">{d.title}</p>
          )}
          <p className="truncate text-[12px] text-fg-subtle">
            {here ? "Open now" : ago(d.updatedAt)} · {d.pages} {d.pages === 1 ? "page" : "pages"}
          </p>
        </div>
        <Menu
          width={200}
          align="end"
          entries={entries}
          trigger={
            <button aria-label={`More for ${d.title}`} className="grid size-7 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-[var(--hover-layer)] [&_svg]:size-4">
              <MoreHorizontal />
            </button>
          }
        />
      </div>

      {asking && (
        <div role="alertdialog" aria-label="Delete this design?" className="absolute inset-x-0 top-0 z-10 grid h-full content-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-center shadow-[var(--shadow-card)]">
          <p className="text-[13px] font-medium text-fg">Delete this design?</p>
          <p className="text-[12px] text-fg-subtle">It cannot be brought back.</p>
          <div className="flex justify-center gap-2">
            <button autoFocus onClick={() => setAsking(false)} className="h-8 rounded-lg border border-[var(--border)] px-3 text-[13px] text-fg hover:bg-[var(--hover-layer)]">Keep</button>
            <button onClick={() => { setAsking(false); void designs.remove(d.id); }} className="h-8 rounded-lg bg-[#c9252d] px-3 text-[13px] font-medium text-white hover:opacity-90">Delete</button>
          </div>
        </div>
      )}
    </div>
  );
}
