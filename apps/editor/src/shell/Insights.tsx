import { useMemo } from "react";
import { DEFAULT_PAGE_SECONDS, formatTime, parseColor, parseGradient, toHex, type AnyElement, type DesignDoc } from "@open-canva/core";
import { useEditor } from "@/store/editor";
import { Dialog } from "@/ui/Dialog";
import { Heading } from "@/ui/controls";

const KINDS: Record<string, string> = {
  text: "Text boxes", image: "Pictures", shape: "Shapes", line: "Lines", frame: "Frames", vector: "Drawings and icons",
  table: "Tables", chart: "Charts", video: "Videos",
};

const wordsIn = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Every word an element shows. */
function copyIn(el: AnyElement): string {
  if (el.kind === "text") return el.text;
  if (el.kind === "table") return el.cells.flat().map((c) => c.text).join(" ");
  if (el.kind === "chart") return [el.title, ...el.labels].join(" ");
  return "";
}

function survey(doc: DesignDoc) {
  const kinds = new Map<string, number>(), fonts = new Map<string, number>(), colors = new Map<string, number>();
  const checks: { page: number; id: string; text: string }[] = [];
  const count = (m: Map<string, number>, k: string | undefined) => { if (k) m.set(k, (m.get(k) ?? 0) + 1); };
  const paint = (c: string | undefined) => {
    if (!c) return;
    const list = parseGradient(c)?.stops.map((s) => s.color) ?? [c];
    for (const one of list) { const v = parseColor(one); if (v && v.a > 0) count(colors, toHex({ ...v, a: 1 })); }
  };
  let words = 0, notes = 0;
  const small = doc.height * 0.012;
  doc.pages.forEach((page, i) => {
    paint(page.background);
    notes += wordsIn(page.notes ?? "");
    for (const el of page.elements) {
      if (el.kind === "group") continue;
      count(kinds, el.kind);
      words += wordsIn(copyIn(el));
      if ("fontFamily" in el) { count(fonts, el.fontFamily); paint(el.color); }
      if ("fill" in el) paint(el.fill);
      if ("stroke" in el) paint(el.stroke);
      const flag = (text: string) => checks.push({ page: i, id: el.id, text });
      if (el.kind === "text" && !el.text.trim()) flag("Text box with nothing in it");
      else if ("fontSize" in el && el.fontSize < small) flag("Text that may be too small to read");
      if (el.kind === "frame" && !el.childId) flag("Frame with no picture");
      if (el.x > doc.width || el.y > doc.height || el.x + el.w < 0 || el.y + el.h < 0) flag("Item outside the page");
    }
  });
  const ranked = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]);
  return { kinds: ranked(kinds), fonts: ranked(fonts), colors: ranked(colors).slice(0, 16), checks, words, notes };
}

/** What the design is made of, and what may need a second look before it goes out. */
export function Insights() {
  const open = useEditor((s) => s.insights);
  return open ? <Report /> : null;
}

function Report() {
  const doc = useEditor((s) => s.doc);
  const { set } = useEditor.getState();
  const r = useMemo(() => survey(doc), [doc]);
  const seconds = doc.pages.reduce((t, p) => t + (p.hidden ? 0 : p.duration ?? DEFAULT_PAGE_SECONDS), 0);
  const items = r.kinds.reduce((n, [, c]) => n + c, 0);
  const figures: [string, string][] = [
    ["Pages", String(doc.pages.length)], ["Items", String(items)], ["Words", r.words.toLocaleString()],
    ["Playing time", formatTime(seconds)], ...(r.notes ? [["Speaking time", `${Math.max(1, Math.round(r.notes / 130))} min`] as [string, string]] : []),
  ];
  const go = (page: number, id: string) => {
    const s = useEditor.getState();
    s.setPageIndex(page);
    s.select([id]);
    s.set({ insights: false });
  };

  return (
    <Dialog title="Design statistics" width={560} onClose={() => set({ insights: false })}>
      <dl className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(90px,1fr))] gap-x-4 gap-y-3">
        {figures.map(([k, v]) => (
          <div key={k}>
            <dt className="text-[12px] text-fg-muted">{k}</dt>
            <dd className="text-[22px] font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-6 sm:grid-cols-2">
        <Tally title="What is on the pages" rows={r.kinds.map(([k, n]) => [KINDS[k] ?? k, n])} />
        <Tally title="Fonts" rows={r.fonts} />
      </div>
      <div className="mt-6">
        <Heading>Colours</Heading>
        <div className="flex flex-wrap gap-2">
          {r.colors.map(([c, n]) => (
            <span key={c} title={`${c}, used ${n} ${n === 1 ? "time" : "times"}`} className="size-7 rounded-lg border border-[var(--border)]" style={{ background: c }} />
          ))}
        </div>
      </div>
      <div className="mt-6">
        <Heading>Worth a look</Heading>
        {r.checks.length === 0 && <p className="text-[13px]">Nothing stands out.</p>}
        <ul className="max-h-48 overflow-y-auto">
          {r.checks.map((c, i) => (
            <li key={i}>
              <button onClick={() => go(c.page, c.id)} className="flex w-full justify-between rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-[var(--hover-layer)]">
                {c.text}<span className="text-fg-muted">Page {c.page + 1}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

function Tally({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <div>
      <Heading>{title}</Heading>
      {rows.length === 0 && <p className="text-[13px] text-fg-muted">None yet</p>}
      <ul className="flex flex-col gap-1 text-[13px]">
        {rows.map(([k, n]) => <li key={k} className="flex justify-between gap-3"><span className="truncate">{k}</span><span className="tabular-nums text-fg-muted">{n}</span></li>)}
      </ul>
    </div>
  );
}
