import { useMemo } from "react";
import { useEditor } from "./editor";
import type { AnyElement, Page } from "@open-canva/core";

/**
 * Stable derived selectors.
 *
 * Calling `useEditor(s => s.selected())` returns a NEW array each render, so
 * zustand's snapshot comparison never settles and React loops. These hooks
 * subscribe to primitives only and memoise the derived value.
 */

export function useCurrentPage(): Page {
  const pages = useEditor((s) => s.doc.pages);
  const i = useEditor((s) => s.pageIndex);
  return pages[i] ?? pages[0];
}

export function useSelectedElements(): AnyElement[] {
  const page = useCurrentPage();
  const selection = useEditor((s) => s.selection);
  // join() gives a cheap stable key for the id list
  const key = selection.join(",");
  return useMemo(() => {
    const ids = new Set(selection);
    return page.elements.filter((e) => ids.has(e.id));
    // page.elements identity changes whenever the doc changes, which is what
    // we want: the selected elements' props must stay fresh.
  }, [page.elements, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The single selected element, or null when 0 or many are selected. */
export function useSingleSelected(): AnyElement | null {
  const sel = useSelectedElements();
  return sel.length === 1 ? sel[0] : null;
}
