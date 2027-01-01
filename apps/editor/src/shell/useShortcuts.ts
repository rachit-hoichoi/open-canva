import { useEffect } from "react";
import { cloneElements, expandGroups, makeTable, makeText, parseGrid, sanitizeElement, type AnyElement } from "@open-canva/core";
import { inFrame, useEditor } from "@/store/editor";
import { pasteGrid } from "@/canvas/TableEditor";
import { importFiles, placeUpload } from "@/lib/importFiles";
import { saveCurrent } from "@/lib/persistence";

/**
 * Keyboard map. The ⌘-combinations below are the ones Canva exposes in its own
 * context menus (⌘C, ⌥⌘C, ⌘V, ⌘D, ⌘⏎, ⌥⌘N, ⌥⇧L, ⌘K, ⌘F); the rest are
 * conventional editor bindings.
 */
let clipboard: AnyElement[] = [];
// Style is only meaningful between elements of the same kind, and must never
// carry identity or content: pasting a text's "style" used to copy its kind and
// text too, turning the target shape into a text box.
let styleClipboard: { kind: AnyElement["kind"]; style: Partial<AnyElement> } | null = null;

type State = ReturnType<typeof useEditor.getState>;
/** The selection with every group's members and every frame's photo, so copies and nudges carry them along. */
const withMembers = (s: State) => {
  const els = s.page().elements;
  const ids = new Set(expandGroups(s.selection, els));
  for (const e of els) if (ids.has(e.id) && e.kind === "frame" && e.childId) ids.add(e.childId);
  return els.filter((e) => ids.has(e.id));
};

/** Our own elements on the system clipboard, so they can be pasted into another tab. */
const MIME = "application/x-open-canva";

/** Copy the selection, group members included. Shared by ⌘C and the context menu. */
export function copySelection() {
  const s = useEditor.getState();
  if (s.selection.length) clipboard = withMembers(s); // elements are never changed in place
}

/** What an element is, rather than how it looks: never carried by Copy style. */
const CONTENT = new Set([
  "id", "kind", "x", "y", "w", "h", "rotation", "name", "locked", "hidden", "link", "flipX", "flipY",
  "text", "spans", "src", "poster", "duration", "trimStart", "trimEnd", "crop", "offsetX", "offsetY",
  "frameId", "childId", "childIds", "shape", "paths", "vw", "vh", "cells", "cols", "rows",
  "chart", "title", "labels", "series",
]);

/** Copy the first selected element's style. Shared by ⌥⌘C and the toolbar's Copy style. */
export function copyStyle() {
  const one = useEditor.getState().selected()[0];
  if (!one || one.kind === "group") return;
  const style = Object.fromEntries(Object.entries(one).filter(([k]) => !CONTENT.has(k)));
  styleClipboard = { kind: one.kind, style: style as Partial<AnyElement> };
}

export const canPasteStyle = () => !!styleClipboard && useEditor.getState().selected().some((e) => e.kind === styleClipboard!.kind);

/** Give the copied style to every selected element of the same kind. */
export function pasteStyle() {
  if (!styleClipboard) return;
  const { kind, style } = styleClipboard, s = useEditor.getState();
  const patches = Object.fromEntries(withMembers(s).filter((e) => e.kind === kind && !e.locked)
    // styling given to single words would show through the new one
    .map((e) => [e.id, e.kind === "text" ? { ...style, spans: undefined } : style]));
  if (Object.keys(patches).length) s.updateElements(patches as Record<string, Partial<AnyElement>>);
}

/** Paste fresh copies, offset so they don't hide the originals. Shared by ⌘V and the context menu. */
export function pasteClipboard() {
  if (!clipboard.length) return;
  const copies = cloneElements(clipboard, 24, 24);
  useEditor.getState().addElements(copies, copies.filter((c) => !inFrame(c)).map((c) => c.id));
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);

/** Whether the page being edited is not what the user is looking at. */
const elsewhere = (s: State) => s.view === "home" || !!s.presenting || !!document.querySelector("dialog[open]");

function onCopy(e: ClipboardEvent) {
  const s = useEditor.getState();
  if (isTyping(e.target) || elsewhere(s) || !s.selection.length) return;
  if (window.getSelection()?.toString()) return; // words picked in a panel
  copySelection();
  e.clipboardData?.setData(MIME, JSON.stringify(clipboard));
  e.clipboardData?.setData("text/plain", clipboard.flatMap((el) => (el.kind === "text" ? [el.text] : [])).join("\n"));
  e.preventDefault();
  if (e.type === "cut" && !s.viewing) s.removeSelected();
}

async function onPaste(e: ClipboardEvent) {
  const s = useEditor.getState();
  if (isTyping(e.target) || elsewhere(s) || s.viewing || !e.clipboardData) return;
  e.preventDefault();
  // all read now: the browser empties it once the event is over
  const ours = e.clipboardData.getData(MIME), text = e.clipboardData.getData("text/plain").trim(), files = [...e.clipboardData.files];
  if (ours) {
    try {
      const raw: unknown = JSON.parse(ours);
      clipboard = (Array.isArray(raw) ? raw : []).map(sanitizeElement).filter((el) => !!el);
    } catch { return; }
    pasteClipboard();
  } else if (files.length) {
    const { added, problems } = await importFiles(files);
    const frame = s.selected().length === 1 && s.selected()[0].kind === "frame" ? s.selected()[0].id : null;
    added.forEach((u, i) => placeUpload(u, undefined, i ? null : frame));
    if (problems.length) s.set({ notice: problems.join(" ") });
  } else if (text) {
    const { width, height } = s.doc, grid = parseGrid(text);
    if (text.includes("\t") && grid.length > 1 && grid.length <= 60 && grid[0].length <= 20) {
      // cells copied from a spreadsheet
      const w = width * 0.7, table = makeTable(grid.length, grid[0].length, width / 2, height / 2, w, Math.min(height * 0.8, grid.length * w * 0.06));
      s.addElements([{ ...table, ...pasteGrid(table, 0, 0, grid) }]);
    } else {
      const el = makeText("body", width / 2, height / 2, s.brand.fonts.body);
      s.addElements([{ ...el, text: text.slice(0, 20_000) }]);
    }
  } else pasteClipboard();
}

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = isTyping(t);
      const s = useEditor.getState();
      if (elsewhere(s)) return;
      const mod = e.metaKey || e.ctrlKey;

      // Escape always works, even while typing. A menu or a popover that just
      // closed on it has used it up.
      if (e.key === "Escape") {
        if (e.defaultPrevented) return;
        if (s.editingTextId) s.setEditingText(null);
        else if (s.tool !== "select") s.setTool("select");
        else if (s.sidePanel) s.setSidePanel(null);
        else s.clearSelection();
        return;
      }
      // A focused slider is not text entry and has no undo of its own: let ⌘Z/⌘Y
      // through, or undo straight after a slider drag silently did nothing.
      const slider = t instanceof HTMLInputElement && t.type === "range";
      if (typing && !(slider && mod && /^[zy]$/i.test(e.key))) return;

      // ——— clipboard ———
      // Plain ⌘C, ⌘X and ⌘V are left to the copy, cut and paste events, which
      // can also carry files and text from other programs.
      if (mod && !e.altKey && /^[cxv]$/i.test(e.key)) return;
      if (mod && e.altKey && e.code === "KeyC") { copyStyle(); e.preventDefault(); return; }
      if (s.viewing && !((mod && /^[s0=+-]$/i.test(e.key)) || e.key === "PageDown" || e.key === "PageUp" || (s.doc.video && e.key === " "))) return;
      if (mod && e.altKey && e.code === "KeyV") { pasteStyle(); e.preventDefault(); return; }

      // ——— history ———
      if (mod && e.key.toLowerCase() === "z") {
        e.shiftKey ? s.redo() : s.undo();
        e.preventDefault(); return;
      }
      if (mod && e.key.toLowerCase() === "y") { s.redo(); e.preventDefault(); return; }

      // ——— document ———
      if (mod && e.altKey && e.key === "Enter") { s.set({ presenting: "show" }); e.preventDefault(); return; }
      if (mod && e.key === "Enter") { s.addPage(); e.preventDefault(); return; }
      if (mod && e.key.toLowerCase() === "d") { s.duplicateSelected(); e.preventDefault(); return; }
      if (mod && e.key.toLowerCase() === "a") { s.selectAll(); e.preventDefault(); return; }
      // saveCurrent reports into the store, so a failure here surfaces in the
      // topbar exactly as it does from the File menu.
      if (mod && e.key.toLowerCase() === "s") { void saveCurrent(); e.preventDefault(); return; }
      if (mod && e.key.toLowerCase() === "g") {
        e.shiftKey ? s.ungroupSelection() : s.groupSelection();
        e.preventDefault(); return;
      }
      // ⌥⇧L, as the context menu and the README both advertise. This was
      // bound to ⌥⌘L, so the documented combination did nothing.
      // `e.key` under Option on macOS is the composed character, not "l", so
      // match on `e.code` instead.
      if (e.altKey && e.shiftKey && !mod && e.code === "KeyL") {
        const locked = s.selected().every((x) => x.locked);
        s.updateSelected({ locked: !locked });
        e.preventDefault(); return;
      }

      // ——— z-order ———
      if (mod && e.key === "]") { e.shiftKey ? s.bringToFront() : s.bringForward(); e.preventDefault(); return; }
      if (mod && e.key === "[") { e.shiftKey ? s.sendToBack() : s.sendBackward(); e.preventDefault(); return; }

      // ——— delete ———
      if (e.key === "Delete" || e.key === "Backspace") {
        if (s.selection.length) { s.removeSelected(); e.preventDefault(); }
        else if (s.selectedClipId) { s.deleteClip(s.selectedClipId, true); e.preventDefault(); }
        return;
      }

      // ——— timeline (video docs) ———
      if (s.doc.video) {
        if (e.key === " ") { s.setPlaying(!s.playing); e.preventDefault(); return; }
        if (!mod && e.key.toLowerCase() === "s" && !s.selection.length) {
          s.splitAtPlayhead(); e.preventDefault(); return;
        }
        // J/K/L transport, as every NLE binds it
        if (!mod && e.key.toLowerCase() === "k") { s.setPlaying(false); e.preventDefault(); return; }
        if (!mod && e.key.toLowerCase() === "l") { s.setPlaying(true); e.preventDefault(); return; }
        if (!mod && e.key.toLowerCase() === "j") {
          s.setPlaying(false); s.setPlayhead(Math.max(0, s.playhead - 1)); e.preventDefault(); return;
        }
        if (!s.selection.length && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
          // step the playhead by one frame, or one second with shift
          const step = e.shiftKey ? 1 : 1 / (s.doc.fps ?? 30);
          s.setPlaying(false);
          s.setPlayhead(s.playhead + (e.key === "ArrowLeft" ? -step : step));
          e.preventDefault(); return;
        }
        if (e.key === "Home") { s.setPlaying(false); s.setPlayhead(0); e.preventDefault(); return; }
      }

      // ——— nudge ———
      if (e.key.startsWith("Arrow") && s.selection.length) {
        const step = e.shiftKey ? 10 : 1;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key as string];
        // a group's box is derived from its members, so move the members; locked ones stay
        const movers = withMembers(s).filter((el) => el.kind !== "group" && !el.locked);
        if (d && movers.length) {
          s.commit();
          for (const el of movers) s.updateElement(el.id, { x: el.x + d[0], y: el.y + d[1] }, true);
          e.preventDefault();
        }
        return;
      }

      // ——— arrows flip pages when nothing is selected (still docs) ———
      // A selected element is nudged above, and a video doc steps the playhead
      // with Left/Right earlier; otherwise arrows move through the pages, as
      // people expect of a slide strip.
      if (!s.doc.video && !s.selection.length && e.key.startsWith("Arrow")) {
        const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
        const target = Math.max(0, Math.min(s.doc.pages.length - 1, s.pageIndex + delta));
        if (target !== s.pageIndex) s.setPageIndex(target);
        e.preventDefault();
        return;
      }

      // ——— zoom ———
      if (mod && (e.key === "=" || e.key === "+")) { s.zoomBy(1.2); e.preventDefault(); return; }
      if (mod && e.key === "-") { s.zoomBy(1 / 1.2); e.preventDefault(); return; }
      if (mod && e.key === "0") { s.requestFit(); e.preventDefault(); return; }

      // ——— pages ———
      // In a video document the timeline drives pageIndex from the playhead,
      // so setting the index alone was reverted on the next frame. Move the
      // playhead to the target scene instead and let the page follow.
      if (e.key === "PageDown" || e.key === "PageUp") {
        const delta = e.key === "PageDown" ? 1 : -1;
        const target = Math.max(0, Math.min(s.doc.pages.length - 1, s.pageIndex + delta));
        if (s.doc.video) {
          const page = s.doc.pages[target];
          const clip = (s.doc.clips ?? []).find((c) => c.kind === "scene" && c.pageId === page?.id);
          s.setPlaying(false);
          // +1ms so the playhead lands inside the scene, not on its exclusive
          // boundary with the one before.
          if (clip) s.setPlayhead(clip.start + 0.001);
        }
        s.setPageIndex(target);
        e.preventDefault(); return;
      }

      // ——— single-key tools (as in Canva: T text, R rectangle, L line, D draw, S sticky note) ———
      if (!mod && !e.altKey) {
        const k = e.key.toLowerCase();
        // each is a tool of its own: the next press or drag on the page uses it
        const tool = ({ v: "select", t: "text", r: "shape", l: "line", d: "draw", s: "sticky" } as const)[k];
        if (tool) {
          s.setTool(tool);
          if (tool === "shape") s.set({ shapeTool: "rect" });
          e.preventDefault();
        }
      }
    };

    const paste = (e: ClipboardEvent) => void onPaste(e);
    window.addEventListener("keydown", onKey);
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCopy);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("copy", onCopy);
      window.removeEventListener("cut", onCopy);
      window.removeEventListener("paste", paste);
    };
  }, []);
}
