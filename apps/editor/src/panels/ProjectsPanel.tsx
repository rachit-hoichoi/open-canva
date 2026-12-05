import { useEffect, useState } from "react";
import { FileText, Trash2 } from "lucide-react";
import { useEditor } from "@/store/editor";
import { PRESETS, makeDoc } from "@open-canva/core";
import { SectionRow } from "./PanelChrome";
import type { DesignDoc } from "@open-canva/core";

const LIST_KEY = "open-canva:projects";

function readList(): DesignDoc[] {
  try { return JSON.parse(localStorage.getItem(LIST_KEY) || "[]"); } catch { return []; }
}
export function writeList(docs: DesignDoc[]) {
  try { localStorage.setItem(LIST_KEY, JSON.stringify(docs.slice(0, 40))); } catch { /* quota */ }
}

/** Saves the current doc into the local project list. */
export function stashCurrent() {
  const doc = useEditor.getState().doc;
  const list = readList().filter((d) => d.id !== doc.id);
  writeList([doc, ...list]);
}

export function ProjectsPanel() {
  const [list, setList] = useState<DesignDoc[]>([]);
  const setDoc = useEditor((s) => s.setDoc);
  const newDoc = useEditor((s) => s.newDoc);
  const current = useEditor((s) => s.doc);

  useEffect(() => { setList(readList()); }, [current.id]);

  return (
    <div className="scrollbar-slim flex h-full flex-col overflow-y-auto pb-6">
      <SectionRow title="Start a new design">
        <div className="grid grid-cols-2 gap-2 px-4">
          {Object.entries(PRESETS).slice(0, 8).map(([k, p]) => (
            <button
              key={k}
              onClick={() => { stashCurrent(); newDoc(k); }}
              className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--hover-layer)]"
            >
              <div className="truncate text-[13px] font-medium text-fg">{p.label}</div>
              <div className="text-[11px] text-fg-subtle tabular-nums">{p.w} × {p.h}</div>
            </button>
          ))}
        </div>
      </SectionRow>

      <SectionRow title="Saved in this browser">
        {list.length === 0 ? (
          <p className="px-4 text-[13px] text-fg-subtle">Nothing saved yet. Use File → Save.</p>
        ) : (
          <div className="space-y-1.5 px-4">
            {list.map((d) => (
              <div key={d.id} className="group flex items-center gap-2 rounded-xl border border-[var(--border)] p-2">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-text [&_svg]:size-4">
                  <FileText />
                </span>
                <button
                  onClick={() => { stashCurrent(); setDoc(d); useEditor.getState().requestFit(); }}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate text-[13px] font-medium text-fg">{d.title}</div>
                  <div className="truncate text-[11px] text-fg-subtle">
                    {d.preset} · {d.pages.length} page{d.pages.length === 1 ? "" : "s"}
                  </div>
                </button>
                <button
                  onClick={() => { const next = list.filter((x) => x.id !== d.id); writeList(next); setList(next); }}
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-fg-subtle opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger group-hover:opacity-100 [&_svg]:size-3.5"
                  aria-label={`Delete ${d.title}`}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
        )}
      </SectionRow>
    </div>
  );
}
