import type { DesignDoc } from "@open-canva/core";

/**
 * Persistence boundary.
 *
 * The editor talks to this interface and nothing else, so where designs live
 * is a deployment decision rather than something baked into the UI. The
 * browser build ships `LocalDesignStore`; a server build can supply an HTTP
 * implementation of the same four methods without the editor changing.
 */

export interface DesignSummary {
  id: string;
  title: string;
  preset: string;
  width: number;
  height: number;
  video: boolean;
  pages: number;
  updatedAt: number;
  /** data: URL of a small preview, when the store has one */
  thumbnail?: string;
}

export interface DesignStore {
  list(): Promise<DesignSummary[]>;
  load(id: string): Promise<DesignDoc | null>;
  save(doc: DesignDoc, thumbnail?: string): Promise<void>;
  remove(id: string): Promise<void>;
}

export class StoreError extends Error {
  /**
   * Fields are declared and assigned rather than using TypeScript parameter
   * properties: Node's strip-only type removal cannot transform those, and
   * these modules are loaded directly by the headless tests.
   */
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "StoreError";
    this.cause = cause;
  }
}

export const summarise = (doc: DesignDoc, thumbnail?: string): DesignSummary => ({
  id: doc.id,
  title: doc.title,
  preset: doc.preset,
  width: doc.width,
  height: doc.height,
  video: doc.video,
  pages: doc.pages.length,
  updatedAt: doc.updatedAt,
  thumbnail,
});

/**
 * localStorage-backed store: one key per design plus an index.
 *
 * Designs are kept under separate keys so the index stays small and listing
 * does not deserialise every document. Quota exhaustion is reported as a
 * StoreError rather than thrown as a bare DOMException, because a full disk is
 * an expected condition here, not a bug.
 */
export class LocalDesignStore implements DesignStore {
  private readonly prefix: string;

  constructor(prefix = "open-canva") {
    this.prefix = prefix;
  }

  private get indexKey() { return `${this.prefix}:index`; }
  private docKey(id: string) { return `${this.prefix}:doc:${id}`; }

  private readIndex(): DesignSummary[] {
    try {
      const raw = localStorage.getItem(this.indexKey);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as DesignSummary[]) : [];
    } catch {
      // A corrupt index must not make every design unreachable: the documents
      // themselves are stored separately and survive this.
      return [];
    }
  }

  private writeIndex(items: DesignSummary[]) {
    localStorage.setItem(this.indexKey, JSON.stringify(items));
  }

  async list(): Promise<DesignSummary[]> {
    return this.readIndex().sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async load(id: string): Promise<DesignDoc | null> {
    const raw = localStorage.getItem(this.docKey(id));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as DesignDoc;
    } catch (e) {
      throw new StoreError(`Design ${id} is corrupt and could not be read.`, e);
    }
  }

  async save(doc: DesignDoc, thumbnail?: string): Promise<void> {
    try {
      localStorage.setItem(this.docKey(doc.id), JSON.stringify(doc));
    } catch (e) {
      throw new StoreError(
        "Could not save: browser storage is full. Export the design, or delete older ones.",
        e,
      );
    }
    const index = this.readIndex().filter((d) => d.id !== doc.id);
    index.unshift(summarise(doc, thumbnail));
    try {
      this.writeIndex(index);
    } catch {
      // The document itself is already written; an index that cannot grow is
      // recoverable, so drop the thumbnails and retry once before failing.
      this.writeIndex(index.map(({ thumbnail: _t, ...rest }) => rest));
    }
  }

  async remove(id: string): Promise<void> {
    localStorage.removeItem(this.docKey(id));
    this.writeIndex(this.readIndex().filter((d) => d.id !== id));
  }
}

/**
 * HTTP store, for a deployment that keeps designs on a server.
 *
 * Shipped unused by the browser build: it exists so the editor's dependency on
 * `DesignStore` is demonstrably satisfiable by something other than
 * localStorage, which is what keeps the boundary honest.
 */
export class HttpDesignStore implements DesignStore {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(baseUrl: string, fetchFn: typeof fetch = fetch) {
    this.baseUrl = baseUrl;
    this.fetchFn = fetchFn;
  }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.fetchFn(`${this.baseUrl}${path}`, {
      ...init,
      headers: { "content-type": "application/json", ...init?.headers },
    });
    if (!res.ok) throw new StoreError(`${init?.method ?? "GET"} ${path} failed: ${res.status}`);
    return (await res.json()) as T;
  }

  list() { return this.json<DesignSummary[]>("/designs"); }

  async load(id: string) {
    const res = await this.fetchFn(`${this.baseUrl}/designs/${id}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new StoreError(`Could not load design ${id}: ${res.status}`);
    return (await res.json()) as DesignDoc;
  }

  async save(doc: DesignDoc, thumbnail?: string) {
    await this.json<unknown>(`/designs/${doc.id}`, {
      method: "PUT",
      body: JSON.stringify({ doc, thumbnail }),
    });
  }

  async remove(id: string) {
    await this.json<unknown>(`/designs/${id}`, { method: "DELETE" });
  }
}

export { BrowserDb, IndexedDesignStore, moveDesigns } from "./idb.ts";
