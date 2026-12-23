import { useEffect } from "react";
import { useEditor } from "@/store/editor";
import { TopBar } from "@/shell/TopBar";
import { restoreLatest, saveCurrent, sweepFiles, unpackPictures } from "@/lib/persistence";
import { openLibrary } from "@/lib/library";
import { keepTextFitted } from "@/lib/refit";
import { Rail } from "@/shell/Rail";
import { PanelHost } from "@/shell/PanelHost";
import { Footer } from "@/shell/Footer";
import { PagesStrip } from "@/shell/PagesStrip";
import { ContextToolbar } from "@/shell/ContextToolbar";
import { ContextMenu } from "@/shell/ContextMenu";
import { DownloadDialog } from "@/shell/DownloadDialog";
import { Insights } from "@/shell/Insights";
import { Presenter } from "@/shell/Presenter";
import { Home } from "@/shell/Home";
import { SidePanels } from "@/panels/SidePanels";
import { ToolOptions } from "@/panels/ToolsPanel";
import { Stage } from "@/canvas/Stage";
import { SignatureDialog } from "@/canvas/SignatureDialog";
import { Notice } from "@/ui/Notice";
import { Timeline } from "@/shell/Timeline";
import { useShortcuts } from "@/shell/useShortcuts";
import { TEMPLATES } from "@open-canva/core";
import { applyTemplate } from "@/lib/applyTemplate";

export default function App() {
  useShortcuts();
  const doc = useEditor((s) => s.doc);
  const setDoc = useEditor((s) => s.setDoc);
  /** Something covers the editor, so nothing in it may take focus or a press. */
  const covered = useEditor((s) => s.view === "home" || !!s.presenting);

  // Restore the last document, or seed a first-run design.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await openLibrary();
      const found = await restoreLatest();
      const doc = found && await unpackPictures(found);
      if (cancelled) return;
      if (doc) {
        setDoc(doc);
        // Repairs a document saved as a video but without tracks — the state
        // an earlier resize could leave behind.
        useEditor.getState().ensureTimeline();
        useEditor.getState().requestFit();
      } else {
        applyTemplate(TEMPLATES[0]);
        useEditor.getState().set({ past: [], future: [] });
      }
      void sweepFiles();
    })();
    return () => { cancelled = true; };
  }, [setDoc]);

  useEffect(keepTextFitted, []);

  // Autosave, debounced.
  useEffect(() => {
    const t = setTimeout(() => { void saveCurrent(); }, 800);
    return () => clearTimeout(t);
  }, [doc]);

  return (
    <>
      <div inert={covered} className="flex h-full flex-col bg-[var(--bg)]">
        <TopBar />
        <div className="flex min-h-0 flex-1">
          <Rail />
          <PanelHost />
          <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden" style={{ background: "var(--stage)" }} data-stage>
            {/* The stage gets only the space above the timeline: overlaid, the
                timeline hid the bottom of the frame and Fit centred the page behind it. */}
            <div className="relative min-h-0 flex-1">
              <Stage />
              <ToolOptions />
            </div>
            <ContextToolbar />
            <SidePanels />
            {doc.video ? <Timeline /> : <PagesStrip />}
          </main>
        </div>
        <Footer />
      </div>
      <ContextMenu />
      <SignatureDialog />
      <DownloadDialog />
      <Insights />
      <Presenter />
      <Home />
      <Notice />
    </>
  );
}
