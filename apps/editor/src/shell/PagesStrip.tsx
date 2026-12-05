import { useEffect, useState } from "react";
import { Plus, Copy, Trash2, ChevronUp, ChevronDown } from "lucide-react";
import { useEditor } from "@/store/editor";
import { pageToSvg } from "@open-canva/render";

/**
 * Page thumbnail strip above the footer. Active page outlined; hover reveals
 * per-page actions; a + button follows the last thumbnail — as observed.
 */
export function PagesStrip() {
  const doc = useEditor((s) => s.doc);
  const pageIndex = useEditor((s) => s.pageIndex);
  const setPageIndex = useEditor((s) => s.setPageIndex);
  const addPage = useEditor((s) => s.addPage);
  const duplicatePage = useEditor((s) => s.duplicatePage);
  const deletePage = useEditor((s) => s.deletePage);
  const movePage = useEditor((s) => s.movePage);
  const showPages = useEditor((s) => s.showPages);

  if (!showPages) return null;
  const ratio = doc.width / doc.height;
  const H = 72;
  const W = Math.max(44, Math.min(140, H * ratio));

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center pb-2">
      <div className="scrollbar-none pointer-events-auto flex max-w-full items-end gap-2 overflow-x-auto px-3 py-1">
        {doc.pages.map((p, i) => (
          <div key={p.id} className="group relative shrink-0">
            <button
              onClick={() => setPageIndex(i)}
              className={`block overflow-hidden rounded-lg border-2 bg-white transition-all ${
                i === pageIndex ? "border-[var(--brand)]" : "border-[var(--border)] hover:border-fg-subtle"
              }`}
              style={{ width: W, height: H }}
              aria-label={`Page ${i + 1}`}
              aria-current={i === pageIndex}
            >
              <Thumb index={i} />
            </button>
            <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1 text-[10px] font-medium text-white tabular-nums">
              {i + 1}
            </span>
            <div className="absolute -top-8 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-lg bg-[var(--raised)] p-0.5 opacity-0 shadow-[var(--shadow-overlay)] transition-opacity group-hover:opacity-100">
              <Mini label="Duplicate" onClick={() => duplicatePage(i)}><Copy /></Mini>
              <Mini label="Move up" onClick={() => i > 0 && movePage(i, i - 1)}><ChevronUp /></Mini>
              <Mini label="Move down" onClick={() => i < doc.pages.length - 1 && movePage(i, i + 1)}><ChevronDown /></Mini>
              <Mini label="Delete" onClick={() => deletePage(i)} danger><Trash2 /></Mini>
            </div>
          </div>
        ))}

        <button
          onClick={() => addPage()}
          className="grid shrink-0 place-items-center rounded-lg border border-dashed border-[var(--border)] text-fg-muted transition-colors hover:bg-[var(--hover-layer)] hover:text-fg [&_svg]:size-5"
          style={{ width: W, height: H }}
          aria-label="Add page"
          title="Add page ⌘⏎"
        >
          <Plus />
        </button>
      </div>
    </div>
  );
}

function Mini({
  children, onClick, label, danger,
}: { children: React.ReactNode; onClick: () => void; label: string; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`grid size-7 place-items-center rounded-md transition-colors [&_svg]:size-3.5 ${
        danger ? "text-danger hover:bg-danger-soft" : "text-fg-muted hover:bg-[var(--hover-layer)] hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}

/** Live SVG thumbnail — no rasterisation, so it stays cheap. */
function Thumb({ index }: { index: number }) {
  const doc = useEditor((s) => s.doc);
  const page = doc.pages[index];
  const [svg, setSvg] = useState("");

  useEffect(() => {
    // Rebuild on any change to this page.
    setSvg(pageToSvg(doc, page));
  }, [doc, page]);

  if (!svg) return null;
  return (
    <div
      className="size-full [&>svg]:size-full"
      // The SVG is generated from our own document model, not external input.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
