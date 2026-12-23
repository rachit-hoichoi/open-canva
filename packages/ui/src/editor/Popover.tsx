import { cloneElement, isValidElement, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";

/** Lightweight anchored popover used by colour fields, font picker, etc. */
export function Popover({
  trigger, children, width = 280, align = "start",
}: {
  trigger: React.ReactElement;
  children: (api: { close: () => void }) => React.ReactNode;
  width?: number;
  align?: "start" | "center" | "end";
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; top?: number; bottom?: number; room: number }>({ x: 0, room: 0 });
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    // the wrapper has no box of its own, so measure what is inside it
    const r = (anchor.current.firstElementChild ?? anchor.current).getBoundingClientRect();
    let x = r.left;
    if (align === "center") x = r.left + r.width / 2 - width / 2;
    if (align === "end") x = r.right - width;
    x = Math.max(8, Math.min(x, window.innerWidth - width - 8));
    // open upwards when there is more room above, as from the bottom toolbar
    const below = window.innerHeight - r.bottom - 16, above = r.top - 16;
    setPos(below >= 320 || below >= above ? { x, top: r.bottom + 6, room: below } : { x, bottom: window.innerHeight - r.top + 6, room: above });
  }, [open, width, align]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (panel.current?.contains(e.target as Node)) return;
      if (anchor.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); setOpen(false); } };
    const t = setTimeout(() => document.addEventListener("mousedown", down), 0);
    document.addEventListener("keydown", esc);
    return () => { clearTimeout(t); document.removeEventListener("mousedown", down); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <>
      <span ref={anchor} className="contents">
        {isValidElement(trigger)
          ? cloneElement(trigger as React.ReactElement<Record<string, unknown>>, { onClick: () => setOpen((v) => !v) })
          : trigger}
      </span>
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={panel}
                initial={{ opacity: 0, y: -4, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.985 }}
                transition={{ duration: 0.12, ease: [0.2, 0, 0, 1] }}
                className="scrollbar-slim fixed z-[220] overflow-y-auto rounded-2xl bg-[var(--raised)] p-3 shadow-[var(--shadow-overlay)]"
                style={{ left: pos.x, top: pos.top, bottom: pos.bottom, width, maxHeight: Math.min(pos.room, 520) }}
              >
                {children({ close: () => setOpen(false) })}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
