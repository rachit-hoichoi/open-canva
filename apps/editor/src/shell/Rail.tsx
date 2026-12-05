import {
  LayoutTemplate, Shapes, Type, Palette, CloudUpload, PencilRuler,
  FolderOpen, Grid2x2Plus, Sparkles, Music,
} from "lucide-react";
import { useEditor, type RailTab } from "@/store/editor";

/**
 * Left rail — 72px wide, 72×72 tabs, icon over a 10px caption, with a
 * separator before the last item. Mirrors the observed 9-tab Canva rail.
 */
const TABS: { id: RailTab; label: string; icon: React.ReactNode; sepBefore?: boolean }[] = [
  { id: "templates", label: "Templates", icon: <LayoutTemplate /> },
  { id: "elements", label: "Elements", icon: <Shapes /> },
  { id: "text", label: "Text", icon: <Type /> },
  { id: "brand", label: "Brand", icon: <Palette /> },
  { id: "uploads", label: "Uploads", icon: <CloudUpload /> },
  { id: "audio", label: "Audio", icon: <Music /> },
  { id: "tools", label: "Tools", icon: <PencilRuler /> },
  { id: "projects", label: "Projects", icon: <FolderOpen /> },
  { id: "apps", label: "Apps", icon: <Grid2x2Plus /> },
  { id: "magic", label: "Magic", icon: <Sparkles />, sepBefore: true },
];

export function Rail() {
  const rail = useEditor((s) => s.rail);
  const setRail = useEditor((s) => s.setRail);

  return (
    <nav
      role="tablist"
      aria-label="Side panel"
      className="scrollbar-none z-20 flex shrink-0 flex-col items-center overflow-y-auto py-1.5 text-[var(--chrome-fg)]"
      style={{ width: "var(--rail-w)", background: "var(--rail)" }}
    >
      {TABS.map((t) => {
        const active = rail === t.id;
        return (
          <div key={t.id} className="contents">
            {t.sepBefore && <div className="my-1.5 h-px w-8 bg-white/12" />}
            <button
              role="tab"
              aria-selected={active}
              aria-label={t.label}
              onClick={() => setRail(t.id)}
              className="group grid size-[72px] shrink-0 place-items-center gap-1 rounded-xl transition-colors"
            >
              <span
                className={`grid size-9 place-items-center rounded-[12px] transition-colors [&_svg]:size-[22px] ${
                  active ? "bg-[var(--brand)] text-white" : "text-white/80 group-hover:bg-[var(--rail-active)]"
                }`}
              >
                {t.icon}
              </span>
              <span className={`text-[10px] leading-none ${active ? "text-white" : "text-white/70"}`}>{t.label}</span>
            </button>
          </div>
        );
      })}
    </nav>
  );
}
