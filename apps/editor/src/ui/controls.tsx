import { useRef } from "react";
import { useEditor } from "@/store/editor";

/** The few controls the toolbar and the side panels share. */

export const Divider = () => <div className="mx-1 h-6 w-px shrink-0 bg-[var(--border)]" />;

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean };

/** Extra props reach the button, so a pill can also open a menu or a popover. */
export function Pill({ children, active, title, className = "", ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] font-medium transition-colors disabled:opacity-40 [&_svg]:size-4 ${
        active ? "bg-brand-soft text-brand-text" : "text-fg hover:bg-[var(--hover-layer)]"
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function Toggle({ on, title, children, ...rest }: ButtonProps & { on?: boolean; title: string }) {
  return (
    <button
      {...rest}
      title={title}
      aria-label={title}
      aria-pressed={on}
      className={`grid size-8 shrink-0 place-items-center rounded-lg transition-colors disabled:opacity-40 [&_svg]:size-[18px] ${
        on ? "bg-brand-soft text-brand-text" : "text-fg hover:bg-[var(--hover-layer)]"
      }`}
    >
      {children}
    </button>
  );
}

export const track = "h-1 cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]";
/** One history entry per drag, not one per pixel of travel. */
const step = () => useEditor.getState().commit();
/** The arrow keys move a slider too, and that has to be undoable as well. */
const stepKey = (e: React.KeyboardEvent) => { if (!e.repeat && /^(Arrow|Page|Home|End)/.test(e.key)) step(); };

/** One history entry per visit to a field, made when something is first typed. */
export function useTyping() {
  const typed = useRef(false);
  return {
    onFocus: () => { typed.current = false; },
    begin: () => { if (!typed.current) { typed.current = true; step(); } },
  };
}

/** A labelled slider for the toolbar. `onChange` should write transiently. */
export function BarSlider({ label, ...p }: { label: string; min: number; max: number; step?: number; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-1.5 px-2">
      <span className="text-[12px] text-fg-muted">{label}</span>
      <input {...p} type="range" aria-label={label} onPointerDown={step} onKeyDown={stepKey} onChange={(e) => p.onChange(Number(e.target.value))} className={`${track} w-20`} />
    </div>
  );
}

/** The same with its value shown, for popovers and panels. */
export function Slider({ label, display, onReset, onChange, ...p }: {
  label: string; min: number; max: number; step?: number; value: number;
  display?: string; onChange: (v: number) => void; onReset?: () => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-[12px]">
        {onReset
          ? <button className="text-fg-muted hover:text-fg" onClick={onReset} title={`Reset ${label.toLowerCase()}`}>{label}</button>
          : <span className="text-fg-muted">{label}</span>}
        <span className="tabular-nums text-fg">{display ?? p.value}</span>
      </div>
      <input {...p} type="range" aria-label={label} onPointerDown={step} onKeyDown={stepKey} onChange={(e) => onChange(Number(e.target.value))} className={`${track} w-full`} />
    </div>
  );
}

export const fieldClass = "h-9 w-full rounded-lg border border-[var(--border)] bg-transparent px-2.5 text-[13px] text-fg outline-none focus:border-[var(--brand)]";
export const softButton = "flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-[13px] font-medium text-fg transition-colors hover:bg-[var(--hover-layer)] disabled:opacity-40 [&_svg]:size-4";
export const mainButton = "flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 [&_svg]:size-4";

export function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-[12px] font-semibold text-fg-muted">{children}</h3>;
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 py-1 text-[13px] text-fg">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[var(--brand)]" />
      {label}
    </label>
  );
}
