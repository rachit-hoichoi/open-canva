import {
  Home, Undo2, Redo2, Cloud, CloudCheck, CloudAlert, Pencil, Eye, ChevronDown, Share2, Printer, BarChart3, Play,
} from "lucide-react";
import { useEditor } from "@/store/editor";
import { saveCurrent } from "@/lib/persistence";
import { copyOf, exportJson, importJson, importPowerPoint, printDesign, show } from "@/lib/transfer";
import { scaledType } from "@/canvas/tools";
import { Menu, type MenuEntry } from "@open-canva/ui";
import { PRESETS, makeDoc, type AnyElement } from "@open-canva/core";
import type { ExportFormat } from "@open-canva/render";

const FORMATS: [ExportFormat, string][] = [
  ["png", "Picture with sharp edges"], ["jpg", "Small picture, good for photos"], ["svg", "Vector, scales to any size"],
  ["pdf", "Documents and printing"], ["pptx", "Slides you can edit in PowerPoint"], ["gif", "Short animation, no sound"], ["mp4", "Video with sound"],
];

/** Scale every page into a new size, content included, so nothing is stranded off the canvas. */
function resizeTo(p: (typeof PRESETS)[string]) {
  const s = useEditor.getState();
  s.commit();
  const k = Math.min(p.w / s.doc.width, p.h / s.doc.height);
  const dx = (p.w - s.doc.width * k) / 2, dy = (p.h - s.doc.height * k) / 2;
  const pages = s.doc.pages.map((pg) => ({
    ...pg,
    elements: pg.elements.map((el) => ({
      ...el, ...scaledType(el, k), x: el.x * k + dx, y: el.y * k + dy, w: el.w * k, h: el.h * k,
    }) as AnyElement),
  }));
  s.set({ doc: { ...s.doc, width: p.w, height: p.h, preset: p.label, video: !!p.video, pages } });
  // a still design made into a video has no tracks yet
  if (p.video) useEditor.getState().ensureTimeline();
  s.requestFit();
}

/**
 * Left: home, File, Resize, Editing or Viewing, save state, undo, redo.
 * Centre: the title. Right: statistics, print, present, share.
 */
export function TopBar() {
  const doc = useEditor((s) => s.doc);
  const setTitle = useEditor((s) => s.setTitle);
  const past = useEditor((s) => s.past.length);
  const future = useEditor((s) => s.future.length);
  const set = useEditor((s) => s.set);
  const viewing = useEditor((s) => s.viewing);
  // the save state lives in the store so the menu, ⌘S, the autosave and this badge cannot disagree
  const dirty = useEditor((s) => s.dirty);
  const saveError = useEditor((s) => s.saveError);
  const showRulers = useEditor((s) => s.showRulers);
  const showGuides = useEditor((s) => s.showGuides);
  const dark = useEditor((s) => s.dark);
  const saveState = saveError ? `Save failed: ${saveError}` : dirty ? "Unsaved changes" : "All changes saved";

  const fileMenu: MenuEntry[] = [
    { kind: "header", label: doc.title, sub: `${doc.preset} · ${doc.width} × ${doc.height} px` },
    { kind: "item", label: "Create new design", onSelect: () => show(makeDoc("presentation")) },
    { kind: "item", label: "Make a copy", onSelect: () => show(copyOf(doc)) },
    { kind: "sep" },
    { kind: "item", control: "checkbox", label: "Show rulers and guides", selected: showRulers, onSelect: () => set({ showRulers: !showRulers }) },
    { kind: "item", control: "checkbox", label: "Toggle smart guides", selected: showGuides, onSelect: () => set({ showGuides: !showGuides }) },
    { kind: "sep" },
    { kind: "item", label: "Save to this browser", shortcut: "⌘S", onSelect: () => { void saveCurrent(); } },
    { kind: "item", label: "Download…", onSelect: () => set({ download: "png" }) },
    { kind: "item", label: "Export JSON", onSelect: () => { void exportJson(); } },
    { kind: "item", label: "Import JSON…", onSelect: () => { void importJson(); } },
    { kind: "item", label: "Import PowerPoint…", onSelect: () => { void importPowerPoint(); } },
    { kind: "sep" },
    { kind: "item", control: "checkbox", label: "Dark mode", selected: dark, onSelect: () => useEditor.getState().toggleDark() },
  ];

  const resizeMenu: MenuEntry[] = [
    { kind: "header", label: "Resize design", sub: "Switch the page to another preset" },
    ...Object.entries(PRESETS).map(([, p]): MenuEntry => ({
      kind: "item", label: p.label, sub: `${p.w} × ${p.h}`, selected: p.label === doc.preset, onSelect: () => resizeTo(p),
    })),
  ];

  const enterViewing = () => { useEditor.getState().clearSelection(); set({ viewing: true, rail: null, tool: "select" }); };
  const modeMenu: MenuEntry[] = [
    { kind: "item", control: "radio", label: "Editing", sub: "Make changes", selected: !viewing, onSelect: () => set({ viewing: false }) },
    { kind: "item", control: "radio", label: "Viewing", sub: "Look without changing anything", selected: viewing, onSelect: enterViewing },
  ];

  const presentMenu: MenuEntry[] = [
    { kind: "item", label: "Present full screen", sub: "Arrow keys or a click move on", onSelect: () => set({ presenting: "show" }) },
    { kind: "item", label: "Presenter view", sub: "Notes, next slide and a timer for you", onSelect: () => set({ presenting: "presenter" }) },
  ];

  const shareMenu: MenuEntry[] = [
    { kind: "header", label: "Download", sub: "Files are made on this computer" },
    ...FORMATS.map(([f, sub]): MenuEntry => ({ kind: "item", label: f === "pptx" ? "PowerPoint" : f.toUpperCase(), sub, onSelect: () => set({ download: f }) })),
  ];

  return (
    <header className="relative z-30 flex items-center gap-1 px-2 text-[var(--chrome-fg)]" style={{ height: "var(--topbar-h)", background: "var(--chrome)" }}>
      <IconBtn label="Home" onClick={() => { void saveCurrent(); set({ view: "home" }); }}><Home /></IconBtn>
      <Menu entries={fileMenu} trigger={<TopBtn>File</TopBtn>} />
      {!viewing && <Menu entries={resizeMenu} trigger={<TopBtn>Resize</TopBtn>} width={300} />}
      <Menu
        entries={modeMenu}
        width={280}
        trigger={
          <TopBtn>
            {viewing ? <Eye className="size-4" /> : <Pencil className="size-4" />}
            {viewing ? "Viewing" : "Editing"}
            <ChevronDown className="size-3.5 opacity-70" />
          </TopBtn>
        }
      />

      {/* a failed save has to be visible: showing "saved" while the write failed is how people lose work */}
      <IconBtn label={saveState} className={saveError ? "text-[#ff6b6b]" : ""} onClick={() => { void saveCurrent(); }}>
        {saveError ? <CloudAlert /> : dirty ? <Cloud className="opacity-80" /> : <CloudCheck className="opacity-80" />}
      </IconBtn>
      {saveError && <span role="alert" className="max-w-[280px] truncate text-[12px] text-[#ff6b6b]">{saveError}</span>}

      {!viewing && (past > 0 || future > 0) && (
        <>
          <IconBtn label="Undo" title="Undo ⌘Z" disabled={!past} onClick={() => useEditor.getState().undo()}><Undo2 /></IconBtn>
          <IconBtn label="Redo" title="Redo ⇧⌘Z" disabled={!future} onClick={() => useEditor.getState().redo()}><Redo2 /></IconBtn>
        </>
      )}

      <div className="absolute left-1/2 hidden -translate-x-1/2 lg:block">
        <input
          value={doc.title}
          readOnly={viewing}
          onChange={(e) => { setTitle(e.target.value); useEditor.getState().markDirty(); }}
          aria-label="Design title"
          className="h-10 w-[240px] rounded-lg bg-transparent px-3 text-center text-sm text-[var(--chrome-fg)]/80 outline-none transition-colors hover:bg-[var(--chrome-hover)] focus:bg-[var(--chrome-hover)] focus:text-[var(--chrome-fg)]"
        />
      </div>

      <div className="ml-auto flex items-center gap-1">
        <IconBtn label="Design statistics" onClick={() => set({ insights: true })}><BarChart3 /></IconBtn>
        <TopBtn onClick={() => { void printDesign(); }}><Printer className="size-4" /> Print</TopBtn>
        <Menu entries={presentMenu} align="end" width={300} trigger={<TopBtn><Play className="size-4" /> Present</TopBtn>} />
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

type Btn = React.ButtonHTMLAttributes<HTMLButtonElement>;

function IconBtn({ label, className = "", ...rest }: Btn & { label: string }) {
  return (
    <button title={label} aria-label={label} {...rest} className={`grid size-9 shrink-0 place-items-center rounded-lg hover:bg-[var(--chrome-hover)] disabled:opacity-35 [&_svg]:size-[18px] ${className}`} />
  );
}

/** Extra props have to reach the button: `Menu` clones its trigger to open from it. */
function TopBtn(props: Btn) {
  return <button {...props} className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-[var(--chrome-hover)]" />;
}
