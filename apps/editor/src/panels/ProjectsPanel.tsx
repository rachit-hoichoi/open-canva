import { Home as HomeIcon } from "lucide-react";
import { PRESETS } from "@open-canva/core";
import { SectionRow } from "./PanelChrome";
import { useDesigns } from "@/lib/designs";
import { DesignCard } from "@/ui/DesignCard";
import { useEditor } from "@/store/editor";
import { saveCurrent } from "@/lib/persistence";

/** Saved designs beside the page; Home has the same ones with search and folders. */
export function ProjectsPanel() {
  const designs = useDesigns();
  const list = designs.designs;

  return (
    <div className="scrollbar-slim flex h-full flex-col overflow-y-auto pb-6">
      <SectionRow
        title="Your designs"
        onSeeAll={() => { void saveCurrent(); useEditor.setState({ view: "home" }); }}
      >
        {!list ? null : list.length === 0 ? (
          <p className="px-4 text-[13px] text-fg-subtle">Nothing saved yet. Your work is saved here as you go.</p>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-4 px-4">
            {list.slice(0, 12).map((d) => <DesignCard key={d.id} design={d} designs={designs} small />)}
          </div>
        )}
        {list && list.length > 12 && (
          <button
            onClick={() => useEditor.setState({ view: "home" })}
            className="mx-4 mt-4 flex h-10 w-[calc(100%-2rem)] items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-[13px] font-medium text-fg hover:bg-[var(--hover-layer)] [&_svg]:size-4"
          >
            <HomeIcon /> See all {list.length} designs
          </button>
        )}
      </SectionRow>

      <SectionRow title="Start a new design">
        <div className="grid grid-cols-2 gap-2 px-4">
          {Object.entries(PRESETS).map(([k, p]) => (
            <button
              key={k}
              onClick={() => void designs.create(k)}
              className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--hover-layer)]"
            >
              <div className="truncate text-[13px] font-medium text-fg">{p.label}</div>
              <div className="text-[11px] text-fg-subtle tabular-nums">{p.w} × {p.h}</div>
            </button>
          ))}
        </div>
      </SectionRow>
    </div>
  );
}
