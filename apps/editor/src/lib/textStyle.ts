import { commonStyle, expandGroups, type SpanStyle, type TextElement } from "@open-canva/core";
import { useEditor } from "@/store/editor";
import { useCurrentPage } from "@/store/hooks";

function target(s: ReturnType<typeof useEditor.getState>) {
  const ids = new Set(expandGroups(s.selection, s.page().elements));
  const el = s.page().elements.find((e): e is TextElement => ids.has(e.id) && e.kind === "text");
  if (!el) return null;
  const r = s.editingTextId === el.id && s.textRange && s.textRange.end > s.textRange.start ? s.textRange : null;
  return { el, start: r?.start ?? 0, end: r?.end ?? el.text.length };
}

/** The style of the highlighted letters, or of the first selected text box. */
export function activeStyle() {
  const t = target(useEditor.getState());
  return t ? commonStyle(t.el, t.start, t.end) : null;
}

/** The same, kept up to date inside a component. */
export function useActiveStyle() {
  useCurrentPage();
  useEditor((s) => s.selection);
  useEditor((s) => s.textRange);
  return activeStyle();
}

export function toggleStyle(which: "bold" | "italic" | "underline" | "strikethrough") {
  const now = activeStyle();
  if (!now) return;
  const patch: SpanStyle = which === "bold"
    ? { fontWeight: now.fontWeight >= 600 ? 400 : 700 }
    : { [which]: !now[which] };
  useEditor.getState().styleText(patch);
}
