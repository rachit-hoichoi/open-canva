/**
 * Tests for the persistence boundary.
 *
 *   node --experimental-strip-types src/store.test.mjs
 *
 * localStorage is stubbed, so this runs headlessly. The point is the
 * behaviour a real browser makes awkward to provoke: a corrupt index, and a
 * quota-exhausted save.
 */
import assert from "node:assert/strict";

/** Minimal localStorage, with an optional byte budget to force quota errors. */
function stubStorage(budget = Infinity) {
  const map = new Map();
  const size = () => [...map].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      const next = size() - (map.get(k)?.length ?? 0) - (map.has(k) ? k.length : 0) + k.length + v.length;
      if (next > budget) {
        const e = new Error("QuotaExceededError");
        e.name = "QuotaExceededError";
        throw e;
      }
      map.set(k, v);
    },
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

const doc = (over = {}) => ({
  id: "d1", title: "Test", width: 1920, height: 1080, preset: "Presentation (16:9)",
  video: false, pages: [{ id: "p1", background: "#fff", elements: [] }],
  createdAt: 1, updatedAt: 2, ...over,
});

const load = async () => {
  globalThis.localStorage = stubStorage();
  const mod = await import(`./index.ts?${Math.random()}`);
  return mod;
};

// ── round trip ───────────────────────────────────────────────
{
  const { LocalDesignStore } = await load();
  const s = new LocalDesignStore();
  assert.deepEqual(await s.list(), [], "a fresh store is empty");
  assert.equal(await s.load("nope"), null, "an unknown id is null, not a throw");

  await s.save(doc());
  const back = await s.load("d1");
  assert.equal(back.title, "Test");
  assert.deepEqual(back, doc(), "a saved design round-trips byte for byte");

  const list = await s.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].pages, 1, "the summary carries a page count, not the pages");
  assert.ok(!("elements" in list[0]), "listing must not deserialise page contents");
}

// ── update in place, newest first ────────────────────────────
{
  const { LocalDesignStore } = await load();
  const s = new LocalDesignStore();
  await s.save(doc({ id: "a", title: "A", updatedAt: 10 }));
  await s.save(doc({ id: "b", title: "B", updatedAt: 20 }));
  await s.save(doc({ id: "a", title: "A2", updatedAt: 30 }));

  const list = await s.list();
  assert.equal(list.length, 2, "re-saving updates rather than appending");
  assert.deepEqual(list.map((d) => d.id), ["a", "b"], "newest first");
  assert.equal(list[0].title, "A2", "the summary reflects the latest save");
}

// ── delete ───────────────────────────────────────────────────
{
  const { LocalDesignStore } = await load();
  const s = new LocalDesignStore();
  await s.save(doc({ id: "x" }));
  await s.remove("x");
  assert.equal(await s.load("x"), null);
  assert.deepEqual(await s.list(), [], "delete clears the index entry too");
  await s.remove("x"); // idempotent
}

// ── a corrupt index must not hide the documents ──────────────
{
  const { LocalDesignStore } = await load();
  const s = new LocalDesignStore();
  await s.save(doc({ id: "keep" }));
  localStorage.setItem("open-canva:index", "{not json");

  assert.deepEqual(await s.list(), [], "a corrupt index lists nothing rather than throwing");
  const survived = await s.load("keep");
  assert.equal(survived.id, "keep", "the design itself survives a corrupt index");
}

// ── a corrupt document reports which one ─────────────────────
{
  const { LocalDesignStore, StoreError } = await load();
  const s = new LocalDesignStore();
  localStorage.setItem("open-canva:doc:bad", "{{{");
  await assert.rejects(() => s.load("bad"), (e) => e instanceof StoreError && /bad/.test(e.message));
}

// ── quota exhaustion is a typed, actionable error ────────────
{
  globalThis.localStorage = stubStorage(200);
  const { LocalDesignStore, StoreError } = await import(`./index.ts?${Math.random()}`);
  const s = new LocalDesignStore();
  await assert.rejects(
    () => s.save(doc({ pages: Array.from({ length: 50 }, (_, i) => ({ id: `p${i}`, background: "#fff", elements: [] })) })),
    (e) => e instanceof StoreError && /full/i.test(e.message),
    "a full disk is reported as a StoreError the UI can show, not a raw DOMException",
  );
}

// ── prefix isolation ─────────────────────────────────────────
{
  const { LocalDesignStore } = await load();
  const a = new LocalDesignStore("app-a");
  const b = new LocalDesignStore("app-b");
  await a.save(doc({ id: "shared" }));
  assert.equal(await b.load("shared"), null, "stores with different prefixes do not see each other");
}

// ── HttpDesignStore speaks the same contract ─────────────────
{
  const { HttpDesignStore, StoreError } = await load();
  const calls = [];
  const fake = async (url, init) => {
    calls.push({ url, method: init?.method ?? "GET" });
    if (url.endsWith("/designs")) return { ok: true, status: 200, json: async () => [] };
    if (url.endsWith("/designs/missing")) return { ok: false, status: 404 };
    if (url.endsWith("/designs/boom")) return { ok: false, status: 500 };
    return { ok: true, status: 200, json: async () => doc() };
  };
  const s = new HttpDesignStore("https://example.test/api", fake);

  assert.deepEqual(await s.list(), []);
  assert.equal(await s.load("missing"), null, "404 is an absent design, not an error");
  await assert.rejects(() => s.load("boom"), (e) => e instanceof StoreError, "500 is an error");

  await s.save(doc());
  await s.remove("d1");
  assert.deepEqual(
    calls.slice(-2).map((c) => c.method),
    ["PUT", "DELETE"],
    "save and remove use the right verbs",
  );
}

/* ------------------------------------------------- moving to a new store */
{
  const { StoreError, moveDesigns } = await import("./index.ts");
  const memory = (docs = []) => {
    const m = new Map(docs.map((d) => [d.id, d]));
    return {
      m,
      list: async () => [...m.values()].map(({ id, updatedAt }) => ({ id, updatedAt })),
      load: async (id) => { if (m.get(id)?.broken) throw new StoreError("unreadable"); return m.get(id) ?? null; },
      save: async (d) => { m.set(d.id, d); },
      remove: async (id) => { m.delete(id); },
    };
  };
  const old = memory([{ id: "a", updatedAt: 5 }, { id: "b", updatedAt: 1 }, { id: "c", updatedAt: 1, broken: true }]);
  const now = memory([{ id: "b", updatedAt: 9 }]);
  assert.equal(await moveDesigns(old, now), 1);
  assert.equal(now.m.get("a").updatedAt, 5, "a design is copied across");
  assert.equal(now.m.get("b").updatedAt, 9, "a newer copy is never overwritten by an older one");
  assert.deepEqual([...old.m.keys()], ["c"], "an unreadable design stays where it was");

  const full = memory();
  full.save = async () => { throw new StoreError("full"); };
  const kept = memory([{ id: "a", updatedAt: 5 }]);
  await assert.rejects(() => moveDesigns(kept, full));
  assert.ok(kept.m.has("a"), "a failed copy never deletes the original");
}

console.log("api: all assertions passed");
