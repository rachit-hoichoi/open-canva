import { useState } from "react";
import {
  Shapes as ShapesIcon, Minus, Frame, Image as ImageIcon, Grid3x3, Sparkles,
} from "lucide-react";
import { useEditor } from "@/store/editor";
import { makeFrame, makeLine, makeShape } from "@open-canva/core";
import { FRAME_SHAPES, SHAPE_GROUPS, shapePath } from "@open-canva/core";
import type { ShapeKind } from "@open-canva/core";
import { PanelHeader, PanelSearch, SectionRow } from "./PanelChrome";

type View = "root" | "shapes" | "lines" | "frames";

/**
 * Elements panel. Root shows "Browse categories" as a 3-column icon grid;
 * picking one drills into a sub-view with a back arrow — the observed pattern.
 */
export function ElementsPanel() {
  const [view, setView] = useState<View>("root");
  const [q, setQ] = useState("");
  const doc = useEditor((s) => s.doc);
  const add = useEditor((s) => s.addElement);

  const cx = doc.width / 2, cy = doc.height / 2;
  const unit = Math.min(doc.width, doc.height);

  const addShape = (k: ShapeKind) => add(makeShape(k, cx, cy, Math.round(unit * 0.28)));
  const addFrame = (k: ShapeKind) => add(makeFrame(k, cx, cy, Math.round(unit * 0.38)));

  if (view === "shapes" || (q && SHAPE_GROUPS.some((g) => g.items.some((i) => i.includes(q.toLowerCase()))))) {
    return (
      <div className="flex h-full flex-col">
        <PanelHeader title="Shapes" onBack={() => setView("root")} />
        <PanelSearch value={q} onChange={setQ} placeholder="Search shapes" />
        <div className="scrollbar-slim flex-1 overflow-y-auto pb-6">
          {SHAPE_GROUPS.map((g) => {
            const items = g.items.filter((i) => !q || i.includes(q.toLowerCase()));
            if (!items.length) return null;
            return (
              <SectionRow key={g.title} title={g.title}>
                <div className="grid grid-cols-5 gap-2 px-4">
                  {items.map((k) => (
                    <ShapeTile key={k} kind={k} onClick={() => addShape(k)} />
                  ))}
                </div>
              </SectionRow>
            );
          })}
        </div>
      </div>
    );
  }

  if (view === "frames") {
    return (
      <div className="flex h-full flex-col">
        <PanelHeader title="Frames" onBack={() => setView("root")} />
        <p className="px-4 pb-3 text-[13px] text-fg-subtle">Add a frame, then drop an upload onto it to clip the image.</p>
        <div className="scrollbar-slim flex-1 overflow-y-auto px-4 pb-6">
          <div className="grid grid-cols-3 gap-2">
            {FRAME_SHAPES.map((k) => (
              <ShapeTile key={k} kind={k} onClick={() => addFrame(k)} tall />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (view === "lines") {
    const presets = [
      { label: "Line", cap: "none" as const },
      { label: "Arrow", cap: "arrow" as const },
      { label: "Dot", cap: "dot" as const },
      { label: "Square", cap: "square" as const },
      { label: "Diamond", cap: "diamond" as const },
    ];
    return (
      <div className="flex h-full flex-col">
        <PanelHeader title="Lines" onBack={() => setView("root")} />
        <div className="scrollbar-slim flex-1 space-y-2 overflow-y-auto px-4 pb-6">
          {presets.map((p) => (
            <button
              key={p.label}
              onClick={() => {
                const l = makeLine(cx, cy, Math.round(doc.width * 0.4));
                l.endCap = p.cap;
                add(l);
              }}
              className="flex h-14 w-full items-center gap-3 rounded-xl border border-[var(--border)] px-3 text-left text-sm text-fg transition-colors hover:bg-[var(--hover-layer)]"
            >
              <svg viewBox="0 0 100 20" className="h-5 w-24 text-fg">
                <path d="M2,10 H90" stroke="currentColor" strokeWidth="2" fill="none" />
                {p.cap === "arrow" && <path d="M88,4 L98,10 L88,16 Z" fill="currentColor" />}
                {p.cap === "dot" && <circle cx="93" cy="10" r="5" fill="currentColor" />}
                {p.cap === "square" && <rect x="88" y="5" width="10" height="10" fill="currentColor" />}
                {p.cap === "diamond" && <path d="M93,3 L99,10 L93,17 L87,10 Z" fill="currentColor" />}
              </svg>
              {p.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const categories: { label: string; icon: React.ReactNode; go?: View; hint?: string }[] = [
    { label: "Shapes", icon: <ShapesIcon />, go: "shapes" },
    { label: "Lines", icon: <Minus />, go: "lines" },
    { label: "Frames", icon: <Frame />, go: "frames" },
    { label: "Photos", icon: <ImageIcon />, hint: "Use Uploads" },
    { label: "Grids", icon: <Grid3x3 />, hint: "Soon" },
    { label: "Magic", icon: <Sparkles />, hint: "Soon" },
  ];

  return (
    <div className="flex h-full flex-col">
      <PanelSearch value={q} onChange={setQ} placeholder="Search elements" />
      <div className="scrollbar-slim flex-1 overflow-y-auto pb-6">
        <SectionRow title="Recently used">
          <div className="grid grid-cols-5 gap-2 px-4">
            {(["rect", "circle", "triangle", "star5", "arrow-right"] as ShapeKind[]).map((k) => (
              <ShapeTile key={k} kind={k} onClick={() => addShape(k)} />
            ))}
          </div>
        </SectionRow>

        <SectionRow title="Browse categories">
          <div className="grid grid-cols-3 gap-2 px-4">
            {categories.map((c) => (
              <button
                key={c.label}
                onClick={() => c.go && setView(c.go)}
                disabled={!c.go}
                className="group flex aspect-square flex-col items-center justify-center gap-2 rounded-xl border border-[var(--border)] transition-colors hover:bg-[var(--hover-layer)] disabled:opacity-45"
              >
                <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-text [&_svg]:size-5">
                  {c.icon}
                </span>
                <span className="text-[12px] font-medium text-fg">{c.label}</span>
                {c.hint && <span className="text-[10px] text-fg-subtle">{c.hint}</span>}
              </button>
            ))}
          </div>
        </SectionRow>
      </div>
    </div>
  );
}

function ShapeTile({ kind, onClick, tall }: { kind: ShapeKind; onClick: () => void; tall?: boolean }) {
  return (
    <button
      onClick={onClick}
      aria-label={kind}
      title={kind}
      className={`grid place-items-center rounded-xl border border-[var(--border)] p-2 transition-colors hover:bg-[var(--hover-layer)] ${tall ? "aspect-square" : "aspect-square"}`}
    >
      <svg viewBox="0 0 100 100" className="size-full text-fg" preserveAspectRatio="xMidYMid meet">
        <path d={shapePath(kind)} fill="currentColor" />
      </svg>
    </button>
  );
}
