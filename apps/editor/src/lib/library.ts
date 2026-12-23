import { registerFont } from "@open-canva/render";
import { useEditor } from "@/store/editor";
import { db } from "./assets";

/**
 * Uploads, brand kits, fonts, sounds and folders belong to the person rather
 * than to one design, so they are kept beside the designs. They used to last
 * only until the page was reloaded.
 */
const KEPT = ["uploads", "brandKits", "brand", "fonts", "audioAssets", "folders", "recents", "dark"] as const;
type Kept = (typeof KEPT)[number];

export async function openLibrary() {
  const s = useEditor.getState();
  const found: Partial<Record<Kept, unknown>> = {};
  try {
    await Promise.all(KEPT.map(async (k) => { const v = await db.get("values", k); if (v) found[k] = v; }));
  } catch { return; } // no database: the library lasts for this visit only

  const { fonts = [] } = found as { fonts?: { family: string; assetId: string }[] };
  await Promise.all(fonts.map(async (f) => {
    const file = await db.get<Blob>("files", f.assetId).catch(() => undefined);
    if (file) await registerFont(f.family, file).catch(() => {});
  }));
  s.set(found as never);
  if (found.dark) document.documentElement.classList.add("dark");

  const waiting = new Map<Kept, ReturnType<typeof setTimeout>>();
  useEditor.subscribe((now, was) => {
    for (const k of KEPT) {
      if (now[k] === was[k]) continue;
      clearTimeout(waiting.get(k));
      waiting.set(k, setTimeout(() => {
        db.put("values", k, useEditor.getState()[k]).catch((e: Error) => useEditor.getState().set({ notice: e.message }));
      }, 300));
    }
  });
}
