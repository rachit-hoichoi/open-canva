/**
 * Store assertions: history and group/lock-aware selection actions.
 *
 *   node --experimental-strip-types src/store/editor.test.mjs
 *
 * The store is plain zustand, so it runs headlessly against the real module.
 */
import assert from "node:assert/strict";
import { useEditor } from "./editor.ts";

const S = () => useEditor.getState();
const el = (id, extra = {}) => ({ id, kind: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1, ...extra });
const g = (id, childIds) => ({ id, kind: "group", x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1, childIds });
const load = (elements) =>
  useEditor.setState({ doc: { ...S().doc, pages: [{ ...S().doc.pages[0], elements }] }, pageIndex: 0, selection: [], past: [], future: [] });
const ids = () => S().page().elements.map((e) => e.id);

// commit() before the first change makes a gesture undoable (Stage, sliders, text editor)
{
  load([el("a", { x: 100 })]);
  S().commit();
  S().updateElement("a", { x: 150 }, true);
  S().updateElement("a", { x: 200 }, true);
  S().undo();
  assert.equal(S().page().elements[0].x, 100, "one undo reverts the whole drag");
}

// a press that changed nothing is no undo step
{
  load([el("a", { x: 100 })]);
  S().updateElement("a", { x: 150 });
  S().commit();
  S().commit();
  assert.equal(S().past.length, 2, "idle commits do not pile up");
  S().undo();
  assert.equal(S().page().elements[0].x, 100, "undo steps over them to the last real change");
  S().redo();
  assert.equal(S().page().elements[0].x, 150, "and redo brings it back");
}

// deleting a group takes its members; locked elements stay
{
  load([el("a"), el("b"), el("c", { locked: true }), g("g", ["a", "b"])]);
  S().select(["g", "c"]);
  S().removeSelected();
  assert.deepEqual(ids(), ["c"], "group + members gone, locked element kept");

  load([el("a", { locked: true })]);
  S().select(["a"]);
  S().removeSelected();
  assert.equal(S().past.length, 0, "nothing deletable: no history entry");
}

// duplicating a group copies the members and points the copy at them
{
  load([el("a"), el("b"), g("g", ["a", "b"])]);
  S().select(["g"]);
  S().duplicateSelected();
  const els = S().page().elements;
  assert.equal(els.length, 6, "group and both members copied");
  const copy = els.find((e) => e.id === S().selection[0]);
  assert.equal(S().selection.length, 1, "the selection is the group copy, as before");
  assert.equal(copy.kind, "group");
  assert.ok(copy.childIds.every((id) => !["a", "b"].includes(id) && els.some((e) => e.id === id)), "copy references the copies");
}

// layer order, align and property edits on a group act on its members
{
  load([el("a"), el("x"), el("b"), g("g", ["a", "b"])]);
  S().select(["g"]);
  S().bringToFront();
  assert.equal(ids()[0], "x", "the members moved in front of x");

  load([el("a", { x: 100, y: 100 }), el("b", { x: 300, y: 100 }), g("g", ["a", "b"])]);
  S().select(["g"]);
  S().alignSelection("left");
  const [a, b] = S().page().elements;
  assert.deepEqual([a.x, b.x], [0, 200], "the group aligns as one body, spacing kept");

  load([el("r", { x: 100, y: 100, w: 100, h: 100, rotation: 45 }), el("l", { x: 500, locked: true })]);
  S().select(["r", "l"]);
  S().alignSelection("left");
  const [r, l] = S().page().elements;
  assert.ok(Math.abs(r.x - (Math.SQRT2 * 50 - 50)) < 1e-9, "a rotated element aligns by its visible bounds");
  assert.equal(l.x, 500, "locked elements do not move");

  load([el("a"), el("b"), g("g", ["a", "b"])]);
  S().select(["g"]);
  S().updateSelected({ opacity: 0.5 });
  assert.ok(S().page().elements.every((e) => e.opacity === 0.5), "a property edit reaches the members");
}

console.log("editor store: all assertions passed");
