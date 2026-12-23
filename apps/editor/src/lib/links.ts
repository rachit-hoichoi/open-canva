import { elementOps, hitTest, rotatePt, centerOf, safeLink, type AnyElement, type Op, type Page, type Pt, type TextOp } from "@open-canva/core";
import { measure } from "@open-canva/render";
import { inFrame } from "@/store/editor";

const texts = (ops: Op[]): TextOp[] => ops.flatMap((o) => (o.t === "text" ? [o] : o.t === "group" ? texts(o.ops) : []));

/** A point on the page, in an element's own unturned, unflipped box. */
export function toLocal(el: AnyElement, p: Pt): Pt {
  const c = centerOf(el);
  const q = rotatePt(p, c, -el.rotation);
  return {
    x: el.flipX ? el.w - (q.x - el.x) : q.x - el.x,
    y: el.flipY ? el.h - (q.y - el.y) : q.y - el.y,
  };
}

/** Where a click at `p` leads, if the top element there carries a link. */
export function linkAt(page: Page, p: Pt): string | null {
  for (let i = page.elements.length - 1; i >= 0; i--) {
    const el = page.elements[i];
    if (el.hidden || el.kind === "group" || inFrame(el) || !hitTest(el, p)) continue;
    if (el.kind === "text" && el.spans?.some((s) => s.link)) {
      const q = toLocal(el, p);
      const hit = texts(elementOps(el, { measure })).find((o) =>
        o.link && q.x >= o.x && q.x <= o.x + o.width && q.y <= o.y + o.font.size * 0.3 && q.y >= o.y - o.font.size);
      if (hit?.link) return safeLink(hit.link) ?? null;
    }
    if (el.link) return safeLink(el.link) ?? null;
    return null;
  }
  return null;
}

/** Open a link: another page of the design, or a new browser tab. */
export function followLink(link: string, goTo: (page: number) => void) {
  const page = /^page:(\d+)$/.exec(link);
  if (page) goTo(Number(page[1]) - 1);
  else window.open(link, "_blank", "noopener,noreferrer");
}
