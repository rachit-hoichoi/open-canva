import { useEffect } from "react";
import { useEditor } from "@/store/editor";
import { cloneElements, expandGroups } from "@open-canva/core";
import type { AnyElement } from "@open-canva/core";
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
/** The selection with every group's members, so copies and nudges carry them along. */
const withMembers = (s: State) => {
  const els = s.page().elements;
  const ids = expandGroups(s.selection, els);
  return els.filter((e) => ids.includes(e.id));
};

/** Copy the selection, group members included. Shared by ⌘C and the context menu. */
export function copySelection() {
  clipboard = withMembers(useEditor.getState()).map((el) => structuredClone(el));
}

/** Copy the first selected element's style. Shared by ⌥⌘C and the toolbar's Copy style. */
export function copyStyle() {
  const one = useEditor.getState().selected()[0];
  if (!one || one.kind === "group") return;
  const {
    id, kind, x, y, w, h, rotation, name, locked, hidden,
    text, src, frameId, childId, childIds, ...style
  } = one as AnyElement & Record<string, unknown>;
  styleClipboard = { kind, style: style as Partial<AnyElement> };
}

/** Paste fresh copies, offset so they don't hide the originals. Shared by ⌘V and the context menu. */
export function pasteClipboard() {
  if (!clipboard.length) return;
  const s = useEditor.getState();
  s.commit();
  const copies = cloneElements(clipboard, 24, 24);
  const pages = s.doc.pages.map((p, i) => (i === s.pageIndex ? { ...p, elements: [...p.elements, ...copies] } : p));
  s.set({ doc: { ...s.doc, pages, updatedAt: Date.now() }, selection: copies.map((c) => c.id) });
}

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      const s = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;

      // Escape always works, even while typing.
      if (e.key === "Escape") {
        if (s.editingTextId) s.setEditingText(null);
        else if (s.sidePanel) s.setSidePanel(null);
        else s.clearSelection();
        return;
      }
      // A focused slider is not text entry and has no undo of its own: let ⌘Z/⌘Y
      // through, or undo straight after a slider drag silently did nothing.
      const slider = t instanceof HTMLInputElement && t.type === "range";
      if (typing && !(slider && mod && /^[zy]$/i.test(e.key))) return;

      // ——— clipboard ———
      if (mod && e.key.toLowerCase() === "c") {
        if (e.altKey) copyStyle();
        else copySelection();
        e.preventDefault(); return;
      }
      if (mod && e.key.toLowerCase() === "v") {
        if (e.altKey && styleClipboard) {
          const { kind, style } = styleClipboard;
          const targets = withMembers(s).filter((el) => el.kind === kind && !el.locked);
          if (targets.length) {
            s.commit();
            for (const el of targets) s.updateElement(el.id, style, true);
          }
        } else {
          pasteClipboard();
        }
        e.preventDefault(); return;
      }
      if (mod && e.key.toLowerCase() === "x") {
        copySelection();
        s.removeSelected();
        e.preventDefault(); return;
      }

      // ——— history ———
      if (mod && e.key.toLowerCase() === "z") {
        e.shiftKey ? s.redo() : s.undo();
        e.preventDefault(); return;
      }
      if (mod && e.key.toLowerCase() === "y") { s.redo(); e.preventDefault(); return; }

      // ——— document ———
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

      // ——— single-key tools (Canva uses T for text, R rect, L line) ———
      if (!mod && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "t") { s.setRail("text"); e.preventDefault(); }
        else if (k === "r") { s.setRail("elements"); e.preventDefault(); }
        else if (k === "v") { s.setTool("select"); e.preventDefault(); }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
