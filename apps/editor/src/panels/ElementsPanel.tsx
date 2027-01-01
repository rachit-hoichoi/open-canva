import { useMemo, useState } from "react";
import { ChartColumn, Frame, LayoutGrid, Minus, Shapes, Smile, StickyNote, Table } from "lucide-react";
import { LIBRARY, libraryItem, searchLibrary, type LibraryItem, type LibraryView } from "@/lib/elementLibrary";
import { useEditor } from "@/store/editor";
import { IconsView } from "./IconsView";
import { PanelHeader, PanelSearch, SectionRow } from "./PanelChrome";

const VIEWS: { id: LibraryView; label: string; icon: React.ReactNode; hint?: string; cols: 2 | 3 | 5 }[] = [
  { id: "shapes", label: "Shapes", icon: <Shapes />, cols: 5 },
  { id: "lines", label: "Lines", icon: <Minus />, cols: 3 },
  { id: "icons", label: "Icons", icon: <Smile />, cols: 5 },
  { id: "tables", label: "Tables", icon: <Table />, hint: "Double-click a cell to type in it. Every cell can also be edited as a list.", cols: 2 },
  { id: "charts", label: "Charts", icon: <ChartColumn />, hint: "Each one starts with sample numbers. Select it and choose Edit data to put in yours.", cols: 2 },
  { id: "frames", label: "Frames", icon: <Frame />, hint: "Add a frame, then drop a photo onto it.", cols: 3 },
  { id: "grids", label: "Photo grids", icon: <LayoutGrid />, hint: "Fills the page with frames. Drop a photo onto each.", cols: 2 },
  { id: "stickies", label: "Sticky notes", icon: <StickyNote />, cols: 3 },
];
const COLS = { 2: "grid-cols-2", 3: "grid-cols-3", 5: "grid-cols-5" };
/** Tiles that need the room: a table or a chart is unreadable at a fifth of the panel. */
const wide = (key: string) => /^(table|chart|grid|line):/.test(key);

function add(item: LibraryItem, svg: SVGSVGElement | null) {
  const s = useEditor.getState();
  const els = item.make({ width: s.doc.width, height: s.doc.height }, svg);
  if (!els.length) return;
  if (item.fills || els.length > 1) {
    const group = els.find((e) => e.kind === "group");
    s.addElements(els, group ? [group.id] : undefined);
  } else s.addElement(els[0]);
  useEditor.setState((x) => ({ recents: [item.key, ...x.recents.filter((k) => k !== item.key)].slice(0, 10) }));
  // a chart is of no use until it shows someone's own numbers
  if (els[0].kind === "chart" && useEditor.getState().sidePanel !== "data") s.setSidePanel("data");
}

/**
 * Elements panel. The first screen lists what was used last and the kinds of
 * thing there are; choosing a kind opens it with a back arrow.
 */
export function ElementsPanel() {
  const [view, setView] = useState<LibraryView | null>(null);
  const [q, setQ] = useState("");
  const recents = useEditor((s) => s.recents);
  const query = q.trim();
  // Icons have their own lazy-loaded view (28k icons, fetched per library), so they skip the generic search.
  const found = useMemo(() => (query && view !== "icons" ? searchLibrary(query, view ?? undefined) : null), [query, view]);
  const at = VIEWS.find((v) => v.id === view);
  const recent = recents.map(libraryItem).filter((i): i is LibraryItem => !!i).slice(0, 5);

  const sections = found ?? (view ? LIBRARY[view] : null);
  return (
    <div className="flex h-full flex-col">
      {at && <PanelHeader title={at.label} onBack={() => { setView(null); setQ(""); }} />}
      <PanelSearch value={q} onChange={setQ} placeholder={at ? `Search ${at.label.toLowerCase()}` : "Search elements"} />
      {at?.hint && !query && <p className="px-4 pb-3 text-[13px] text-fg-subtle">{at.hint}</p>}

      <div className="scrollbar-slim flex-1 overflow-y-auto pb-6">
        {view === "icons" && <IconsView query={query} />}
        {view !== "icons" && sections?.map((s) => <Tiles key={s.title} title={s.title} items={s.items} cols={at?.cols ?? (wide(s.items[0].key) ? 3 : 5)} alone={!found && sections.length === 1} />)}
        {found && !found.length && <p className="px-4 py-8 text-center text-[13px] text-fg-subtle">Nothing here is called “{query}”.</p>}

        {!sections && (
          <>
            {recent.length > 0 && <Tiles title="Recently used" items={recent} cols={5} />}
            <SectionRow title="Browse">
              <div className="grid grid-cols-3 gap-2 px-4">
                {VIEWS.map((v) => (
                  <button
                    key={v.id} onClick={() => setView(v.id)}
                    className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl border border-[var(--border)] transition-colors hover:bg-[var(--hover-layer)]"
                  >
                    <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-text [&_svg]:size-5">{v.icon}</span>
                    <span className="text-[12px] font-medium text-fg">{v.label}</span>
                  </button>
                ))}
              </div>
            </SectionRow>
          </>
        )}
      </div>
    </div>
  );
}

function Tiles({ title, items, cols, alone }: { title: string; items: LibraryItem[]; cols: 2 | 3 | 5; alone?: boolean }) {
  const grid = (
    <div className={`grid gap-2 px-4 ${COLS[cols]}`}>
      {items.map((i) => {
        const captioned = cols === 2;
        return (
          <button
            key={i.key} title={i.label} aria-label={i.label}
            onClick={(e) => add(i, e.currentTarget.querySelector("svg"))}
            className={`grid place-items-center gap-1.5 rounded-xl border border-[var(--border)] text-fg transition-colors hover:bg-[var(--hover-layer)] ${
              captioned ? "p-3" : cols === 3 && wide(i.key) ? "h-16 p-2" : "aspect-square p-3"
            }`}
          >
            {i.art}
            {captioned && <span className="text-[11px] font-medium text-fg-muted">{i.label}</span>}
          </button>
        );
      })}
    </div>
  );
  return alone ? grid : <SectionRow title={title}>{grid}</SectionRow>;
}
