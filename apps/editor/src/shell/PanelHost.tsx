import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEditor } from "@/store/editor";
import { TemplatesPanel } from "@/panels/TemplatesPanel";
import { ElementsPanel } from "@/panels/ElementsPanel";
import { TextPanel } from "@/panels/TextPanel";
import { BrandPanel } from "@/panels/BrandPanel";
import { UploadsPanel } from "@/panels/UploadsPanel";
import { AudioPanel } from "@/panels/AudioPanel";
import { ToolsPanel } from "@/panels/ToolsPanel";
import { ProjectsPanel } from "@/panels/ProjectsPanel";

/**
 * Hosts the open rail panel. 361px for normal panels; Tools renders as a
 * narrow 56px floating toolbar instead, matching the observed behaviour.
 * The collapse chevron sits on the panel's right edge, vertically centred.
 */
export function PanelHost() {
  const rail = useEditor((s) => s.rail);
  const setRail = useEditor((s) => s.setRail);
  const viewing = useEditor((s) => s.viewing);

  if (viewing) return null;
  if (!rail) {
    return (
      <button
        onClick={() => setRail("templates")}
        className="absolute left-[var(--rail-w)] top-1/2 z-20 grid h-14 w-5 -translate-y-1/2 place-items-center rounded-r-lg border border-l-0 border-[var(--border)] bg-[var(--raised)] text-fg-muted shadow-sm hover:text-fg [&_svg]:size-4"
        aria-label="Open panel"
      >
        <ChevronRight />
      </button>
    );
  }

  const narrow = rail === "tools";

  return (
    <div
      className="relative z-10 flex shrink-0 border-r border-[var(--border)] bg-[var(--panel)]"
      style={{ width: narrow ? 56 : "var(--panel-w)" }}
    >
      <div className="flex min-w-0 flex-1 flex-col">
        {rail === "templates" && <TemplatesPanel />}
        {rail === "elements" && <ElementsPanel />}
        {rail === "text" && <TextPanel />}
        {rail === "brand" && <BrandPanel />}
        {rail === "uploads" && <UploadsPanel />}
        {rail === "audio" && <AudioPanel />}
        {rail === "tools" && <ToolsPanel />}
        {rail === "projects" && <ProjectsPanel />}
      </div>

      <button
        onClick={() => setRail(rail)}
        className="absolute -right-5 top-1/2 grid h-14 w-5 -translate-y-1/2 place-items-center rounded-r-lg border border-l-0 border-[var(--border)] bg-[var(--raised)] text-fg-muted shadow-sm hover:text-fg [&_svg]:size-4"
        aria-label="Collapse panel"
      >
        <ChevronLeft />
      </button>
    </div>
  );
}
