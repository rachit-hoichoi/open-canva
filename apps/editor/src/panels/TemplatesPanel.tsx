import { useMemo, useState } from "react";
import { makePage, TEMPLATES, type Template } from "@open-canva/core";
import { useEditor } from "@/store/editor";
import { applyTemplate } from "@/lib/applyTemplate";
import { PageThumb } from "@/ui/PageThumb";
import { ChipRow, PanelSearch } from "./PanelChrome";

const CATEGORIES = [...new Set(TEMPLATES.map((t) => t.category))];

/**
 * Templates panel: search, category chips and a grid of pictures. Templates are
 * generated locally from primitives; none are copied from Canva.
 */
export function TemplatesPanel() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const words = q.trim().toLowerCase();
  const list = TEMPLATES.filter(
    (t) => (!cat || t.category === cat) && `${t.name} ${t.category}`.toLowerCase().includes(words),
  );

  return (
    <div className="flex h-full flex-col">
      <PanelSearch value={q} onChange={setQ} placeholder="Search templates" />
      <ChipRow items={CATEGORIES} value={cat} onChange={setCat} />
      <div className="scrollbar-slim flex-1 overflow-y-auto px-4 pb-6">
        <div className="columns-2 gap-3">
          {list.map((t) => <TemplateTile key={t.id} t={t} />)}
        </div>
        {!list.length && (
          <p className="px-2 py-10 text-center text-[13px] text-fg-subtle">No templates match that search.</p>
        )}
      </div>
    </div>
  );
}

function TemplateTile({ t }: { t: Template }) {
  const w = useEditor((s) => s.doc.width), h = useEditor((s) => s.doc.height);
  const page = useMemo(() => ({ ...makePage(t.background, false), elements: t.build(w, h) }), [t, w, h]);
  const pages = 1 + (t.more?.length ?? 0);
  return (
    <button
      onClick={() => applyTemplate(t)}
      className="group mb-3 block w-full break-inside-avoid overflow-hidden rounded-xl border border-[var(--border)] text-left transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)]"
      title={pages > 1 ? `${t.name}, ${pages} pages` : t.name}
    >
      <div className="relative w-full overflow-hidden bg-[var(--subtle)]" style={{ aspectRatio: `${w} / ${h}` }}>
        <PageThumb page={page} width={360} />
        {pages > 1 && <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">{pages} pages</span>}
      </div>
      <div className="truncate px-2 py-1.5 text-[11px] text-fg-muted">{t.name}</div>
    </button>
  );
}
