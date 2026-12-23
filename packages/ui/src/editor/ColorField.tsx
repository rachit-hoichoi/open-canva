import { useRef } from "react";
import { Popover } from "./Popover.tsx";

/** Default document palette, shown first in every colour popover. */
export const SWATCHES = [
  "#000000", "#3f3f46", "#71717a", "#a1a1aa", "#d4d4d8", "#ffffff",
  "#6d4aff", "#8b6bff", "#b9a4ff", "#1e6af1", "#19b5fe", "#12a150",
  "#58d68d", "#f2c94c", "#f2994a", "#e5484d", "#ff7bac", "#8e44ad",
];

/** A chequerboard, for "no colour". */
const CHECKS = [
  "linear-gradient(45deg,#ccc 25%,transparent 25%) 0 0", "linear-gradient(-45deg,#ccc 25%,transparent 25%) 0 4px",
  "linear-gradient(45deg,transparent 75%,#ccc 75%) 4px -4px", "linear-gradient(-45deg,transparent 75%,#ccc 75%) -4px 0",
].map((g) => `${g} / 8px 8px`).join(",");

/** One `background` value, so that a colour, a gradient and the chequerboard replace each other cleanly. */
const paint = (c: string) => (c === "transparent" ? CHECKS : c);

/**
 * `brandColors` is a prop rather than a store read: this package is
 * presentational, so it must not reach into the editor's state. The app passes
 * its brand kit down.
 */
export function ColorField({
  value, onChange, label, brandColors = [], children,
}: {
  value: string;
  /** `live` marks a further step of one drag or one bout of typing. */
  onChange: (c: string, live?: boolean) => void;
  label: string;
  brandColors?: string[];
  /** Extra controls under the swatches, such as a gradient editor. */
  children?: React.ReactNode;
}) {
  // The system colour picker fires on every pixel of a drag. Only the first of
  // a run is a new step to undo.
  const last = useRef(0);
  const change = (c: string) => {
    const now = Date.now();
    onChange(c, now - last.current < 700);
    last.current = now;
  };

  return (
    <Popover
      width={248}
      trigger={
        <button
          title={label}
          aria-label={label}
          className="grid size-9 shrink-0 place-items-center rounded-xl text-fg hover:bg-[var(--hover-layer)]"
        >
          <span
            className="block size-[18px] rounded-md border border-[var(--border)] shadow-inner"
            style={{ background: paint(value) }}
          />
        </button>
      }
    >
      {({ close }) => (
        <div className="space-y-3">
          {brandColors.length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-fg-muted">Brand colours</div>
              <div className="flex flex-wrap gap-1.5">
                {brandColors.map((c) => (
                  <Swatch key={c} c={c} active={c === value} onPick={() => { onChange(c); close(); }} />
                ))}
              </div>
            </div>
          )}
          <div>
            <div className="mb-1.5 text-xs font-medium text-fg-muted">Default colours</div>
            <div className="flex flex-wrap gap-1.5">
              {SWATCHES.map((c) => (
                <Swatch key={c} c={c} active={c === value} onPick={() => { onChange(c); close(); }} />
              ))}
              <Swatch c="transparent" active={value === "transparent"} onPick={() => { onChange("transparent"); close(); }} />
            </div>
          </div>
          <label className="flex items-center gap-2 rounded-xl border border-[var(--border)] p-2">
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
              onChange={(e) => change(e.target.value)}
              className="size-7 cursor-pointer rounded-md border-0 bg-transparent p-0"
              aria-label="Custom colour"
            />
            <input
              value={value}
              onChange={(e) => change(e.target.value)}
              className="w-full bg-transparent text-[13px] text-fg outline-none"
              aria-label="Colour value"
            />
          </label>
          {children}
        </div>
      )}
    </Popover>
  );
}

function Swatch({ c, active, onPick }: { c: string; active: boolean; onPick: () => void }) {
  return (
    <button
      onClick={onPick}
      aria-label={c}
      title={c}
      className={`size-7 rounded-lg border transition-transform hover:scale-110 ${
        active ? "ring-2 ring-[var(--brand)] ring-offset-1 ring-offset-[var(--raised)]" : ""
      }`}
      style={{ background: paint(c), borderColor: "var(--border)" }}
    />
  );
}
