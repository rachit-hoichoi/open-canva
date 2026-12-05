import type { Template } from "@open-canva/core";
import { useEditor } from "@/store/editor";

/**
 * Apply a template to the current page.
 *
 * Lives in the app, not in core: core's template generators are pure
 * (size in, elements out) so they can run without a store or a DOM. This is
 * the thin bit that knows about the editor.
 */
export function applyTemplate(t: Template) {
  const s = useEditor.getState();
  s.commit();
  const els = t.build(s.doc.width, s.doc.height);
  const pages = s.doc.pages.map((p, i) =>
    i === s.pageIndex ? { ...p, background: t.background, elements: els } : p,
  );
  s.set({ doc: { ...s.doc, pages, updatedAt: Date.now() }, selection: [] });
}
