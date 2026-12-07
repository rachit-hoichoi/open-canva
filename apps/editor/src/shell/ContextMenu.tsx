import { useEffect, useState } from "react";
import { useEditor } from "@/store/editor";
import { MenuSurface, type MenuEntry } from "@open-canva/ui";
import { copySelection, pasteClipboard } from "./useShortcuts";

/**
 * Right-click menus. Entries and shortcut hints follow the two observed Canva
 * context menus (element vs empty canvas) — see UX-SPEC §8.
 */
export function ContextMenu() {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  // Actions are stable; read the rest imperatively when the menu opens so this
  // component does not re-render on every document change.
  const selection = useEditor((st) => st.selection);
  const showGuides = useEditor((st) => st.showGuides);
  const s = useEditor.getState();

  useEffect(() => {
    const onCtx = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      // only inside the stage area
      if (!t.closest("[data-stage]")) return;
      e.preventDefault();
      setAt({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener("contextmenu", onCtx);
    return () => window.removeEventListener("contextmenu", onCtx);
  }, []);

  if (!at) return null;
  const hasSel = selection.length > 0;
  const locked = hasSel && s.selected().every((e) => e.locked);

  const elementEntries: MenuEntry[] = [
    { kind: "item", label: "Copy", shortcut: "⌘C", onSelect: copySelection },
    { kind: "item", label: "Duplicate", shortcut: "⌘D", onSelect: s.duplicateSelected },
    { kind: "item", label: "Delete", shortcut: "Delete", danger: true, onSelect: s.removeSelected },
    { kind: "sep" },
    {
      kind: "item", label: "Layer",
      submenu: [
        { kind: "item", label: "Bring forward", shortcut: "⌘]", onSelect: s.bringForward },
        { kind: "item", label: "Send backward", shortcut: "⌘[", onSelect: s.sendBackward },
        { kind: "item", label: "Bring to front", shortcut: "⇧⌘]", onSelect: s.bringToFront },
        { kind: "item", label: "Send to back", shortcut: "⇧⌘[", onSelect: s.sendToBack },
      ],
    },
    {
      kind: "item", label: "Align to page",
      submenu: (["left", "center", "right", "top", "middle", "bottom"] as const).map((h) => ({
        kind: "item" as const,
        label: h[0].toUpperCase() + h.slice(1),
        onSelect: () => s.alignSelection(h),
      })),
    },
    { kind: "sep" },
    { kind: "item", label: "Group", shortcut: "⌘G", onSelect: s.groupSelection },
    { kind: "item", label: "Ungroup", shortcut: "⇧⌘G", onSelect: s.ungroupSelection },
    { kind: "item", label: locked ? "Unlock" : "Lock", shortcut: "⌥⇧L", onSelect: () => s.updateSelected({ locked: !locked }) },
    { kind: "sep" },
    { kind: "item", label: "Set as page background", onSelect: () => {
        const one = s.selected()[0];
        if (one && one.kind === "shape") s.setPageBackground(one.fill);
      } },
  ];

  const canvasEntries: MenuEntry[] = [
    { kind: "item", label: "Paste", shortcut: "⌘V", onSelect: pasteClipboard },
    { kind: "item", label: "Select all", shortcut: "⌘A", onSelect: s.selectAll },
    { kind: "sep" },
    { kind: "item", label: "Duplicate page", onSelect: () => s.duplicatePage(s.pageIndex) },
    { kind: "item", label: "Add page", shortcut: "⌘⏎", onSelect: () => s.addPage() },
    { kind: "item", label: "Delete page", danger: true, onSelect: () => s.deletePage(s.pageIndex) },
    { kind: "sep" },
    { kind: "item", label: showGuides ? "Hide smart guides" : "Show smart guides", onSelect: () => useEditor.getState().set({ showGuides: !showGuides }) },
    { kind: "item", label: "Fit to screen", shortcut: "⌘0", onSelect: s.requestFit },
  ];

  return (
    <MenuSurface
      open
      onClose={() => setAt(null)}
      x={Math.min(at.x, window.innerWidth - 250)}
      y={Math.min(at.y, window.innerHeight - 320)}
      width={242}
      entries={hasSel ? elementEntries : canvasEntries}
    />
  );
}
