import { useState } from "react";
import {
  Home, Undo2, Redo2, Cloud, CloudCheck, CloudAlert, Pencil, MessageSquare, ChevronDown,
  Share2, Printer, BarChart3, Download, Check,
} from "lucide-react";
import { useEditor } from "@/store/editor";
import { saveCurrent } from "@/lib/persistence";
import { Menu, type MenuEntry } from "@open-canva/ui";
import { PRESETS } from "@open-canva/core";
import { downloadDesign, type ExportFormat } from "@open-canva/render";

/**
 * Topbar — 57px, matching the observed shell.
 * Left: logo · File · Resize · Editing▾ · autosave · undo · redo
 * Centre: design title
 * Right: analytics · comments · Print · Share
 */
export function TopBar() {
  const doc = useEditor((s) => s.doc);
  const setTitle = useEditor((s) => s.setTitle);
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const past = useEditor((s) => s.past.length);
  const future = useEditor((s) => s.future.length);
  const newDoc = useEditor((s) => s.newDoc);
  const set = useEditor((s) => s.set);
  const [mode, setMode] = useState<"Editing" | "Commenting" | "Viewing">("Editing");
  // Save state lives in the store so the menu, ⌘S, the autosave and this
  // badge cannot disagree about whether the document is written.
  const dirty = useEditor((s) => s.dirty);
  const saveError = useEditor((s) => s.saveError);
  const saved = !dirty && !saveError;
  // Subscribed, not read once: a toggle that does not re-render shows a stale
  // tick the next time the menu opens.
  const showRulers = useEditor((s) => s.showRulers);
  const showGuides = useEditor((s) => s.showGuides);
  const dark = useEditor((s) => s.dark);

  const save = () => { void saveCurrent(); };

  const fileMenu: MenuEntry[] = [
    { kind: "header", label: doc.title, sub: `${doc.preset} · ${doc.width} × ${doc.height} px` },
    { kind: "item", label: "Create new design", onSelect: () => newDoc("presentation") },
    { kind: "item", label: "Make a copy", onSelect: () => {
        const copy = structuredClone(doc);
        copy.id = `d_${Math.random().toString(36).slice(2, 10)}`;
        copy.title = `${doc.title} (copy)`;
        useEditor.getState().setDoc(copy);
      } },
    { kind: "sep" },
    // These three are toggles, so they announce as checkboxes and show a tick.
    // Rendered as plain menu items they had no state at all — neither visible
    // nor announced — so there was no way to tell what was already on.
    {
      kind: "item", control: "checkbox", label: "Show rulers and guides", selected: showRulers,
      onSelect: () => set({ showRulers: !useEditor.getState().showRulers }),
    },
    {
      kind: "item", control: "checkbox", label: "Toggle smart guides", selected: showGuides,
      onSelect: () => set({ showGuides: !useEditor.getState().showGuides }),
    },
    { kind: "sep" },
    { kind: "item", label: "Save to this browser", shortcut: "⌘S", onSelect: () => { void save(); } },
    { kind: "item", label: "Download…", onSelect: () => downloadDesign(useEditor.getState(), "png") },
    { kind: "item", label: "Export JSON", onSelect: () => exportJson() },
    { kind: "item", label: "Import JSON…", onSelect: () => importJson() },
    { kind: "sep" },
    {
      kind: "item", control: "checkbox", label: "Dark mode", selected: dark,
      onSelect: () => useEditor.getState().toggleDark(),
    },
  ];

  const resizeMenu: MenuEntry[] = [
    { kind: "header", label: "Resize design", sub: "Switch the page to another preset" },
    ...Object.entries(PRESETS).map(([k, p]) => ({
      kind: "item" as const,
      label: p.label,
      sub: `${p.w} × ${p.h}`,
      selected: p.label === doc.preset,
      onSelect: () => {
        const s = useEditor.getState();
        s.commit();

        // Scale the content with the page rather than leaving it where it
        // was: resizing 1920×1080 down to a business card used to strand
        // elements hundreds of pixels off the canvas, where they could not be
        // rendered, exported, or even clicked to recover.
        const k = Math.min(p.w / s.doc.width, p.h / s.doc.height);
        const dx = (p.w - s.doc.width * k) / 2;
        const dy = (p.h - s.doc.height * k) / 2;
        const pages = s.doc.pages.map((pg) => ({
          ...pg,
          elements: pg.elements.map((el) => ({
            ...el,
            x: el.x * k + dx,
            y: el.y * k + dy,
            w: el.w * k,
            h: el.h * k,
            ...("fontSize" in el ? { fontSize: (el as { fontSize: number }).fontSize * k } : {}),
          })),
        }));

        s.set({ doc: { ...s.doc, width: p.w, height: p.h, preset: p.label, video: !!p.video, pages } });
        // A static doc resized to a video preset has no tracks yet, so the
        // timeline would render empty with nowhere to drop audio.
        if (p.video) useEditor.getState().ensureTimeline();
        s.requestFit();
      },
    })),
  ];

  const modeMenu: MenuEntry[] = (["Editing", "Commenting", "Viewing"] as const).map((m) => ({
    kind: "item",
    label: m,
    sub: m === "Editing" ? "Make changes" : m === "Commenting" ? "Add feedback" : "Read-only",
    selected: mode === m,
    onSelect: () => setMode(m),
  }));

  const shareMenu: MenuEntry[] = [
    { kind: "header", label: "Share design", sub: "Everything stays in this browser" },
    ...(["png", "jpg", "svg", "pdf"] as ExportFormat[]).map((f) => ({
      kind: "item" as const,
      label: `Download ${f.toUpperCase()}`,
      sub: f === "pdf" ? "All pages" : "Current page",
      onSelect: () => downloadDesign(useEditor.getState(), f),
    })),
    { kind: "sep" },
    { kind: "item", label: "Copy link", sub: "Not available offline", disabled: true },
  ];

  return (
    <header
      className="relative z-30 flex items-center gap-1 px-2 text-[var(--chrome-fg)]"
      style={{ height: "var(--topbar-h)", background: "var(--chrome)" }}
    >
      <button className="grid size-9 place-items-center rounded-lg hover:bg-[var(--chrome-hover)]" aria-label="Home">
        <Home className="size-[18px]" />
      </button>

      <Menu entries={fileMenu} trigger={<TopBtn>File</TopBtn>} />
      <Menu entries={resizeMenu} trigger={<TopBtn>Resize</TopBtn>} width={300} />
      <Menu
        entries={modeMenu}
        width={260}
        trigger={
          <TopBtn>
            <Pencil className="size-4" />
            {mode}
            <ChevronDown className="size-3.5 opacity-70" />
          </TopBtn>
        }
      />

      {/* A failed save must be visible: silently showing "saved" while the
          write failed is how people lose work. */}
      <button
        className={`grid size-9 place-items-center rounded-lg hover:bg-[var(--chrome-hover)] ${
          saveError ? "text-[#ff6b6b]" : ""
        }`}
        title={saveError ?? (saved ? "All changes saved" : "Unsaved changes")}
        aria-label={saveError ? `Save failed: ${saveError}` : saved ? "All changes saved" : "Unsaved changes"}
        onClick={() => { void save(); }}
      >
        {saveError ? <CloudAlert className="size-[18px]" />
          : saved ? <CloudCheck className="size-[18px] opacity-80" />
          : <Cloud className="size-[18px] opacity-80" />}
      </button>

      {saveError && (
        <span role="alert" className="max-w-[280px] truncate text-[12px] text-[#ff6b6b]">
          {saveError}
        </span>
      )}

      {/* undo/redo appear only once the doc is dirty, as observed */}
      {(past > 0 || future > 0) && (
        <>
          <button
            className="grid size-9 place-items-center rounded-lg hover:bg-[var(--chrome-hover)] disabled:opacity-35"
            onClick={undo} disabled={!past} aria-label="Undo" title="Undo ⌘Z"
          >
            <Undo2 className="size-[18px]" />
          </button>
          <button
            className="grid size-9 place-items-center rounded-lg hover:bg-[var(--chrome-hover)] disabled:opacity-35"
            onClick={redo} disabled={!future} aria-label="Redo" title="Redo ⇧⌘Z"
          >
            <Redo2 className="size-[18px]" />
          </button>
        </>
      )}

      {/* centre title */}
      <div className="absolute left-1/2 -translate-x-1/2">
        <input
          value={doc.title}
          onChange={(e) => { setTitle(e.target.value); useEditor.getState().markDirty(); }}
          aria-label="Design title"
          className="h-10 w-[278px] rounded-lg bg-transparent px-3 text-center text-sm text-[var(--chrome-fg)]/80 outline-none transition-colors hover:bg-[var(--chrome-hover)] focus:bg-[var(--chrome-hover)] focus:text-[var(--chrome-fg)]"
        />
      </div>

      <div className="ml-auto flex items-center gap-1">
        <button className="grid size-9 place-items-center rounded-lg hover:bg-[var(--chrome-hover)]" aria-label="Insights">
          <BarChart3 className="size-[18px]" />
        </button>
        <button className="grid size-9 place-items-center rounded-lg hover:bg-[var(--chrome-hover)]" aria-label="Comments">
          <MessageSquare className="size-[18px]" />
        </button>
        <button className="hidden h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-[var(--chrome-hover)] md:flex" onClick={() => window.print()}>
          <Printer className="size-4" /> Print
        </button>
        <Menu
          entries={shareMenu}
          align="end"
          width={300}
          trigger={
            <button className="flex h-9 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-[#16161c] transition-opacity hover:opacity-90">
              <Share2 className="size-4" /> Share
            </button>
          }
        />
      </div>
    </header>
  );
}

/**
 * `Menu` clones its trigger to attach onClick / aria-expanded, so the extra
 * props have to reach the real <button> — otherwise the menu never opens.
 */
function TopBtn({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-[var(--chrome-hover)]"
    >
      {children}
    </button>
  );
}


function exportJson() {
  const doc = useEditor.getState().doc;
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${doc.title || "design"}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function importJson() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json";
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    try {
      useEditor.getState().setDoc(JSON.parse(await f.text()));
      useEditor.getState().requestFit();
    } catch { alert("That file is not a valid Open Canva design."); }
  };
  input.click();
}
