import { memo } from "react";
import type {
  AnyElement, FrameElement, ImageElement, LineElement, ShapeElement, TextElement,
} from "@open-canva/core";
import { shapePath, curvedTextPath, curveAnchor } from "@open-canva/core";

/** CSS text-shadow/stroke stack for the observed Effects presets. */
export function textEffectStyle(el: TextElement): React.CSSProperties {
  const e = el.effect;
  const dirRad = (deg: number) => (deg * Math.PI) / 180;
  switch (e.type) {
    case "shadow": {
      const d = (e.offset / 100) * el.fontSize;
      const x = Math.cos(dirRad(e.direction)) * d;
      const y = Math.sin(dirRad(e.direction)) * d;
      return { textShadow: `${x.toFixed(2)}px ${y.toFixed(2)}px ${e.blur}px ${withAlpha(e.color, 1 - e.transparency / 100)}` };
    }
    case "lift":
      return { textShadow: `0 ${(e.intensity / 100) * 6}px ${(e.intensity / 100) * 18}px rgba(0,0,0,${0.15 + e.intensity / 400})` };
    case "hollow":
      // The stroke colour must be the element's own, written literally.
      // `currentColor` resolves against `color` — which this same rule sets to
      // transparent — so the outline was transparent too and the text
      // vanished from the canvas while still appearing in exports.
      return { WebkitTextStroke: `${(e.thickness / 100) * (el.fontSize / 12)}px ${el.color}`, color: "transparent" } as React.CSSProperties;
    case "outline":
      return { WebkitTextStroke: `${(e.thickness / 100) * (el.fontSize / 12)}px ${e.color}` } as React.CSSProperties;
    case "splice": {
      const d = (e.offset / 100) * el.fontSize;
      const x = Math.cos(dirRad(e.direction)) * d;
      const y = Math.sin(dirRad(e.direction)) * d;
      return {
        // Same `currentColor` trap as hollow: the outline needs the element's
        // literal colour, since `color` here is transparent.
        WebkitTextStroke: `${(e.thickness / 100) * (el.fontSize / 12)}px ${el.color}`,
        color: "transparent",
        textShadow: `${x.toFixed(2)}px ${y.toFixed(2)}px 0 ${e.color}`,
      } as React.CSSProperties;
    }
    case "echo": {
      const d = (e.offset / 100) * el.fontSize;
      const x = Math.cos(dirRad(e.direction)) * d;
      const y = Math.sin(dirRad(e.direction)) * d;
      return {
        textShadow: `${x.toFixed(2)}px ${y.toFixed(2)}px 0 ${withAlpha(e.color, 0.5)}, ${(x * 2).toFixed(2)}px ${(y * 2).toFixed(2)}px 0 ${withAlpha(e.color, 0.25)}`,
      };
    }
    case "glitch": {
      const d = (e.offset / 100) * el.fontSize;
      const x = Math.cos(dirRad(e.direction)) * d;
      const y = Math.sin(dirRad(e.direction)) * d;
      return { textShadow: `${x.toFixed(2)}px ${y.toFixed(2)}px 0 #00e5ff, ${(-x).toFixed(2)}px ${(-y).toFixed(2)}px 0 #ff2d78` };
    }
    case "neon": {
      const i = e.intensity / 100;
      return {
        textShadow: `0 0 ${4 * i}px currentColor, 0 0 ${12 * i}px currentColor, 0 0 ${26 * i}px currentColor`,
      };
    }
    default:
      return {};
  }
}

function withAlpha(hex: string, a: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return hex;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
}

const caseTransform = (c: TextElement["textCase"]) =>
  c === "upper" ? "uppercase" : c === "lower" ? "lowercase" : c === "title" ? "capitalize" : "none";

/**
 * Curved text has to be SVG — CSS cannot run a baseline round an arc — so the
 * effect stack is re-expressed as paint attributes instead of text-shadow.
 * Only the stroke-based effects survive the translation; the shadow-based ones
 * (lift, echo, glitch, neon) have no attribute equivalent and are dropped
 * rather than being silently approximated into something that would not match
 * the exported file.
 */
function curvedPaint(el: TextElement): { fill: string; stroke?: string; strokeWidth?: number; paintOrder?: string } {
  const e = el.effect;
  const w = (t: number) => (t / 100) * (el.fontSize / 12);
  switch (e.type) {
    case "hollow":
      return { fill: "none", stroke: el.color, strokeWidth: w(e.thickness) };
    case "outline":
      return { fill: el.color, stroke: e.color, strokeWidth: w(e.thickness), paintOrder: "stroke" };
    case "splice":
      return { fill: "none", stroke: el.color, strokeWidth: w(e.thickness) };
    default:
      return { fill: el.color };
  }
}

function CurvedTextView({ el }: { el: TextElement }) {
  const lines = el.text.split("\n");
  const lh = el.fontSize * el.lineHeight;
  // Stack the lines around the vertical centre of the box, the same way the
  // flat renderer's flex centring does.
  const top = -((lines.length - 1) * lh) / 2;
  const { startOffset, anchor } = curveAnchor(el.align);
  const paint = curvedPaint(el);
  const text =
    el.textCase === "upper" ? (s: string) => s.toUpperCase() :
    el.textCase === "lower" ? (s: string) => s.toLowerCase() :
    el.textCase === "title" ? (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase()) :
    (s: string) => s;

  return (
    <svg
      width="100%"
      height="100%"
      viewBox={`0 0 ${el.w} ${el.h}`}
      // The arc bows outside the element's box by design; clipping it would
      // cut the apex off every curve.
      style={{ overflow: "visible", display: "block" }}
    >
      <defs>
        {lines.map((_, i) => {
          const p = curvedTextPath(el.w, el.h, el.curve, el.fontSize, top + i * lh);
          return p ? <path key={i} id={`${el.id}-curve-${i}`} d={p.d} fill="none" /> : null;
        })}
      </defs>
      {lines.map((line, i) => (
        <text
          key={i}
          fontFamily={`"${el.fontFamily}", Inter, sans-serif`}
          fontSize={el.fontSize}
          fontWeight={el.fontWeight}
          fontStyle={el.italic ? "italic" : "normal"}
          letterSpacing={el.letterSpacing * el.fontSize}
          textDecoration={
            [el.underline && "underline", el.strikethrough && "line-through"].filter(Boolean).join(" ") || undefined
          }
          fill={paint.fill}
          stroke={paint.stroke}
          strokeWidth={paint.strokeWidth}
          paintOrder={paint.paintOrder}
          textAnchor={anchor}
        >
          <textPath href={`#${el.id}-curve-${i}`} startOffset={startOffset}>
            {text(line) || " "}
          </textPath>
        </text>
      ))}
    </svg>
  );
}

function TextView({ el }: { el: TextElement }) {
  const bg = el.effect.type === "background" ? el.effect : null;
  const curved = el.curve !== 0 && curvedTextPath(el.w, el.h, el.curve, el.fontSize) !== null;
  const body = curved ? (
    <CurvedTextView el={el} />
  ) : (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent:
          el.align === "center" ? "center" : el.align === "right" ? "flex-end" : "flex-start",
        fontFamily: `"${el.fontFamily}", Inter, sans-serif`,
        fontSize: el.fontSize,
        fontWeight: el.fontWeight,
        fontStyle: el.italic ? "italic" : "normal",
        textDecoration: [el.underline && "underline", el.strikethrough && "line-through"]
          .filter(Boolean).join(" ") || "none",
        color: el.color,
        textAlign: el.align,
        lineHeight: el.lineHeight,
        letterSpacing: `${el.letterSpacing}em`,
        textTransform: caseTransform(el.textCase),
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        overflow: "visible",
        ...textEffectStyle(el),
      }}
    >
      {el.listStyle !== "none" ? (
        <ul style={{ margin: 0, paddingInlineStart: "1.2em", listStyleType: el.listStyle === "number" ? "decimal" : "disc" }}>
          {el.text.split("\n").map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      ) : (
        el.text
      )}
    </div>
  );

  if (!bg) return body;
  return (
    <div
      style={{
        width: "100%", height: "100%",
        background: withAlpha(bg.color, 1 - bg.transparency / 100),
        borderRadius: bg.roundness,
        padding: bg.spread,
        boxSizing: "border-box",
      }}
    >
      {body}
    </div>
  );
}

function ShapeView({ el }: { el: ShapeElement }) {
  const dash =
    el.strokeStyle === "dashed" ? "8 6" : el.strokeStyle === "dotted" ? "1 6" : undefined;
  if (el.shape === "rounded" || (el.shape === "rect" && el.cornerRadius > 0)) {
    return (
      <div
        style={{
          width: "100%", height: "100%",
          background: el.fill,
          borderRadius: el.cornerRadius,
          border: el.strokeWidth ? `${el.strokeWidth}px ${el.strokeStyle} ${el.stroke}` : undefined,
          boxSizing: "border-box",
        }}
      />
    );
  }
  return (
    <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ overflow: "visible", display: "block" }}>
      <path
        d={shapePath(el.shape)}
        fill={el.fill}
        stroke={el.strokeWidth ? el.stroke : "none"}
        // non-scaling-stroke measures the width outside the 0..100 viewBox, so it
        // takes the design px as-is; converting to viewBox units as well drew a
        // 12px border on a 670px star at under 2px.
        strokeWidth={el.strokeWidth}
        strokeDasharray={dash}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Marker ids are per element: a shared `arrow-end` made every arrowhead take the first line's colour. */
const capId = (lineId: string, kind: LineElement["startCap"], at: "start" | "end") => `${lineId}-${kind}-${at}`;

function cap(lineId: string, kind: LineElement["startCap"], at: "start" | "end") {
  if (kind === "none") return null;
  const id = capId(lineId, kind, at);
  const flip = at === "start" ? "rotate(180)" : "";
  return (
    <marker id={id} key={id} markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto">
      <g transform={`${flip} translate(${at === "start" ? -10 : 0},0)`}>
        {kind === "arrow" && <path d="M0,0 L10,5 L0,10 Z" fill="currentColor" />}
        {kind === "dot" && <circle cx="5" cy="5" r="4" fill="currentColor" />}
        {kind === "square" && <rect x="1" y="1" width="8" height="8" fill="currentColor" />}
        {kind === "diamond" && <path d="M5,0 L10,5 L5,10 L0,5 Z" fill="currentColor" />}
      </g>
    </marker>
  );
}

function LineView({ el }: { el: LineElement }) {
  const dash = el.strokeStyle === "dashed" ? "10 7" : el.strokeStyle === "dotted" ? "1 7" : undefined;
  const y = el.h / 2;
  const d =
    el.lineType === "curved"
      ? `M0,${y} Q${el.w / 2},${y - Math.min(60, el.w / 4)} ${el.w},${y}`
      : el.lineType === "elbow"
        ? `M0,${y} H${el.w / 2} V${y} H${el.w}`
        : `M0,${y} H${el.w}`;
  return (
    <svg width="100%" height="100%" viewBox={`0 0 ${el.w} ${el.h}`} preserveAspectRatio="none"
         style={{ overflow: "visible", color: el.stroke, display: "block" }}>
      <defs>{[cap(el.id, el.startCap, "start"), cap(el.id, el.endCap, "end")]}</defs>
      <path
        d={d}
        fill="none"
        stroke={el.stroke}
        strokeWidth={el.strokeWidth}
        strokeDasharray={dash}
        strokeLinecap="round"
        markerStart={el.startCap !== "none" ? `url(#${capId(el.id, el.startCap, "start")})` : undefined}
        markerEnd={el.endCap !== "none" ? `url(#${capId(el.id, el.endCap, "end")})` : undefined}
      />
    </svg>
  );
}

export function imageFilterCss(f: ImageElement["filters"]) {
  return [
    `brightness(${f.brightness}%)`,
    `contrast(${f.contrast}%)`,
    `saturate(${f.saturate}%)`,
    f.blur ? `blur(${f.blur}px)` : "",
    f.grayscale ? `grayscale(${f.grayscale}%)` : "",
    f.sepia ? `sepia(${f.sepia}%)` : "",
    f.hueRotate ? `hue-rotate(${f.hueRotate}deg)` : "",
  ].filter(Boolean).join(" ");
}

function ImageView({ el }: { el: ImageElement }) {
  return (
    <img
      src={el.src}
      alt=""
      draggable={false}
      style={{
        width: "100%", height: "100%",
        objectFit: el.fit,
        objectPosition: `${el.offsetX * 100}% ${el.offsetY * 100}%`,
        borderRadius: el.cornerRadius,
        filter: imageFilterCss(el.filters),
        display: "block",
        userSelect: "none",
      }}
    />
  );
}

function FrameView({ el, child }: { el: FrameElement; child?: ImageElement }) {
  const clipId = `clip-${el.id}`;
  return (
    <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ display: "block" }}>
      <defs>
        <clipPath id={clipId} clipPathUnits="objectBoundingBox">
          <path d={normalisePath(shapePath(el.shape))} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {child ? (
          <image
            href={child.src}
            x="0" y="0" width="100" height="100"
            preserveAspectRatio="xMidYMid slice"
            style={{ filter: imageFilterCss(child.filters) }}
          />
        ) : (
          <rect x="0" y="0" width="100" height="100" fill={el.fill} />
        )}
      </g>
    </svg>
  );
}

/**
 * Convert a 0..100 path to the 0..1 space clipPathUnits=objectBoundingBox
 * needs.
 *
 * An elliptical arc is `A rx ry rotation large-arc sweep x y`, and the two
 * flags are booleans, not lengths. Scaling every number in the path turned
 * `A50,50 0 1,1 …` into `A0.5,0.5 0 0.01,0.01 …`, which the SVG parser
 * rejects outright — a circle frame then clipped to a zero-length path and
 * rendered nothing. So the arc parameters are walked positionally and only
 * the radii and the endpoint are divided.
 */
function normalisePath(d: string) {
  const NUM = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
  const scale = (n: string) => (parseFloat(n) / 100).toFixed(4);

  // Split into commands so arc arguments can be handled by position.
  return d.replace(/([AaMmLlHhVvCcSsQqTtZz])([^AaMmLlHhVvCcSsQqTtZz]*)/g, (_m, cmd: string, args: string) => {
    const nums = args.match(NUM) ?? [];
    if (!nums.length) return cmd;

    if (cmd === "A" || cmd === "a") {
      // Seven arguments per arc, possibly repeated: rx ry rot large sweep x y
      const out: string[] = [];
      for (let i = 0; i < nums.length; i += 7) {
        const [rx, ry, rot, large, sweep, x, y] = nums.slice(i, i + 7);
        if (y === undefined) { out.push(...nums.slice(i)); break; }
        // rotation is an angle and the two flags are booleans: all unscaled.
        out.push(scale(rx), scale(ry), rot, large, sweep, scale(x), scale(y));
      }
      return `${cmd}${out.join(" ")}`;
    }

    return `${cmd}${nums.map(scale).join(" ")}`;
  });
}

export const ElementView = memo(function ElementView({
  el, child,
}: { el: AnyElement; child?: ImageElement }) {
  switch (el.kind) {
    case "text": return <TextView el={el} />;
    case "shape": return <ShapeView el={el} />;
    case "line": return <LineView el={el} />;
    case "image": return <ImageView el={el} />;
    case "frame": return <FrameView el={el} child={child} />;
    case "group": return null;
    default: return null;
  }
});
