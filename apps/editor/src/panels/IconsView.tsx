import { useEffect, useMemo, useState } from "react";
import {
  ICON_LIBRARIES, SET_BY_ID, VECTOR_ICON_TOTAL,
  loadIconSet, makeIconElement, searchIcons, type LibIcon,
} from "@/lib/icon-library";
import { useEditor } from "@/store/editor";

/** Fraction of the page's short side an icon is placed at. */
const PLACE_FRACTION = 0.18;
/** 28k icons can't all be in the DOM — render this many matches, then ask for a narrower search. */
const CAP = 300;

function place(icon: LibIcon) {
  const s = useEditor.getState();
  const size = Math.round(Math.min(s.doc.width, s.doc.height) * PLACE_FRACTION);
  s.addElement(makeIconElement(icon, s.doc.width / 2, s.doc.height / 2, size));
}

function IconTile({ icon }: { icon: LibIcon }) {
  const meta = SET_BY_ID.get(icon.set)!;
  const vb = meta.viewBox || 24;
  return (
    <button
      title={icon.name} aria-label={icon.name} onClick={() => place(icon)}
      className="grid aspect-square place-items-center rounded-xl border border-[var(--border)] p-3 text-fg transition-colors hover:bg-[var(--hover-layer)]"
    >
      <svg
        viewBox={`0 0 ${vb} ${vb}`} className="size-full"
        fill={icon.filled ? "currentColor" : "none"}
        stroke={icon.filled ? "none" : "currentColor"}
        strokeWidth={icon.filled ? 0 : (meta.strokeWidth ?? 2)}
        strokeLinecap="round" strokeLinejoin="round"
      >
        <path d={icon.d} fillRule={icon.evenodd ? "evenodd" : "nonzero"} />
      </svg>
    </button>
  );
}

/**
 * The full icon library: pick a library (its sets load on demand), then search
 * within it. Search is Arabic-aware. `query` comes from the panel's search box.
 */
export function IconsView({ query }: { query: string }) {
  const [libId, setLibId] = useState(ICON_LIBRARIES[0]!.id);
  const [icons, setIcons] = useState<LibIcon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lib = ICON_LIBRARIES.find((l) => l.id === libId) ?? ICON_LIBRARIES[0]!;

  useEffect(() => {
    let live = true;
    setLoading(true); setError(null);
    Promise.all(lib.sets.map(loadIconSet))
      .then((lists) => { if (live) { setIcons(lists.flat()); setLoading(false); } })
      .catch((e) => { if (live) { setError(e instanceof Error ? e.message : String(e)); setLoading(false); } });
    return () => { live = false; };
  }, [lib]);

  const matches = useMemo(() => searchIcons(icons, query), [icons, query]);
  const shown = matches.slice(0, CAP);

  return (
    <div>
      <div className="flex flex-wrap gap-1.5 px-4 pb-3">
        {ICON_LIBRARIES.map((l) => (
          <button
            key={l.id} onClick={() => setLibId(l.id)}
            className={`rounded-full border px-2.5 py-1 text-[12px] transition-colors ${
              l.id === libId ? "border-brand bg-brand-soft text-brand-text" : "border-[var(--border)] text-fg-muted hover:bg-[var(--hover-layer)]"
            }`}
          >
            {l.name} <span className="opacity-60">{l.count.toLocaleString()}</span>
          </button>
        ))}
      </div>

      {error && <p className="px-4 py-8 text-center text-[13px] text-red-500">Couldn’t load {lib.name}: {error}</p>}
      {loading && !error && <p className="px-4 py-8 text-center text-[13px] text-fg-subtle">Loading {lib.name}…</p>}

      {!loading && !error && (
        <>
          <div className="grid grid-cols-5 gap-2 px-4">
            {shown.map((icon) => <IconTile key={icon.id} icon={icon} />)}
          </div>
          {!matches.length && <p className="px-4 py-8 text-center text-[13px] text-fg-subtle">Nothing in {lib.name} is called “{query}”.</p>}
          {matches.length > CAP && (
            <p className="px-4 pt-3 text-center text-[12px] text-fg-subtle">
              Showing {CAP} of {matches.length.toLocaleString()} — keep typing to narrow it down.
            </p>
          )}
          {!query && <p className="px-4 pt-3 text-center text-[11px] text-fg-subtle">{VECTOR_ICON_TOTAL.toLocaleString()} icons across {ICON_LIBRARIES.length} libraries</p>}
        </>
      )}
    </div>
  );
}
