import { cloneElement, isValidElement, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronRight } from "lucide-react";

/**
 * Dropdown / context menu.
 * Shaped after the observed Canva menus: ~320px wide for File, a header row
 * with title + subtitle, right-aligned shortcut hints, separators, and a
 * check for the selected item.
 */

export type MenuEntry =
  | { kind: "header"; label: string; sub?: string }
  | { kind: "sep" }
  | {
      kind: "item";
      label: string;
      sub?: string;
      shortcut?: string;
      icon?: React.ReactNode;
      selected?: boolean;
      disabled?: boolean;
      danger?: boolean;
      submenu?: MenuEntry[];
      onSelect?: () => void;
      /**
       * What kind of control the row is.
       *
       * "action" (the default) just does something. "checkbox" is an
       * independent on/off — a screen reader needs to hear its state, and a
       * plain `menuitem` has none to announce, so a toggle rendered as one is
       * silent about whether it is on. "radio" is one choice out of a set.
       */
      control?: "action" | "checkbox" | "radio";
    };

export function Menu({
  entries, trigger, width = 320, align = "start",
}: {
  entries: MenuEntry[];
  trigger: React.ReactElement;
  width?: number;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const anchor = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    // The wrapper uses `display: contents` so it does not disturb the toolbar
    // layout — but that also means it has no box of its own and its rect is all
    // zeros. Measure the rendered trigger instead.
    const el = (anchor.current.firstElementChild as HTMLElement | null) ?? anchor.current;
    const r = el.getBoundingClientRect();
    const x = align === "end" ? r.right - width : r.left;
    setPos({ x: Math.max(8, Math.min(x, window.innerWidth - width - 8)), y: r.bottom + 4 });
  }, [open, width, align]);

  return (
    <>
      <span ref={anchor} className="contents">
        {isValidElement(trigger)
          ? cloneElement(trigger as React.ReactElement<Record<string, unknown>>, {
              onClick: () => setOpen((v) => !v),
              "aria-expanded": open,
            })
          : trigger}
      </span>
      <MenuSurface open={open} onClose={() => setOpen(false)} x={pos.x} y={pos.y} width={width} entries={entries} />
    </>
  );
}

/** Standalone surface — also used for right-click context menus. */
export function MenuSurface({
  open, onClose, x, y, width, entries,
}: {
  open: boolean; onClose: () => void; x: number; y: number; width: number; entries: MenuEntry[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState<{ at: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!open) { setSub(null); return; }
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    // defer so the opening click does not immediately close it
    const t = setTimeout(() => document.addEventListener("mousedown", down), 0);
    document.addEventListener("keydown", esc);
    return () => { clearTimeout(t); document.removeEventListener("mousedown", down); document.removeEventListener("keydown", esc); };
  }, [open, onClose]);

  if (typeof document === "undefined") return null;

  // keep on screen
  const maxH = Math.min(window.innerHeight - y - 16, 760);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          role="menu"
          initial={{ opacity: 0, y: -4, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.985 }}
          transition={{ duration: 0.12, ease: [0.2, 0, 0, 1] }}
          className="scrollbar-slim fixed z-[200] overflow-y-auto rounded-2xl bg-[var(--raised)] p-1.5 shadow-[var(--shadow-overlay)]"
          style={{ left: x, top: y, width, maxHeight: maxH }}
        >
          {entries.map((e, i) => {
            if (e.kind === "sep") return <div key={i} className="my-1.5 h-px bg-[var(--border)]" />;
            if (e.kind === "header")
              return (
                <div key={i} className="px-3 pb-2 pt-1.5">
                  <div className="truncate text-sm font-semibold text-fg">{e.label}</div>
                  {e.sub && <div className="mt-0.5 truncate text-xs text-fg-subtle">{e.sub}</div>}
                </div>
              );
            return (
              <button
                key={i}
                role={
                  e.control === "checkbox" ? "menuitemcheckbox" :
                  e.control === "radio" ? "menuitemradio" : "menuitem"
                }
                // Only a checkbox/radio row carries a checked state; leaving
                // it undefined on a plain action keeps it out of the a11y tree
                // rather than reporting a meaningless "false".
                aria-checked={e.control ? !!e.selected : undefined}
                disabled={e.disabled}
                onMouseEnter={(ev) => {
                  if (!e.submenu) return setSub(null);
                  const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
                  setSub({ at: i, x: r.right + 4, y: r.top - 6 });
                }}
                onClick={() => { if (e.disabled) return; e.onSelect?.(); if (!e.submenu) onClose(); }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors disabled:opacity-40 ${
                  e.danger ? "text-danger hover:bg-danger-soft" : "text-fg hover:bg-[var(--hover-layer)]"
                }`}
              >
                {e.icon && <span className="grid size-4 shrink-0 place-items-center text-fg-muted [&_svg]:size-4">{e.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{e.label}</span>
                  {e.sub && <span className="block truncate text-xs text-fg-subtle">{e.sub}</span>}
                </span>
                {e.selected && <Check className="size-4 shrink-0 text-brand" />}
                {e.shortcut && <kbd className="shrink-0 font-sans text-xs text-fg-subtle">{e.shortcut}</kbd>}
                {e.submenu && <ChevronRight className="size-4 shrink-0 text-fg-subtle" />}
              </button>
            );
          })}

          {sub != null && entries[sub.at]?.kind === "item" && (entries[sub.at] as Extract<MenuEntry, { kind: "item" }>).submenu && (
            <MenuSurface
              open
              onClose={onClose}
              x={sub.x}
              y={sub.y}
              width={240}
              entries={(entries[sub.at] as Extract<MenuEntry, { kind: "item" }>).submenu!}
            />
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
