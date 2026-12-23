import { refitText, textHeight, type DesignDoc, type TextElement } from "@open-canva/core";
import { measure, onFontsChanged } from "@open-canva/render";
import { useEditor } from "@/store/editor";

/** Boxes sized to text whose font may still be on its way, by the height they got. */
const waiting = new Map<string, number>();

function patchTexts(doc: DesignDoc, patch: (el: TextElement) => Partial<TextElement> | null): DesignDoc | null {
  let any = false;
  const pages = doc.pages.map((p) => {
    let here = false;
    const elements = p.elements.map((e) => {
      const change = e.kind === "text" ? patch(e) : null;
      if (!change) return e;
      here = any = true;
      return { ...e, ...change } as TextElement;
    });
    return here ? { ...p, elements } : p;
  });
  return any ? { ...doc, pages } : null;
}

/**
 * Keeps text boxes the size of their text when its style changes, wherever the
 * change came from: the toolbar, a brand kit, a pasted style. It belongs to the
 * change that caused it, so it adds no undo step of its own. The store cannot do
 * this itself, since measuring text needs a browser.
 */
export function keepTextFitted(): () => void {
  const stop = useEditor.subscribe((s, before) => {
    if (s.doc === before.doc || s.doc.id !== before.doc.id) return;
    const old = new Map<string, TextElement>();
    s.doc.pages.forEach((p, i) => {
      const q = before.doc.pages[i]?.id === p.id ? before.doc.pages[i] : before.doc.pages.find((x) => x.id === p.id);
      if (!q || q === p) return;
      const now = new Set(p.elements);
      for (const e of q.elements) if (e.kind === "text" && !now.has(e)) old.set(e.id, e);
    });
    if (!old.size) return;
    const doc = patchTexts(s.doc, (e) => {
      const was = old.get(e.id);
      if (!was || was === e) return null;
      const size = refitText(was, e, measure);
      if (was.fontFamily !== e.fontFamily || was.fontWeight !== e.fontWeight || was.italic !== e.italic || was.spans !== e.spans) {
        const h = size?.h ?? e.h;
        if (Math.abs(h - textHeight(size ? { ...e, ...size } : e, measure)) < 1) waiting.set(e.id, h);
      }
      return size;
    });
    if (doc) useEditor.setState({ doc });
  });

  const fonts = onFontsChanged(() => {
    if (!waiting.size) return;
    const doc = patchTexts(useEditor.getState().doc, (e) => {
      if (waiting.get(e.id) !== e.h) { waiting.delete(e.id); return null; }
      const h = textHeight(e, measure);
      if (Math.abs(h - e.h) < 0.5) return null;
      waiting.set(e.id, h);
      return { h };
    });
    if (doc) useEditor.setState({ doc });
  });
  return () => { stop(); fonts(); };
}
