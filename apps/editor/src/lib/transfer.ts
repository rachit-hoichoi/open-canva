import { sanitizeDoc, uid, type DesignDoc } from "@open-canva/core";
import { blobToDataUrl, exportDesign, importPptx, loadBlob, triggerDownload } from "@open-canva/render";
import { useEditor } from "@/store/editor";
import { saveCurrent, unpackPictures } from "@/lib/persistence";

/**
 * Put a design on the canvas, ready to edit. The one it replaces is saved on
 * the way out: autosave waits for a pause, and would never see its last edits.
 */
export function show(doc: DesignDoc) {
  const s = useEditor.getState();
  void saveCurrent();
  s.setDoc(doc);
  s.ensureTimeline();
  s.set({ view: "editor" });
  s.requestFit();
}

export function copyOf(doc: DesignDoc): DesignDoc {
  const now = Date.now();
  return { ...structuredClone(doc), id: uid("d"), title: `${doc.title} (copy)`, createdAt: now, updatedAt: now };
}

/** The design as one file that opens anywhere: stored files go in as data URLs. */
export async function exportJson() {
  const { doc } = useEditor.getState();
  let text = JSON.stringify(doc, null, 2);
  for (const ref of new Set(text.match(/asset:[\w-]+/g))) {
    const blob = await loadBlob(ref).catch(() => null);
    if (blob) text = text.replaceAll(`"${ref}"`, JSON.stringify(await blobToDataUrl(blob)));
  }
  triggerDownload(new Blob([text], { type: "application/json" }), `${doc.title || "design"}.json`);
}

function pick(accept: string): Promise<File | null> {
  return new Promise((done) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => done(input.files?.[0] ?? null);
    input.oncancel = () => done(null);
    input.click();
  });
}

export async function importJson() {
  const file = await pick("application/json,.json");
  if (!file) return;
  try {
    const doc = sanitizeDoc(JSON.parse(await file.text()));
    if (!doc) throw new Error();
    show(await unpackPictures(doc));
  } catch {
    useEditor.getState().set({ notice: "That file is not an Open Canva design." });
  }
}

export async function openPptx(file: File) {
  const { set } = useEditor.getState();
  try {
    const { doc, notes } = await importPptx(file, file.name.replace(/\.pptx$/i, ""));
    show(await unpackPictures(doc));
    if (notes.length) set({ notice: notes.join(" ") });
  } catch {
    set({ notice: "That PowerPoint file could not be read." });
  }
}

export async function importPowerPoint() {
  const file = await pick(".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation");
  if (file) await openPptx(file);
}

/** Print the design itself, as a PDF in a hidden frame, rather than the editor around it. */
export async function printDesign() {
  const s = useEditor.getState();
  try {
    const { blob } = await exportDesign(s, "pdf", { scale: 2 });
    const url = URL.createObjectURL(blob), frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0";
    frame.src = url;
    frame.onload = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      // the print dialog reads from the frame for as long as it is open
      window.addEventListener("focus", () => setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 1000), { once: true });
    };
    document.body.append(frame);
  } catch (e) {
    s.set({ notice: `The design could not be printed: ${(e as Error).message}` });
  }
}
