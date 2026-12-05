import { useState } from "react";
import { useEditor } from "@/store/editor";
import { TEMPLATES, type Template } from "@open-canva/core";
import { applyTemplate } from "@/lib/applyTemplate";
import { ChipRow, PanelSearch } from "./PanelChrome";

/**
 * Templates panel — search + category chips + a 2-column thumbnail grid,
 * matching the observed layout. Templates here are generated locally from
 * primitives; none are copied from Canva.
 */
export function TemplatesPanel() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const doc = useEditor((s) => s.doc);

  const cats = [...new Set(TEMPLATES.map((t) => t.category))];
  const list = TEMPLATES.filter(
    (t) => (!cat || t.category === cat) && (!q || t.name.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <div className="flex h-full flex-col">
      <PanelSearch value={q} onChange={setQ} placeholder={`Search ${doc.preset} templates`} filter />
      <ChipRow items={cats} value={cat} onChange={setCat} />
      <div className="scrollbar-slim flex-1 overflow-y-auto px-4 pb-6">
        <div className="grid grid-cols-2 gap-3">
          {list.map((t) => (
            <TemplateTile key={t.id} t={t} />
          ))}
        </div>
        {!list.length && (
          <p className="px-2 py-10 text-center text-[13px] text-fg-subtle">No templates match that search.</p>
        )}
      </div>
    </div>
  );
}

function TemplateTile({ t }: { t: Template }) {
  const doc = useEditor((s) => s.doc);
  const ratio = doc.width / doc.height;
  return (
    <button
      onClick={() => applyTemplate(t)}
      className="group overflow-hidden rounded-xl border border-[var(--border)] text-left transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)]"
      title={t.name}
    >
      <div className="relative w-full overflow-hidden" style={{ aspectRatio: String(ratio) }}>
        <TemplatePreview t={t} />
      </div>
      <div className="truncate px-2 py-1.5 text-[11px] text-fg-muted">{t.name}</div>
    </button>
  );
}

/** Renders the template's own primitives into a scaled preview. */
function TemplatePreview({ t }: { t: Template }) {
  const doc = useEditor((s) => s.doc);
  const els = t.build(doc.width, doc.height);
  return (
    <svg viewBox={`0 0 ${doc.width} ${doc.height}`} className="block size-full" preserveAspectRatio="xMidYMid slice">
      <rect width={doc.width} height={doc.height} fill={t.background} />
      {els.map((e) => {
        if (e.kind === "text") {
          return (
            <text
              key={e.id}
              x={e.align === "center" ? e.x + e.w / 2 : e.x}
              y={e.y + e.h * 0.68}
              textAnchor={e.align === "center" ? "middle" : "start"}
              fontFamily={`${e.fontFamily}, sans-serif`}
              fontSize={e.fontSize}
              fontWeight={e.fontWeight}
              fill={e.color}
            >
              {e.text.split("\n")[0]}
            </text>
          );
        }
        if (e.kind === "shape") {
          return <rect key={e.id} x={e.x} y={e.y} width={e.w} height={e.h} rx={e.cornerRadius} fill={e.fill} />;
        }
        if (e.kind === "line") {
          return (
            <line key={e.id} x1={e.x} y1={e.y + e.h / 2} x2={e.x + e.w} y2={e.y + e.h / 2}
                  stroke={e.stroke} strokeWidth={e.strokeWidth} />
          );
        }
        return null;
      })}
    </svg>
  );
}
