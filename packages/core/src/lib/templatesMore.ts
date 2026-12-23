import type { AnyElement, FrameElement, LineElement, ShapeElement, ShapeKind, TableElement, TextElement, ChartType } from "../model/types.ts";
import { makeChart, makeFrame, makeLine, makePhotoGrid, makeShape, makeTable, makeText } from "../model/factory.ts";
import type { Template } from "./templates.ts";

/**
 * Templates that use photo frames, charts, tables and gradients, some of them
 * sets of several pages. Like the first ones they are drawn for the page size
 * they are given: sizes come from the shorter side, and a line of text shrinks
 * rather than wrap where the page is narrow.
 */

type TextOptions = Partial<TextElement> & { size: number; /** width of a letter against its height */ wide?: number };

/** Text whose box is as tall as its lines; `size` is the most it may be. */
const type = (t: string, x: number, y: number, w: number, { size, wide = .56, ...o }: TextOptions): TextElement => {
  const lines = t.split("\n");
  const longest = Math.max(...lines.map((l) => l.length));
  const letter = wide + (o.letterSpacing ?? 0);
  const fontSize = Math.max(6, Math.round(Math.min(size, w / Math.max(1, longest * letter))));
  const lineHeight = o.lineHeight ?? 1.2;
  return {
    ...makeText("body", 0, 0), text: t, x, y, w, fontSize, fontWeight: 400, fontFamily: "Inter", color: "#111319",
    align: "left", vAlign: "top", letterSpacing: 0, h: Math.ceil(lines.length * fontSize * lineHeight), ...o, lineHeight,
  };
};

/** Running text that may wrap: `lines` is the room it is given. */
const para = (t: string, x: number, y: number, w: number, size: number, lines: number, o: Partial<TextElement> = {}): TextElement => ({
  ...makeText("body", 0, 0), text: t, x, y, w, fontSize: Math.max(6, Math.round(size)), fontWeight: 400, fontFamily: "Inter",
  color: "#111319", align: "left", vAlign: "top", letterSpacing: 0, lineHeight: 1.45, h: Math.ceil(lines * size * (o.lineHeight ?? 1.45)), ...o,
});

const box = (x: number, y: number, w: number, h: number, fill: string, r = 0): ShapeElement =>
  ({ ...makeShape(r ? "rounded" : "rect", 0, 0), x, y, w, h, fill, cornerRadius: r });

const shape = (kind: ShapeKind, x: number, y: number, w: number, h: number, fill: string): ShapeElement =>
  ({ ...makeShape(kind, 0, 0), x, y, w, h, fill });

const outline = (x: number, y: number, w: number, h: number, stroke: string, strokeWidth: number): ShapeElement =>
  ({ ...makeShape("rect", 0, 0), x, y, w, h, fill: "transparent", stroke, strokeWidth, cornerRadius: 0 });

const rule = (x: number, y: number, w: number, stroke: string, strokeWidth: number, o: Partial<LineElement> = {}): LineElement =>
  ({ ...makeLine(0, 0), x, y, w, h: strokeWidth, stroke, strokeWidth, ...o });

const frame = (kind: FrameElement["shape"], x: number, y: number, w: number, h: number): FrameElement =>
  ({ ...makeFrame(kind, 0, 0, 1), x, y, w, h });

const chart = (kind: ChartType, x: number, y: number, w: number, h: number, colors: string[], o: object = {}) => {
  const c = makeChart(kind, x + w / 2, y + h / 2, w, h);
  return { ...c, palette: colors, series: c.series.map((s, i) => ({ ...s, color: colors[i % colors.length] })), ...o };
};

const table = (cells: string[][], x: number, y: number, w: number, h: number, o: Partial<TableElement> = {}): TableElement => {
  const t = makeTable(cells.length, cells[0].length, x + w / 2, y + h / 2, w, h);
  return { ...t, cells: cells.map((row) => row.map((text) => ({ text }))), ...o };
};

const figure = (n: string, label: string, x: number, y: number, w: number, u: number, color: string, soft: string): AnyElement[] => [
  type(n, x, y, w, { size: Math.min(u * .12, w / 4.1), fontWeight: 700, color, fontFamily: "Space Grotesk", lineHeight: 1 }),
  type(label, x, y + u * .13, w, { size: u * .034, color: soft }),
];

const INK = "#16213e", CREAM = "#fbf5ea";

export const MORE_TEMPLATES: Template[] = [
  {
    id: "t-pitch-deck", name: "Pitch deck", category: "Presentation",
    background: "linear-gradient(135deg, #16213e 0%, #3a2f7d 100%)",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .1;
      return [
        shape("circle", w - u * .52, -u * .2, u * .8, u * .8, "#ff7a59"),
        type("Your company", m, m, w * .6, { size: u * .035, color: "#ffffff", fontWeight: 600 }),
        type("One line that\nsays it all", m, h * .42, w * .8, { size: u * .13, color: "#ffffff", fontWeight: 700, fontFamily: "Space Grotesk", lineHeight: 1.05 }),
        type("Name, role and date", m, h - m - u * .05, w * .7, { size: u * .036, color: "#c9c6ee" }),
      ];
    },
    more: [
      {
        background: "#ffffff",
        build: (w, h) => {
          const u = Math.min(w, h), m = u * .1, wide = w > h * 1.15, col = wide ? (w - 2 * m) / 3 : w - 2 * m;
          const facts: [string, string][] = [["68%", "of teams have the problem"], ["9 h", "lost by each person a week"], ["2 in 3", "would change tools for it"]];
          return [
            type("The problem", m, m, w - 2 * m, { size: u * .04, color: "#ff5a36", fontWeight: 600 }),
            type("Say what is broken,\nand for whom", m, m + u * .08, w - 2 * m, { size: u * .095, color: INK, fontWeight: 700, fontFamily: "Space Grotesk", lineHeight: 1.1 }),
            ...facts.flatMap(([n, l], i) => figure(n, l, wide ? m + i * col : m, wide ? h * .62 : h * .45 + i * h * .16, col * .88, u, "#3a2f7d", "#5d6480")),
          ];
        },
      },
      {
        background: CREAM,
        build: (w, h) => {
          const u = Math.min(w, h), m = u * .1, wide = w > h * 1.15;
          return [
            type("Growth so far", m, m, wide ? w * .3 : w - 2 * m, { size: u * .085, color: INK, fontWeight: 700, fontFamily: "Space Grotesk" }),
            para("Double-click the chart to put in your own numbers. The bars redraw as you type.", m, m + u * .14, wide ? w * .28 : w - 2 * m, u * .036, 5, { color: "#5d6480" }),
            wide
              ? chart("column", w * .4, m, w * .6 - m, h - 2 * m, ["#3a2f7d", "#ff7a59"], { title: "", fontSize: u * .026 })
              : chart("column", m, h * .42, w - 2 * m, h * .58 - m, ["#3a2f7d", "#ff7a59"], { title: "", fontSize: u * .026 }),
          ];
        },
      },
      {
        background: "#ffffff",
        build: (w, h) => {
          const u = Math.min(w, h), m = u * .1;
          return [
            type("How we compare", m, m, w - 2 * m, { size: u * .085, color: INK, fontWeight: 700, fontFamily: "Space Grotesk" }),
            table([["", "Us", "Others"], ["Set-up", "One day", "Six weeks"], ["Support", "Always on", "Office hours"], ["Price", "Per team", "Per person"]],
              m, m + u * .18, w - 2 * m, h - 2 * m - u * .18,
              { fontSize: Math.round(Math.min(u * .036, w * .03)), headerFill: "#3a2f7d", headerColor: "#ffffff", altFill: "#f4f2fd", borderColor: "#dedbf2", color: INK }),
          ];
        },
      },
      {
        background: "#ff7a59",
        build: (w, h) => {
          const u = Math.min(w, h), m = u * .1;
          return [
            type("Let’s talk", m, h * .36, w - 2 * m, { size: u * .2, color: INK, fontWeight: 700, fontFamily: "Space Grotesk", lineHeight: 1 }),
            type("hello@example.com", m, h * .36 + u * .25, w - 2 * m, { size: u * .05, color: INK }),
          ];
        },
      },
    ],
  },
  {
    id: "t-carousel", name: "Tips carousel", category: "Social", background: "#ffd84d",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .09;
      return [
        type("3 tips", m, m, w - 2 * m, { size: u * .06, fontWeight: 700, fontFamily: "Outfit" }),
        type("Write it so\npeople swipe", m, h * .34, w - 2 * m, { size: u * .15, fontWeight: 800, fontFamily: "Outfit", lineHeight: 1.02 }),
        shape("arrow-right", w - m - u * .16, h - m - u * .1, u * .16, u * .1, "#111319"),
      ];
    },
    more: [["1", "Start with\nthe answer", "#ff8fab"], ["2", "One idea\non each page", "#8ecbff"], ["3", "End with\nwhat to do", "#9be7b0"]].map(([n, t, background]) => ({
      background,
      build: (w: number, h: number) => {
        const u = Math.min(w, h), m = u * .09;
        return [
          shape("circle", m, m, u * .2, u * .2, "#111319"),
          type(n, m, m + u * .04, u * .2, { size: u * .1, color: background, fontWeight: 800, fontFamily: "Outfit", align: "center" }),
          type(t, m, h * .42, w - 2 * m, { size: u * .13, fontWeight: 800, fontFamily: "Outfit", lineHeight: 1.05 }),
          para("Add a sentence or two that explains the tip.", m, h * .42 + u * .31, w - 2 * m, u * .045, 2),
        ];
      },
    })),
  },
  {
    id: "t-photo-cover", name: "Photo cover", category: "Social", background: "#10131a",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .08;
      return [
        frame("rect", 0, 0, w, h),
        box(0, h * .45, w, h * .55, "linear-gradient(180deg, #00000000 0%, #000000d9 100%)"),
        type("Weekend in the hills", m, h - m - u * .2, w - 2 * m, { size: u * .11, color: "#ffffff", fontFamily: "DM Serif Display", wide: .48, lineHeight: 1.05 }),
        type("Drop a photo on the page to fill it", m, h - m - u * .05, w - 2 * m, { size: u * .036, color: "#ffffff" }),
      ];
    },
  },
  {
    id: "t-collage", name: "Photo collage", category: "Social", background: CREAM,
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .06, cap = u * .17;
      return [
        ...makePhotoGrid("brick", m, m, w - 2 * m, h - 2 * m - cap, u * .02),
        type("Summer, so far", m, h - m - cap * .72, w - 2 * m, { size: cap * .62, fontFamily: "Caveat", fontWeight: 700, align: "center", color: INK, wide: .42, lineHeight: 1.1 }),
      ];
    },
  },
  {
    id: "t-thumbnail", name: "Video thumbnail", category: "Social",
    background: "linear-gradient(120deg, #ff4d4d 0%, #ff9f1c 100%)",
    build: (w, h) => {
      const u = Math.min(w, h), wide = w > h * 1.15;
      return [
        wide ? frame("circle", w - u * .86, h * .5 - u * .4, u * .8, u * .8) : frame("circle", w * .5 - u * .3, h * .08, u * .6, u * .6),
        type("I TRIED IT\nFOR 30 DAYS", u * .07, wide ? h * .26 : h * .62, wide ? w - u * .98 : w - u * .14, {
          size: u * .25, wide: .5, color: "#ffffff", fontFamily: "Anton", lineHeight: 1.08, align: wide ? "left" : "center",
          effect: { type: "outline", color: "#111319", thickness: 40 } as TextElement["effect"],
        }),
      ];
    },
  },
  {
    id: "t-event-night", name: "Live night", category: "Event",
    background: "linear-gradient(160deg, #2b0a4e 0%, #b0126d 60%, #ff7a3d 100%)",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .08;
      return [
        shape("circle", w * .5 - u * .3, h * .4 - u * .32, u * .6, u * .6, "linear-gradient(180deg, #ffe14d 0%, #ff4fa0 100%)"),
        type("LIVE NIGHT", m, h * .4 - u * .13, w - 2 * m, { size: u * .26, wide: .45, color: "#ffffff", fontFamily: "Bebas Neue", align: "center", lineHeight: 1 }),
        type("Three bands, one stage", m, h * .4 + u * .31, w - 2 * m, { size: u * .05, color: "#ffffff", align: "center", fontWeight: 600 }),
        rule(m, h - m - u * .11, w - 2 * m, "#ffffff", Math.max(2, u * .003)),
        type("Fri 12 June", m, h - m - u * .07, (w - 2 * m) / 2, { size: u * .042, color: "#ffffff" }),
        type("Doors 7 pm", w / 2, h - m - u * .07, (w - 2 * m) / 2, { size: u * .042, color: "#ffffff", align: "right" }),
      ];
    },
  },
  {
    id: "t-birthday", name: "Birthday card", category: "Event", background: "#ffe3ec",
    build: (w, h) => {
      const u = Math.min(w, h);
      const dots: [number, number, number, string][] = [[.1, .12, .1, "#ff6b9a"], [.86, .1, .14, "#ffd166"], [.05, .8, .15, "#7bdff2"], [.9, .84, .1, "#b18cff"], [.3, .06, .05, "#7bdff2"], [.66, .92, .05, "#ff6b9a"]];
      return [
        ...dots.map(([x, y, s, c], i) => shape(i % 3 === 1 ? "star5" : "circle", x * w - s * u / 2, y * h - s * u / 2, s * u, s * u, c)),
        type("Happy\nBirthday!", w * .08, h * .5 - u * .24, w * .84, { size: u * .19, wide: .58, fontFamily: "Pacifico", color: "#d6336c", align: "center", lineHeight: 1.3 }),
      ];
    },
  },
  {
    id: "t-invitation", name: "Wedding invitation", category: "Event", background: "#f7f3ec",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .06, gold = "#a5824a", line = { align: "center" as const, color: "#3d3a35" };
      const top = h * .5 - u * .34;
      return [
        outline(m, m, w - 2 * m, h - 2 * m, gold, Math.max(1, u * .003)),
        outline(m * 1.35, m * 1.35, w - 2.7 * m, h - 2.7 * m, gold, Math.max(1, u * .0015)),
        type("together with their families", w * .15, top, w * .7, { ...line, size: u * .034, fontFamily: "Cormorant Garamond", letterSpacing: .08, textCase: "upper" }),
        type("Asha & Rohan", w * .12, top + u * .1, w * .76, { ...line, size: u * .16, wide: .42, fontFamily: "Great Vibes", color: gold, lineHeight: 1.3 }),
        type("invite you to celebrate their wedding", w * .15, top + u * .35, w * .7, { ...line, size: u * .042, wide: .44, fontFamily: "Cormorant Garamond", italic: true }),
        rule(w * .5 - u * .08, top + u * .45, u * .16, gold, Math.max(1, u * .003)),
        type("Saturday, 14 February\nfive in the evening", w * .15, top + u * .5, w * .7, { ...line, size: u * .042, fontFamily: "Cormorant Garamond", fontWeight: 600, lineHeight: 1.4 }),
      ];
    },
  },
  {
    id: "t-certificate", name: "Certificate", category: "Education", background: "#ffffff",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .05, c = { align: "center" as const };
      const top = h * .5 - u * .33;
      return [
        box(0, 0, w, h, "linear-gradient(135deg, #0f766e 0%, #1e3a8a 100%)"),
        box(m, m, w - 2 * m, h - 2 * m, "#ffffff", u * .015),
        type("Certificate", w * .1, top, w * .8, { ...c, size: u * .13, wide: .62, fontFamily: "Cinzel", fontWeight: 600, color: "#1e3a8a" }),
        type("of completion", w * .1, top + u * .16, w * .8, { ...c, size: u * .04, letterSpacing: .2, textCase: "upper", color: "#0f766e" }),
        type("Name of the person", w * .15, top + u * .3, w * .7, { ...c, size: u * .1, wide: .46, fontFamily: "Dancing Script", fontWeight: 600 }),
        rule(w * .25, top + u * .44, w * .5, "#94a3b8", Math.max(1, u * .003)),
        type("has finished the course", w * .15, top + u * .47, w * .7, { ...c, size: u * .036, color: "#475569" }),
        type("Date", w * .15, top + u * .62, w * .3, { ...c, size: u * .032, color: "#475569" }),
        type("Signature", w * .55, top + u * .62, w * .3, { ...c, size: u * .032, color: "#475569" }),
      ];
    },
  },
  {
    id: "t-steps", name: "Four steps", category: "Education", background: "#eef6ff",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .08, wide = w > h * 1.15, r = u * .13;
      const colors = ["#2a78d6", "#1baf7a", "#eda100", "#e34948"];
      const names = ["Find", "Sketch", "Build", "Share"];
      const top = wide ? h * .42 : h * .27, step = wide ? (w - 2 * m) / 4 : (h - top - m) / 4;
      return [
        type("How it works", m, m, w - 2 * m, { size: u * .1, fontWeight: 700, fontFamily: "Manrope", color: INK, align: wide ? "center" : "left" }),
        wide
          ? rule(m + step / 2, top + r / 2, step * 3, "#b6c8e0", Math.max(2, u * .005), { strokeStyle: "dashed" })
          : { ...rule(m + r / 2 - step * 1.5, top + r / 2 + step * 1.5, step * 3, "#b6c8e0", Math.max(2, u * .005), { strokeStyle: "dashed" }), rotation: 90 },
        ...names.flatMap((name, i) => {
          const x = wide ? m + step * i + step / 2 - r / 2 : m, y = wide ? top : top + step * i;
          const tx = wide ? m + step * i + step * .06 : m + r * 1.35, tw = wide ? step * .88 : w - tx - m, align = wide ? "center" as const : "left" as const;
          return [
            shape("circle", x, y, r, r, colors[i]),
            type(String(i + 1), x, y + r * .2, r, { size: r * .5, color: "#ffffff", fontWeight: 700, align: "center", fontFamily: "Manrope" }),
            type(name, tx, wide ? y + r * 1.3 : y, tw, { size: u * .055, fontWeight: 700, fontFamily: "Manrope", color: INK, align }),
            para("Say what happens here in a few words.", tx, wide ? y + r * 1.3 + u * .08 : y + u * .068, tw, u * .032, 3, { color: "#4b5a75", align }),
          ];
        }),
      ];
    },
  },
  {
    id: "t-report", name: "Results in numbers", category: "Business", background: "#ffffff",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .08, third = (w - 2 * m) / 3;
      const c = ["#2a78d6", "#1baf7a", "#eda100", "#e34948"];
      const top = m + u * .36, beside = w > h * .9, half = (w - 3 * m) / 2, tall = h - top - m;
      return [
        type("The quarter in numbers", m, m * .8, w - 2 * m, { size: u * .07, fontWeight: 700, fontFamily: "Work Sans", color: INK }),
        ...([["₹4.2 cr", "revenue"], ["+18%", "on last quarter"], ["1,240", "new customers"]] as const)
          .flatMap(([n, l], i) => figure(n, l, m + third * i, m + u * .11, third * .9, u * .8, c[i], "#5b6476")),
        ...(beside
          ? [chart("line", m, top, half, tall, c, { title: "By month", fontSize: u * .024 }), chart("donut", 2 * m + half, top, half, tall, c, { title: "By region", fontSize: u * .024 })]
          : [chart("line", m, top, w - 2 * m, tall * .5, c, { title: "By month", fontSize: u * .026 }), chart("donut", m, top + tall * .53, w - 2 * m, tall * .47, c, { title: "By region", fontSize: u * .026 })]),
      ];
    },
  },
  {
    id: "t-timeline", name: "Project timeline", category: "Business", background: "#10231c",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .09, wide = w > h * 1.15, d = u * .035;
      const items: [string, string][] = [["Jan", "Research"], ["Mar", "First version"], ["Jun", "Trial with users"], ["Sep", "Launch"]];
      const y0 = wide ? h * .58 : Math.max(h * .34, m + u * .3), step = wide ? (w - 2 * m) / 4 : (h - m - y0) / 4;
      return [
        type("The plan\nfor the year", m, m, w - 2 * m, { size: u * .11, color: "#eafff4", fontFamily: "Fraunces", fontWeight: 600, lineHeight: 1.08, wide: .52 }),
        wide ? rule(m, y0 + d / 2, w - 2 * m, "#3f7a63", Math.max(2, u * .004)) : { ...rule(m + d / 2 - step * 1.5, y0 + d / 2 + step * 1.5, step * 3, "#3f7a63", Math.max(2, u * .004)), rotation: 90 },
        ...items.flatMap(([when, what], i) => {
          const x = wide ? m + step * i : m, y = wide ? y0 : y0 + step * i;
          const tx = wide ? x : x + d * 2.4, ty = wide ? y + d * 2 : y - d * .3, tw = wide ? step * .9 : w - tx - m;
          return [
            shape("circle", x, y, d, d, "#8df0c0"),
            type(when, tx, ty, tw, { size: u * .045, color: "#8df0c0", fontWeight: 600 }),
            type(what, tx, ty + u * .06, tw, { size: u * .042, color: "#eafff4" }),
          ];
        }),
      ];
    },
  },
  {
    id: "t-cv", name: "Curriculum vitae", category: "Business", background: "#ffffff",
    build: (w, h) => {
      const u = Math.min(w, h), side = w * .34, m = u * .05, sx = m, sw = side - 2 * m, x = side + m * 1.2, cw = w - x - m;
      const s = Math.min(u, (h - 2 * m) / .93), head = { size: s * .032, fontWeight: 700, letterSpacing: .08, textCase: "upper" as const };
      const photo = Math.min(sw, h * .24);
      const jobs = ["Senior designer, Studio Name", "Designer, Another Place", "Intern, First Job"];
      return [
        box(0, 0, side, h, "#1f3b4d"),
        frame("circle", (side - photo) / 2, m, photo, photo),
        type("Contact", sx, m * 2 + photo, sw, { ...head, color: "#f2c879" }),
        type("hello@example.com\n+91 00000 00000\nKolkata", sx, m * 2 + photo + s * .05, sw, { size: s * .025, wide: .6, color: "#ffffff", lineHeight: 1.7 }),
        type("Skills", sx, m * 2 + photo + s * .21, sw, { ...head, color: "#f2c879" }),
        para("Brand identity\nLayout\nIllustration\nMotion", sx, m * 2 + photo + s * .26, sw, s * .025, 4, { color: "#ffffff", lineHeight: 1.7, listStyle: "bullet" }),
        type("Your Name", x, m, cw, { size: s * .1, fontFamily: "Libre Baskerville", fontWeight: 700, color: "#1f3b4d", wide: .74 }),
        type("Graphic designer", x, m + s * .12, cw, { size: s * .036, color: "#5c6b75" }),
        type("Experience", x, m + s * .22, cw, { ...head, color: "#b3541e" }),
        ...jobs.flatMap((j, i) => [
          type(j, x, m + s * (.28 + i * .17), cw, { size: s * .028, fontWeight: 600 }),
          para("What you did there and what came of it, in a line or two.", x, m + s * (.32 + i * .17), cw, s * .025, 2, { color: "#5c6b75" }),
        ]),
        type("Education", x, m + s * .82, cw, { ...head, color: "#b3541e" }),
        type("Degree, University, year", x, m + s * .88, cw, { size: s * .028 }),
      ];
    },
  },
  {
    id: "t-invoice", name: "Invoice", category: "Business", background: "#ffffff",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .08, s = Math.min(u, h * .9);
      return [
        type("Invoice", m, m, w * .5, { size: s * .1, fontWeight: 800, fontFamily: "Manrope", color: "#6d4aff" }),
        type("No. 001\nDue in 30 days", w - m - w * .35, m, w * .35, { size: s * .03, align: "right", color: "#5b6476", lineHeight: 1.6 }),
        type("Billed to", m, m + s * .19, w * .5, { size: s * .026, color: "#5b6476" }),
        type("Client name\nStreet and city", m, m + s * .23, w * .5, { size: s * .032, lineHeight: 1.5 }),
        table([["Item", "Quantity", "Price", "Total"], ["Design work", "10 h", "2,000", "20,000"], ["Printing", "500", "12", "6,000"], ["Delivery", "1", "800", "800"], ["", "", "Total", "26,800"]],
          m, m + s * .38, w - 2 * m, Math.min(s * .5, h - 2 * m - s * .5),
          { fontSize: Math.round(s * .029), headerFill: "#6d4aff", headerColor: "#ffffff", altFill: "#f7f5ff", borderColor: "#e4defc", cols: [.4, .2, .2, .2] }),
        type("Thank you", m, h - m - s * .05, w - 2 * m, { size: s * .035, color: "#5b6476" }),
      ];
    },
  },
  {
    id: "t-planner", name: "Weekly planner", category: "Planner", background: "#fdf7f2",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .06, wide = w > h * 1.15, days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
      const cells = wide ? [days, ...Array.from({ length: 4 }, () => days.map(() => ""))] : [["Day", "To do", "Notes"], ...days.map((d) => [d, "", ""])];
      return [
        type("This week", m, m * .7, w - 2 * m, { size: u * .11, fontFamily: "Shadows Into Light", color: "#b4513a", wide: .46 }),
        table(cells, m, m + u * .13, w - 2 * m, h - 2 * m - u * .13, {
          fontSize: Math.round(u * .03), headerFill: "#f0b8a0", headerColor: "#5a2415", altFill: "#fdf0e8", fill: "#ffffff", borderColor: "#f0d4c6",
          ...(wide ? { rows: [.12, .22, .22, .22, .22] } : { cols: [.18, .46, .36] }),
        }),
      ];
    },
  },
  {
    id: "t-menu", name: "Café menu", category: "Food", background: "#24312b",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .1, gold = "#e6c88a", wide = w > h * 1.15;
      const parts: [string, [string, string][]][] = [["Coffee", [["Espresso", "120"], ["Cappuccino", "180"], ["Cold brew", "200"]]], ["Bakes", [["Butter croissant", "160"], ["Lemon cake", "190"], ["Almond biscuit", "90"]]]];
      const cw = wide ? (w - 3 * m) / 2 : w - 2 * m, top = m + u * .24, tall = (h - top - m) / 2, s = wide ? u : Math.min(u, h * .75);
      return [
        type("The Corner Café", m, m * .8, w - 2 * m, { size: u * .11, color: gold, fontFamily: "Cinzel", align: "center", wide: .66 }),
        rule(w / 2 - u * .1, m + u * .15, u * .2, gold, Math.max(1, u * .003)),
        ...parts.flatMap(([name, list], i) => {
          const x = wide ? m + i * (cw + m) : m, y = wide ? top : top + i * tall;
          return [
            type(name, x, y, cw, { size: s * .06, color: gold, fontFamily: "Cormorant Garamond", italic: true, fontWeight: 600 }),
            ...list.flatMap(([dish, price], k) => {
              const ly = y + s * (.1 + k * .075);
              return [
                type(dish, x, ly, cw * .7, { size: s * .036, color: "#ffffff" }),
                type(price, x + cw * .75, ly, cw * .25, { size: s * .036, color: "#ffffff", align: "right" }),
              ];
            }),
          ];
        }),
      ];
    },
  },
  {
    id: "t-recipe", name: "Recipe card", category: "Food", background: "#fff9ef",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .07, wide = w > h * 1.15;
      const x = wide ? w * .42 + m : m, y = wide ? m : h * .36 + m * .6, cw = w - x - m, s = wide ? u : Math.min(u, h * .62);
      const half = cw * .46;
      return [
        wide ? frame("rect", 0, 0, w * .42, h) : frame("rect", 0, 0, w, h * .36),
        type("Tomato soup", x, y, cw, { size: s * .11, fontFamily: "Bitter", fontWeight: 700, color: "#c2410c" }),
        type("Serves 4, about 30 minutes", x, y + s * .15, cw, { size: s * .034, color: "#78716c" }),
        type("You need", x, y + s * .25, half, { size: s * .042, fontWeight: 700 }),
        para("6 ripe tomatoes\n1 onion\n2 cloves of garlic\nOlive oil\nA little cream", x, y + s * .32, half, s * .032, 5, { listStyle: "bullet", lineHeight: 1.6 }),
        type("Method", x + cw - half, y + s * .25, half, { size: s * .042, fontWeight: 700 }),
        para("Fry the onion.\nAdd the rest.\nCook for 20 min.\nBlend and serve.", x + cw - half, y + s * .32, half, s * .032, 4, { listStyle: "number", lineHeight: 1.6 }),
      ];
    },
  },
  {
    id: "t-portrait", name: "Portrait and title", category: "Editorial", background: "#e9ddcf",
    build: (w, h) => {
      const u = Math.min(w, h), m = u * .07, wide = w > h * 1.15;
      const fw = wide ? u * .6 : u * .62, fh = wide ? h - 2 * m : Math.min(h * .52, h - 2 * m - u * .5), fx = wide ? w - m - fw : (w - fw) / 2;
      const tw = wide ? w - fw - 3 * m : w - 2 * m, ty = wide ? h * .3 : m + fh + u * .06;
      return [
        frame("rounded", fx, m, fw, fh),
        type("Slow\nmornings", m, ty, tw, { size: u * .17, fontFamily: "Playfair Display", italic: true, color: "#5b3a29", lineHeight: 1, align: wide ? "left" : "center", wide: .5 }),
        type("A new collection", m, ty + u * .38, tw, { size: u * .038, color: "#5b3a29", letterSpacing: .1, textCase: "upper", align: wide ? "left" : "center" }),
      ];
    },
  },
];
