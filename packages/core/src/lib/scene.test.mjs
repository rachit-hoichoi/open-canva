/** Headless checks for text layout, drawing ops, charts, tables, animation and imports. */
import assert from "node:assert/strict";
import * as C from "../index.ts";
import { scalePath } from "./path.ts";

const measure = (t, f, ls) => ({ width: C.graphemes(t).length * (f.size * 0.5 + ls), ascent: f.size * 0.8, descent: f.size * 0.2 });
const flat = (ops) => ops.flatMap((o) => (o.t === "group" ? flat(o.ops) : [o]));
const finite = (ops, where) => { for (const o of flat(ops)) for (const [k, v] of Object.entries(o)) {
  if (typeof v === "number") assert.ok(Number.isFinite(v), `${where} ${o.t}.${k}=${v}`);
  if (k === "d") assert.ok(!/NaN|Infinity|undefined/.test(v), `${where} path ${v}`);
} };

// ── colour and gradient ──
{
  assert.equal(C.withAlpha("#ff0000", 0.5), "rgba(255,0,0,0.5)");
  assert.deepEqual(C.toCmyk(0, 0, 0), [0, 0, 0, 1]);
  assert.deepEqual(C.toCmyk(255, 255, 255), [0, 0, 0, 0]);
  const g = C.parseGradient("linear-gradient(90deg, #ff0000 0%, #0000ff 100%)");
  assert.equal(g.stops.length, 2);
  assert.deepEqual(C.parseGradient(C.formatGradient(g)), g, "gradient survives a round trip");
  const l = C.gradientLine(90, 200, 100);
  assert.ok(Math.abs(l.x0) < 1e-6 && Math.abs(l.x1 - 200) < 1e-6, "90deg runs left to right");
  for (const p of C.GRADIENT_PRESETS) assert.ok(C.parseGradient(typeof p === "string" ? p : p.value), "preset parses");
}

// ── paths ──
{
  assert.equal(C.toCubics("M0 0 H10 V10 H0 Z").length > 0, true);
  const c = C.toCubics("M0 50 A50 50 0 1 1 100 50 A50 50 0 1 1 0 50 Z");
  assert.ok(JSON.stringify(c).match(/null|NaN/) === null, "arc converts to finite cubics");
  assert.ok(C.scalePath("M0 0 L10 10", 2, 3).includes("20"), "path scales");
}

// ── mixed styling ──
{
  let s = C.styleRange(undefined, 11, 0, 5, { fontWeight: 700 });
  s = C.styleRange(s, 11, 3, 8, { color: "#f00" });
  assert.deepEqual(s.map((x) => [x.start, x.end]), [[0, 3], [3, 5], [5, 8]]);
  assert.deepEqual(C.styleRange(s, 11, 0, 11, { fontWeight: undefined, color: undefined }), [], "clearing leaves nothing");
  const kept = C.spansAfterEdit([{ start: 6, end: 11, italic: true }], "hello world", "hello big world");
  assert.deepEqual(kept.map((x) => [x.start, x.end]), [[10, 15]], "a style follows its words when text is typed before it");
}

// ── layout ──
{
  const el = { ...C.makeText("body", 0, 0), text: "aaa bbb ccc", w: 50, h: 100, fontSize: 10, align: "left" };
  const lay = C.layoutText(el.text, undefined, C.paragraphOf(el), 38, measure);
  assert.deepEqual(lay.lines.map((l) => l.runs.map((r) => r.text).join("").trim()), ["aaa bbb", "ccc"]);
  const long = C.layoutText("abcdefghijkl", undefined, C.paragraphOf(el), 25, measure);
  assert.ok(long.lines.length >= 3 && long.lines.every((l) => l.width <= 25.01), "a long word breaks to fit");
  assert.equal(C.layoutText("", undefined, C.paragraphOf(el), 100, measure).lines.length, 1);
  assert.equal(C.layoutText("a\n\nb", undefined, C.paragraphOf(el), 100, measure).lines.length, 3);
}

// ── a text box follows its style ──
{
  const el = { ...C.makeText("body", 0, 0), text: "aaa bbb ccc", x: 100, y: 100, w: 50, fontSize: 10, lineHeight: 1, letterSpacing: 0, align: "left" };
  el.h = C.textHeight(el, measure);
  const big = { ...el, fontSize: 20 };
  const fit = C.refitText(el, big, measure);
  assert.equal(fit.h, C.textHeight(big, measure), "bigger type makes a taller box");
  assert.deepEqual([fit.x, fit.y, fit.w], [100, 100, 50], "from the same top edge");
  assert.equal(C.refitText(el, { ...el, color: "#f00" }, measure), null, "a colour moves nothing");
  assert.equal(C.refitText(el, { ...big, h: el.h + 1 }, measure), null, "a change that sets the size is left alone");
  assert.equal(C.refitText({ ...el, h: 400 }, { ...big, h: 400 }, measure), null, "room to spare is kept");
  const spread = (n) => ({ type: "background", color: "#ff0", transparency: 0, roundness: 0, spread: n });
  const wide = C.refitText(el, { ...el, effect: spread(10) }, measure);
  assert.deepEqual([wide.x, wide.y, wide.w, wide.h], [90, 90, 70, el.h + 20], "padding grows outwards, the lines stay");
  const back = C.refitText({ ...el, ...wide, effect: spread(10) }, { ...el, ...wide, effect: spread(0) }, measure);
  assert.deepEqual([back.x, back.y, back.w, back.h], [100, 100, 50, el.h], "and comes back");
  const turned = C.refitText({ ...el, rotation: 90 }, { ...big, rotation: 90 }, measure);
  const down = fit.h - el.h;
  assert.ok(Math.abs(turned.x + turned.w / 2 - (125 - down / 2)) < 1e-9, "a turned box grows along its own axis");
}

// ── every element kind draws finite numbers ──
{
  const els = [
    C.makeText("heading", 100, 100), { ...C.makeText("body", 0, 0), curve: 60 }, { ...C.makeText("body", 0, 0), listStyle: "bullet", text: "one\ntwo" },
    C.makeSticky(0, 0), C.makeShape("star5", 0, 0), C.makeShape("rounded", 0, 0),
    { ...C.makeLine(0, 0), endCap: "arrow", startCap: "dot" }, { ...C.makeLine(0, 0), lineType: "elbow", h: 100 }, { ...C.makeLine(0, 0), lineType: "curved" },
    C.makeInk([[0, 0], [10, 20], [30, 5]], 6, "#000"), C.makeInk([[5, 5]], 6, "#000", true),
    C.makeTable(3, 4, 0, 0, 400, 200), C.makeImage("data:image/png;base64,", 0, 0, 10, 10), C.makeVideo("asset:x", 0, 0, 10, 10, 3), C.makeFrame("circle", 0, 0),
  ];
  for (const el of els) { const ops = C.elementOps(el, { measure }); assert.ok(ops.length, el.kind); finite(ops, el.kind); }
  const arrow = C.elementOps({ ...C.makeLine(0, 0), endCap: "arrow" }, { measure });
  assert.equal(arrow.length, 2, "an arrow has a line and a head");
}

// ── frame clip: arbitrary path overrides the named shape, scaled to the frame box ──
{
  const f = C.makeFrameFromPath("M0,0 L10,0 L10,20 Z", 10, 20, 100, 100, 200);
  assert.equal(f.w, 200, "frame width is the given size");
  assert.equal(f.h, 400, "frame height follows the vw:vh aspect");
  const [g] = C.elementOps(f, {});
  assert.equal(g.t, "group");
  assert.equal(g.clip, scalePath("M0,0 L10,0 L10,20 Z", f.w / 10, f.h / 20), "clip is the path scaled to the frame box");
  const [named] = C.elementOps(C.makeFrame("circle", 0, 0, 100), {});
  assert.ok(named.clip && named.clip !== g.clip, "a named-shape frame still clips by its shape");
}

// ── shape drop shadow: carried through to the draw op (path and rect cases) ──
{
  const sh = { dx: 0, dy: 8, blur: 24, color: "#0f172a2e" };
  const [tri] = C.elementOps({ ...C.makeShape("triangle", 0, 0, 100), shadow: sh }, {});
  assert.equal(tri.t, "path");
  assert.deepEqual(tri.shadow, sh, "a path shape carries its shadow");
  const [card] = C.elementOps({ ...C.makeShape("rect", 0, 0, 100), cornerRadius: 12, shadow: sh }, {});
  assert.equal(card.t, "rect");
  assert.deepEqual(card.shadow, sh, "a rounded-rect shape carries its shadow");
  const [plain] = C.elementOps(C.makeShape("triangle", 0, 0, 100), {});
  assert.equal(plain.shadow, undefined, "no shadow when none is set");
}

// ── RTL list: bullet and indent gutter mirror to the right ──
{
  const base = C.makeText("body", 0, 0);
  const mk = (direction, text) => ({ ...base, text, listStyle: "bullet", direction, align: "left", w: 400, h: 200 });
  for (const [dir, text, side] of [["rtl", "مرحبا", "right"], ["ltr", "Hello", "left"]]) {
    const ops = C.elementOps(mk(dir, text), { measure }).filter((o) => o.t === "text");
    const marker = ops.find((o) => o.text === "•");
    const runs = ops.filter((o) => o !== marker);
    assert.ok(marker && runs.length, `${dir} list has a bullet and text`);
    const runMinX = Math.min(...runs.map((o) => o.x));
    const runMaxX = Math.max(...runs.map((o) => o.x + o.width));
    if (side === "right") assert.ok(marker.x >= runMaxX - 0.01, `RTL bullet sits right of the text (${marker.x} ≥ ${runMaxX})`);
    else assert.ok(marker.x + marker.width <= runMinX + 0.01, `LTR bullet sits left of the text (${marker.x + marker.width} ≤ ${runMinX})`);
  }
}

// ── text effects reach the ops ──
{
  const t = C.makeText("heading", 0, 0);
  const shadow = C.effectPaint({ type: "neon", intensity: 50 }, 40, "#f0f");
  assert.equal(shadow.shadows.length, 3);
  assert.equal(C.effectPaint({ type: "hollow", thickness: 50 }, 40, "#000").fill, undefined);
  const bg = C.elementOps({ ...t, effect: { type: "background", color: "#ff0", transparency: 0, roundness: 8, spread: 10 } }, { measure });
  assert.equal(bg[0].t, "rect");
}

// ── pictures ──
{
  const cover = C.placeImage(200, 100, { x: 0, y: 0, w: 100, h: 100, fit: "cover", ox: 0.5, oy: 0.5 });
  assert.deepEqual([cover.sx, cover.sw, cover.w], [50, 100, 100]);
  const crop = C.placeImage(200, 100, { x: 0, y: 0, w: 100, h: 50, fit: "fill", ox: 0, oy: 0, crop: { x: 0.25, y: 0, w: 0.5, h: 1 } });
  assert.deepEqual([crop.sx, crop.sw], [50, 100]);
}

// ── charts ──
{
  assert.deepEqual(C.niceTicks(0, 61), [0, 20, 40, 60, 80]);
  assert.ok(C.niceTicks(-12, 30)[0] < 0);
  assert.equal(C.formatValue(12_400), "12K"); assert.equal(C.formatValue(1_250_000), "1.3M"); assert.equal(C.formatValue(9_500), "9,500");
  for (const k of C.CHART_KINDS) {
    const el = C.makeChart(k.id, 300, 200, 600, 400);
    for (const v of [el, { ...el, series: [] }, { ...el, labels: [] }, { ...el, showValues: true, title: "T" },
      { ...el, series: el.series.map((s) => ({ ...s, values: s.values.map(() => 0) })) }, { ...el, series: el.series.map((s) => ({ ...s, values: [-5, 3, NaN, 9e9] })) }])
      finite(C.chartOps(v, measure), k.id);
  }
  const many = { ...C.makeChart("pie", 0, 0, 400, 400), labels: Array.from({ length: 12 }, (_, i) => `L${i}`), series: [{ name: "s", color: "#000", values: Array(12).fill(1) }] };
  const parts = C.chartParts(many);
  assert.equal(parts.length, 8); assert.equal(parts[7].label, "Other"); assert.equal(parts[7].value, 5);
}

// ── tables ──
{
  let t = C.makeTable(2, 2, 0, 0, 200, 100);
  const total = (a) => a.reduce((n, v) => n + v, 0);
  t = { ...t, ...C.insertLine(t, "col", 1) }; t = { ...t, ...C.insertLine(t, "row", 2) };
  assert.equal(t.cells.length, 3); assert.ok(t.cells.every((r) => r.length === 3));
  assert.ok(Math.abs(total(t.cols) - 1) < 1e-9 && Math.abs(total(t.rows) - 1) < 1e-9);
  t = { ...t, ...C.deleteLine(t, "col", 0) }; assert.equal(t.cells[0].length, 2);
  assert.deepEqual(C.parseGrid('a,"b, c"\n1,2'), [["a", "b, c"], ["1", "2"]]);
  assert.deepEqual(C.parseGrid("a\tb\n1\t2"), [["a", "b"], ["1", "2"]]);
}

// ── photo grids fill the box exactly ──
for (const g of C.PHOTO_GRIDS) {
  const f = C.makePhotoGrid(g.id, 10, 20, 300, 200, 0);
  assert.ok(Math.abs(f.reduce((n, e) => n + e.w * e.h, 0) - 60000) < 1e-6, g.id);
}

// ── animation ──
{
  const el = { ...C.makeText("heading", 100, 100), animation: "Rise" };
  const page = { ...C.makePage(), elements: [el, { ...C.makeShape("rect", 0, 0), animation: "Fade" }, C.makeShape("rect", 0, 0)], duration: 4 };
  assert.equal(C.motionAt(page, 0)(el).opacity, 0, "hidden at the start");
  assert.equal(C.motionAt(page, 3)(el), undefined, "at rest once it has arrived");
  assert.equal(C.motionAt(page, 0)(page.elements[2]), undefined, "an element with no animation is left alone");
  assert.ok(C.motionAt(page, 0.7)(page.elements[1]).opacity < 1, "the second one starts later");
  const out = { ...page, elements: [{ ...el, animateOn: "exit" }] };
  assert.equal(C.motionAt(out, 0, 4)(out.elements[0]), undefined);
  assert.equal(C.motionAt(out, 4, 4)(out.elements[0]).opacity, 0, "gone by the end");
  for (const name of ["Typewriter", "Ascend", "Shift", "Merge", "Block", "Burst", "Bounce", "Roll", "Skate", "Spread", "Rise", "Pan", "Fade", "Pop", "Wipe", "Blur", "Breathe", "Drift", "Tumble", "Neon", "Stomp", "Rotate", "Flicker", "Pulse", "Wiggle"]) {
    const p = { ...page, elements: [{ ...el, animation: name }] };
    for (const t of [0, 0.1, 0.35, 0.69, 5]) finite(C.pageOps(p, { width: 800, height: 600 }, { measure, motionOf: C.motionAt(p, t) }), name);
  }
  const doc = { ...C.makeDoc(), pages: [{ ...page, transition: "slide" }, C.makePage(), { ...C.makePage(), hidden: true }] };
  const plan = C.planPages(doc);
  assert.equal(plan.length, 2); assert.equal(C.plannedSeconds(plan), 9);
  for (const tr of C.TRANSITIONS) finite(C.transitionOps(tr.id, [], [], 0.4, doc), tr.id);
  assert.equal(C.frameOps(plan, doc, 4.1, { measure }).length, 2, "both pages show during a transition");
  const v = C.makeDoc("video"); assert.equal(C.plannedSeconds(C.planPages(v)), 5);
}

// ── ink ──
{
  const line = C.simplify(Array.from({ length: 50 }, (_, i) => [i, 0]), 0.5);
  assert.equal(line.length, 2, "a straight drag needs two points");
}

// ── designs from outside ──
{
  assert.equal(C.sanitizeDoc(null), null); assert.equal(C.sanitizeDoc({ pages: [] }), null);
  const d = C.sanitizeDoc({ width: "x", height: 500, pages: [{ background: "url(https://evil/x)", elements: [
    { kind: "text", id: "a", text: 5, fontSize: "big", link: "javascript:alert(1)" }, { kind: "script" }, { kind: "constructor" },
    { kind: "image", id: "a", src: "javascript:1", w: 1e99 }, { kind: "table", cells: [[{ text: "x" }], []] }, { kind: "shape", x: NaN }] }] });
  assert.equal(d.width, 1920); assert.equal(d.height, 500);
  const els = d.pages[0].elements;
  assert.equal(els.length, 4); assert.equal(d.pages[0].background, "#cccccc");
  assert.equal(els[0].link, undefined); assert.equal(typeof els[0].text, "string"); assert.equal(typeof els[0].fontSize, "number");
  assert.equal(els[1].src, ""); assert.notEqual(els[0].id, els[1].id); assert.equal(els[3].x, 0);
  finite(C.pageOps(d.pages[0], d, { measure }), "sanitised");
  const doc = C.makeDoc(); doc.pages[0].elements = [C.makeChart("pie", 0, 0, 100, 100), C.makeTable(2, 2, 0, 0, 10, 10), C.makeText("body", 0, 0)];
  const partial = C.sanitizeDoc({ width: 9, height: 9, pages: [{ elements: ["shadow", "nonsense"].map((type) => ({ kind: "text", effect: { type, blur: 9 } })) }] });
  assert.deepEqual(partial.pages[0].elements.map((e) => e.effect), [{ ...C.TEXT_EFFECTS.shadow, blur: 9 }, { type: "none" }], "a partial effect is completed, an unknown one dropped");
  const back = C.sanitizeDoc(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(JSON.parse(JSON.stringify(back)), JSON.parse(JSON.stringify(doc)), "a good design is not altered");
}

console.log("scene: all checks passed");
