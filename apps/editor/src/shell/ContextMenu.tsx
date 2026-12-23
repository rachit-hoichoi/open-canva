import { useEffect, useState } from "react";
import { useEditor } from "@/store/editor";
import { MenuSurface, type MenuEntry } from "@open-canva/ui";
import { canPasteStyle, copySelection, copyStyle, pasteClipboard, pasteStyle } from "./useShortcuts";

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
      if (useEditor.getState().viewing) return;
      setAt({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener("contextmenu", onCtx);
    return () => window.removeEventListener("contextmenu", onCtx);
  }, []);

  if (!at) return null;
  const hasSel = selection.length > 0;
  const one = hasSel && s.selected().length === 1 ? s.selected()[0] : null;
  const locked = hasSel && s.selected().every((e) => e.locked);

  // turned over, words would only be unreadable
  const flippable = hasSel ? s.selected().filter((e) => !["text", "table", "chart", "group"].includes(e.kind) && !e.locked) : [];
  const flip = (way: "flipX" | "flipY") => s.updateElements(Object.fromEntries(flippable.map((e) => [e.id, { [way]: !e[way] }])));

  const elementEntries: MenuEntry[] = [
    { kind: "item", label: "Copy", shortcut: "⌘C", onSelect: copySelection },
    { kind: "item", label: "Copy style", shortcut: "⌥⌘C", onSelect: copyStyle },
    { kind: "item", label: "Paste style", shortcut: "⌥⌘V", disabled: !canPasteStyle(), onSelect: pasteStyle },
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
    {
      kind: "item", label: "Flip", disabled: !flippable.length,
      submenu: [
        { kind: "item", label: "Left to right", onSelect: () => flip("flipX") },
        { kind: "item", label: "Top to bottom", onSelect: () => flip("flipY") },
      ],
    },
    { kind: "sep" },
    { kind: "item", label: "Group", shortcut: "⌘G", disabled: s.selection.length < 2, onSelect: s.groupSelection },
    { kind: "item", label: "Ungroup", shortcut: "⇧⌘G", disabled: !s.selected().some((e) => e.kind === "group"), onSelect: s.ungroupSelection },
    { kind: "item", label: locked ? "Unlock" : "Lock", shortcut: "⌥⇧L", onSelect: () => s.updateSelected({ locked: !locked }) },
    { kind: "sep" },
    { kind: "item", label: "Set as page background", disabled: !(one?.kind === "shape" || (one?.kind === "image" && !one.frameId)), onSelect: () => {
        if (one?.kind === "shape") s.setPageBackground(one.fill);
        if (one?.kind === "image") {
          // fills the page behind everything, and stays put while the rest is moved
          const back = { ...one, x: 0, y: 0, w: s.doc.width, h: s.doc.height, rotation: 0, fit: "cover" as const, offsetX: 0, offsetY: 0, crop: undefined, cornerRadius: 0, locked: true };
          s.edit((doc) => ({
            ...doc,
            pages: doc.pages.map((p, i) => i === s.pageIndex ? { ...p, elements: [back, ...p.elements.filter((e) => e.id !== one.id)] } : p),
          }));
          s.clearSelection();
        }
      } },
  ];

  const canvasEntries: MenuEntry[] = [
    { kind: "item", label: "Paste", shortcut: "⌘V", onSelect: pasteClipboard },
    { kind: "item", label: "Select all", shortcut: "⌘A", onSelect: s.selectAll },
    { kind: "sep" },
    { kind: "item", label: "Duplicate page", onSelect: () => s.duplicatePage(s.pageIndex) },
    { kind: "item", label: "Add page", shortcut: "⌘⏎", onSelect: () => s.addPage() },
    { kind: "item", label: "Delete page", danger: true, onSelect: () => s.deletePage(s.pageIndex) },
    { kind: "item", label: "Page settings", onSelect: () => useEditor.setState({ sidePanel: "page" }) },
    { kind: "sep" },
    { kind: "item", label: showGuides ? "Hide smart guides" : "Show smart guides", onSelect: () => useEditor.getState().set({ showGuides: !showGuides }) },
    { kind: "item", label: "Fit to screen", shortcut: "⌘0", onSelect: s.requestFit },
  ];

  return (
    <MenuSurface
      open
      onClose={() => setAt(null)}
      x={at.x}
      y={at.y}
      width={242}
      entries={hasSel ? elementEntries : canvasEntries}
    />
  );
}
