import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  listIndent, normalizeSpans, spansAfterEdit, textHeight, textInset,
  type AnyElement, type TextElement, type TextSpan,
} from "@open-canva/core";
import { esc, measure } from "@open-canva/render";
import { useEditor } from "@/store/editor";
import { toggleStyle } from "@/lib/textStyle";

/** Typing that pauses this long starts a new undo step. */
const BURST_MS = 900;

function spanCss(el: TextElement, s: TextSpan): string {
  const decoration = [
    (s.underline ?? el.underline) && "underline", (s.strikethrough ?? el.strikethrough) && "line-through",
  ].filter(Boolean).join(" ");
  return [
    s.color && `color:${s.color}`,
    s.fontSize && `font-size:${s.fontSize}px`,
    s.fontFamily && `font-family:"${s.fontFamily}", Inter, sans-serif`,
    s.fontWeight && `font-weight:${s.fontWeight}`,
    s.italic !== undefined && `font-style:${s.italic ? "italic" : "normal"}`,
    `text-decoration:${decoration || (s.link ? "underline" : "none")}`,
  ].filter(Boolean).join(";");
}

/** The box as markup. The final <br> gives an empty last line its height and adds no text. */
function toHtml(el: TextElement): string {
  const parts = normalizeSpans(el.spans ?? [], el.text.length);
  let at = 0, out = "";
  for (const s of parts) {
    out += esc(el.text.slice(at, s.start));
    out += `<span style="${esc(spanCss(el, s))}">${esc(el.text.slice(s.start, s.end))}</span>`;
    at = s.end;
  }
  return `${out}${esc(el.text.slice(at))}<br>`;
}

function offsetIn(host: Node, node: Node, offset: number): number {
  const r = document.createRange();
  r.selectNodeContents(host);
  r.setEnd(node, offset);
  return r.toString().length;
}

function pointAt(host: Node, offset: number): [Node, number] {
  const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let left = offset, last: Text | null = null;
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    if (left <= n.length) return [n, left];
    left -= n.length;
    last = n;
  }
  return last ? [last, last.length] : [host, 0];
}

/**
 * Typing on the canvas. The browser edits real text, so spelling, dictation and
 * input methods work; the text is then read back and the styled parts moved
 * along with it. Escape or a click elsewhere ends it. Losing focus does not, so
 * a colour or font picked in the toolbar lands on the selected letters.
 */
export function TextEditor({ el }: { el: TextElement }) {
  const host = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<{ x: number; y: number; label: string }[]>([]);
  const range = useRef({ start: 0, end: el.text.length });
  const composing = useRef(false);
  const lastTyped = useRef(0);
  const start = useRef({ h: el.h, tight: el.h <= textHeight(el, measure) + 2 });
  const html = useMemo(() => toHtml(el), [el]);
  const indent = listIndent(el), inset = textInset(el);

  const write = useCallback((text: string) => {
    const s = useEditor.getState();
    const now = s.page().elements.find((e) => e.id === el.id) as TextElement | undefined;
    if (!now || now.text === text) return;
    const t = performance.now();
    if (t - lastTyped.current > BURST_MS) s.commit();
    lastTyped.current = t;
    const next = { ...now, text, spans: spansAfterEdit(now.spans, now.text, text) };
    const need = textHeight(next, measure);
    const h = start.current.tight ? need : Math.max(start.current.h, need);
    s.updateElement(el.id, { text, spans: next.spans, h } as Partial<AnyElement>, true);
  }, [el.id]);

  /** Swap the selected letters for some text, the way Enter and paste do. */
  const insert = (added: string) => {
    const now = useEditor.getState().page().elements.find((e) => e.id === el.id) as TextElement;
    const { start: a, end: b } = range.current;
    range.current = { start: a + added.length, end: a + added.length };
    write(now.text.slice(0, a) + added + now.text.slice(b));
  };

  // Put the markup in when it differs from what the browser already shows.
  useLayoutEffect(() => {
    const h = host.current!;
    if (composing.current || h.innerHTML === html) return;
    h.innerHTML = html;
    const busy = document.activeElement;
    if (busy && busy !== h && /^(INPUT|SELECT|TEXTAREA)$/.test(busy.tagName)) return;
    const sel = getSelection();
    h.focus({ preventScroll: true });
    sel?.setBaseAndExtent(...pointAt(h, range.current.start), ...pointAt(h, range.current.end));
  }, [html]);

  useEffect(() => {
    const h = host.current!;
    h.focus({ preventScroll: true });
    getSelection()?.selectAllChildren(h);
    const onSelect = () => {
      const sel = getSelection();
      if (!sel?.rangeCount || !h.contains(sel.anchorNode) || !h.contains(sel.focusNode)) return;
      const a = offsetIn(h, sel.anchorNode!, sel.anchorOffset), b = offsetIn(h, sel.focusNode!, sel.focusOffset);
      const next = { start: Math.min(a, b), end: Math.max(a, b) };
      range.current = next;
      const held = useEditor.getState().textRange;
      if (held?.start !== next.start || held.end !== next.end) useEditor.setState({ textRange: next });
    };
    document.addEventListener("selectionchange", onSelect);
    return () => document.removeEventListener("selectionchange", onSelect);
  }, []);

  // Bullets and numbers are drawn beside each paragraph, never typed.
  useLayoutEffect(() => {
    if (el.listStyle === "none") { setMarks((m) => (m.length ? [] : m)); return; }
    const h = host.current!;
    const base = h.getBoundingClientRect();
    const k = base.width / (h.offsetWidth || 1) || 1;
    let at = 0;
    setMarks(el.text.split("\n").map((line, i) => {
      const r = document.createRange();
      const [n, o] = pointAt(h, at);
      r.setStart(n, o);
      r.setEnd(...pointAt(h, Math.min(at + Math.max(1, line.length ? 1 : 0), el.text.length)));
      const box = r.getClientRects()[0] ?? base;
      at += line.length + 1;
      return { x: 0, y: (box.top - base.top) / k, label: el.listStyle === "bullet" ? "•" : `${i + 1}.` };
    }));
  }, [el]);

  return (
    <div
      style={{
        width: "100%", height: "100%", display: "flex", flexDirection: "column", boxSizing: "border-box",
        justifyContent: el.vAlign === "middle" ? "center" : el.vAlign === "bottom" ? "flex-end" : "flex-start",
        padding: inset, background: el.fill, borderRadius: el.cornerRadius,
        outline: "2px solid var(--brand)", pointerEvents: "auto",
      }}
      data-text-editor
    >
      <div style={{ position: "relative" }}>
        <div
          ref={host}
          role="textbox"
          aria-multiline
          aria-label="Edit text"
          contentEditable="plaintext-only"
          suppressContentEditableWarning
          spellCheck={false}
          onInput={(e) => {
            if (composing.current) return;
            const sel = getSelection();
            if (sel?.focusNode && host.current!.contains(sel.focusNode)) {
              const at = offsetIn(host.current!, sel.focusNode, sel.focusOffset);
              range.current = { start: at, end: at };
            }
            write(e.currentTarget.textContent ?? "");
          }}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={(e) => { composing.current = false; write(e.currentTarget.textContent ?? ""); }}
          onPaste={(e) => {
            e.preventDefault();
            insert(e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n"));
          }}
          onKeyDown={(e) => {
            const s = useEditor.getState();
            const mod = e.metaKey || e.ctrlKey;
            if (e.key === "Escape") { e.preventDefault(); s.setEditingText(null); }
            else if (e.key === "Enter" && !composing.current) { e.preventDefault(); insert("\n"); }
            else if (mod && e.key.toLowerCase() === "z") {
              e.preventDefault();
              lastTyped.current = 0;
              if (e.shiftKey) s.redo(); else s.undo();
              // undo leaves the editor; stay in it while the box is still there
              if (useEditor.getState().page().elements.some((x) => x.id === el.id)) s.set({ editingTextId: el.id });
            } else if (mod && "biu".includes(e.key.toLowerCase())) {
              e.preventDefault();
              toggleStyle(({ b: "bold", i: "italic", u: "underline" } as const)[e.key.toLowerCase() as "b" | "i" | "u"]);
            }
            e.stopPropagation();
          }}
          style={{
            minHeight: "1em", outline: "none", cursor: "text", userSelect: "text", WebkitUserSelect: "text",
            whiteSpace: "pre-wrap", overflowWrap: "anywhere", paddingLeft: indent,
            fontFamily: `"${el.fontFamily}", Inter, sans-serif`,
            fontSize: el.fontSize, fontWeight: el.fontWeight, fontStyle: el.italic ? "italic" : "normal",
            textDecoration: [el.underline && "underline", el.strikethrough && "line-through"].filter(Boolean).join(" ") || "none",
            textTransform: ({ none: "none", upper: "uppercase", lower: "lowercase", title: "capitalize" } as const)[el.textCase],
            color: el.color, textAlign: el.align, lineHeight: el.lineHeight, letterSpacing: `${el.letterSpacing}em`,
          }}
        />
        {marks.map((m, i) => (
          <span
            key={i}
            aria-hidden
            style={{
              position: "absolute", left: m.x, top: m.y, pointerEvents: "none",
              fontFamily: `"${el.fontFamily}", Inter, sans-serif`, fontSize: el.fontSize, color: el.color, lineHeight: "normal",
            }}
          >
            {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}
