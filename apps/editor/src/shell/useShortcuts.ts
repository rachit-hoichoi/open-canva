import { useEffect } from "react";
import { useEditor } from "@/store/editor";
import { cloneElement } from "@open-canva/core";
import type { AnyElement } from "@open-canva/core";
import { saveCurrent } from "@/lib/persistence";

/**
 * Keyboard map. The ⌘-combinations below are the ones Canva exposes in its own
 * context menus (⌘C, ⌥⌘C, ⌘V, ⌘D, ⌘⏎, ⌥⌘N, ⌥⇧L, ⌘K, ⌘F); the rest are
 * conventional editor bindings.
 */
let clipboard: AnyElement[] = [];
let styleClipboard: Partial<AnyElement> | null = null;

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
      if (typing) return;

      // ——— clipboard ———
      if (mod && e.key.toLowerCase() === "c") {
        if (e.altKey) {
          const one = s.selected()[0];
          if (one) {
            const { id, x, y, w, h, rotation, ...style } = one as AnyElement & Record<string, unknown>;
            styleClipboard = style as Partial<AnyElement>;
          }
        } else {
          clipboard = s.selected().map((el) => structuredClone(el));
        }
        e.preventDefault(); return;
      }
      if (mod && e.key.toLowerCase() === "v") {
        if (e.altKey && styleClipboard) { s.updateSelected(styleClipboard); }
        else if (clipboard.length) {
          s.commit();
          const copies = clipboard.map((el) => cloneElement(el, 24, 24));
          const pages = s.doc.pages.map((p, i) =>
            i === s.pageIndex ? { ...p, elements: [...p.elements, ...copies] } : p,
          );
          s.set({ doc: { ...s.doc, pages }, selection: copies.map((c) => c.id) });
        }
        e.preventDefault(); return;
      }
      if (mod && e.key.toLowerCase() === "x") {
        clipboard = s.selected().map((el) => structuredClone(el));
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
        if (d) {
          s.commit();
          for (const el of s.selected()) s.updateElement(el.id, { x: el.x + d[0], y: el.y + d[1] }, true);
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
