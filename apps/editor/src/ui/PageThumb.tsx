import { useEffect, useState } from "react";
import type { Page } from "@open-canva/core";
import { onFontsChanged, pageThumb } from "@open-canva/render";
import { useEditor } from "@/store/editor";

/**
 * A small picture of a page, drawn by a worker. Only a page that changed is
 * drawn again, and only once it has been still for a moment: the strip used to
 * rebuild every page on every frame of a drag.
 */
export function PageThumb({ page, width = 280 }: { page: Page; width?: number }) {
  const w = useEditor((s) => s.doc.width), h = useEditor((s) => s.doc.height);
  const [url, setUrl] = useState<string | null>(null);
  const [fonts, setFonts] = useState(0);
  useEffect(() => onFontsChanged(() => setFonts((n) => n + 1)), []);

  useEffect(() => {
    let gone = false;
    const t = setTimeout(() => {
      pageThumb(useEditor.getState().doc, page, width).then((b) => { if (!gone) setUrl(URL.createObjectURL(b)); }).catch(() => {});
    }, url ? 200 : 0);
    return () => { gone = true; clearTimeout(t); };
    // `url` only decides how long to wait, so it is not a reason to draw again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, w, h, width, fonts]);

  // each picture is let go when the next one replaces it
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  return url ? <img src={url} alt="" draggable={false} className="size-full object-contain" /> : null;
}
