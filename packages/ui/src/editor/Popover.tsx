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
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    let x = r.left;
    if (align === "center") x = r.left + r.width / 2 - width / 2;
    if (align === "end") x = r.right - width;
    setPos({ x: Math.max(8, Math.min(x, window.innerWidth - width - 8)), y: r.bottom + 6 });
  }, [open, width, align]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (panel.current?.contains(e.target as Node)) return;
      if (anchor.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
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
                style={{ left: pos.x, top: pos.y, width, maxHeight: Math.min(window.innerHeight - pos.y - 16, 520) }}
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
