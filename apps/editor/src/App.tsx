import { useEffect } from "react";
import { useEditor } from "@/store/editor";
import { TopBar } from "@/shell/TopBar";
import { restoreLatest, saveCurrent } from "@/lib/persistence";
import { Rail } from "@/shell/Rail";
import { PanelHost } from "@/shell/PanelHost";
import { Footer } from "@/shell/Footer";
import { PagesStrip } from "@/shell/PagesStrip";
import { ContextToolbar } from "@/shell/ContextToolbar";
import { ContextMenu } from "@/shell/ContextMenu";
import { SidePanels } from "@/panels/SidePanels";
import { Stage } from "@/canvas/Stage";
import { Timeline } from "@/shell/Timeline";
import { useShortcuts } from "@/shell/useShortcuts";
import { TEMPLATES } from "@open-canva/core";
import { applyTemplate } from "@/lib/applyTemplate";

export default function App() {
  useShortcuts();
  const doc = useEditor((s) => s.doc);
  const setDoc = useEditor((s) => s.setDoc);

  // Restore the last document, or seed a first-run design.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const doc = await restoreLatest();
      if (cancelled) return;
      if (doc) {
        setDoc(doc);
        // Repairs a document saved as a video but without tracks — the state
        // an earlier resize could leave behind.
        useEditor.getState().ensureTimeline();
        useEditor.getState().requestFit();
        return;
      }
      applyTemplate(TEMPLATES[0]);
      useEditor.getState().set({ past: [], future: [] });
    })();
    return () => { cancelled = true; };
  }, [setDoc]);

  // Autosave, debounced.
  useEffect(() => {
    const t = setTimeout(() => { void saveCurrent(); }, 800);
    return () => clearTimeout(t);
  }, [doc]);

  return (
    <div className="flex h-full flex-col bg-[var(--bg)]">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <Rail />
        <PanelHost />
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden" style={{ background: "var(--stage)" }} data-stage>
          {/* The stage gets only the space above the timeline: overlaid, the
              timeline hid the bottom of the frame and Fit centred the page behind it. */}
          <div className="relative min-h-0 flex-1">
            <Stage />
          </div>
          <ContextToolbar />
          <SidePanels />
          {doc.video ? <Timeline /> : <PagesStrip />}
        </main>
      </div>
      <Footer />
      <ContextMenu />
    </div>
  );
}
