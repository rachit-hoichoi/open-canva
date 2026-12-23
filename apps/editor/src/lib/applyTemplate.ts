import { makePage, type Template } from "@open-canva/core";
import { useEditor } from "@/store/editor";

/**
 * Put a template on the current page; the other pages of a set go in after it.
 *
 * Lives in the app, not in core: core's template generators are pure
 * (size in, elements out) so they can run without a store or a DOM. This is
 * the thin bit that knows about the editor.
 */
export function applyTemplate(t: Template) {
  const s = useEditor.getState();
  s.commit();
  const { width, height, video } = s.doc;
  const more = (t.more ?? []).map((p) => ({ ...makePage(p.background, video), elements: p.build(width, height) }));
  const pages = s.doc.pages.flatMap((p, i) =>
    i === s.pageIndex ? [{ ...p, background: t.background, elements: t.build(width, height) }, ...more] : [p],
  );
  s.set({ doc: { ...s.doc, pages, updatedAt: Date.now() }, selection: [] });
  if (more.length) useEditor.getState().syncSceneClips();
}
