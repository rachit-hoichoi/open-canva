import { useMemo } from "react";
import { registerFont } from "@open-canva/render";
import { useEditor } from "@/store/editor";
import { putAsset } from "./assets";

/** Fonts loaded in index.html. Keep the two lists in sync. */
export const FONTS = [
  "Inter", "Playfair Display", "Lora", "Montserrat", "Oswald", "Poppins",
  "Bebas Neue", "Pacifico", "Caveat", "Space Grotesk", "DM Serif Display",
  "Archivo Black", "Lobster", "Anton", "Abril Fatface", "JetBrains Mono",
  "Roboto", "Open Sans", "Raleway", "Nunito", "Work Sans", "Manrope", "Outfit",
  "Merriweather", "Libre Baskerville", "Cormorant Garamond", "Fraunces", "Bitter",
  "Cinzel", "Righteous", "Dancing Script", "Great Vibes", "Permanent Marker",
  "Shadows Into Light", "Hind Siliguri", "Tiro Devanagari Hindi",
];

/** Heading and body fonts that sit well together. */
export const PAIRS: [head: string, body: string][] = [
  ["Playfair Display", "Inter"], ["Archivo Black", "Space Grotesk"], ["DM Serif Display", "Lora"],
  ["Anton", "Poppins"], ["Lobster", "Montserrat"], ["Abril Fatface", "Inter"],
  ["Fraunces", "Work Sans"], ["Bebas Neue", "Open Sans"], ["Cinzel", "Cormorant Garamond"],
  ["Libre Baskerville", "Nunito"], ["Righteous", "Outfit"], ["Great Vibes", "Raleway"],
];

export const FONT_FILES = ".ttf,.otf,.woff,.woff2";

/** The person's own fonts first, then the ones that come with the app. */
export function useFonts() {
  const own = useEditor((s) => s.fonts);
  return useMemo(() => ({ own: own.map((f) => f.family), all: [...own.map((f) => f.family), ...FONTS] }), [own]);
}

/** Adds font files; returns the families that can now be used. */
export async function addFonts(files: Iterable<File>): Promise<string[]> {
  const added: string[] = [], problems: string[] = [];
  for (const file of files) {
    const family = file.name.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N} ]+/gu, " ").trim() || "My font";
    if (FONTS.includes(family) || useEditor.getState().fonts.some((f) => f.family === family)) { added.push(family); continue; }
    try {
      await registerFont(family, file);
      const src = await putAsset(file);
      // without a database the font still works, but only until the page is closed
      useEditor.setState((s) => ({ fonts: [{ family, assetId: src.replace(/^asset:/, "") }, ...s.fonts] }));
      added.push(family);
    } catch { problems.push(file.name); }
  }
  if (problems.length) useEditor.getState().set({ notice: `${problems.join(", ")} could not be read as a font.` });
  return added;
}
