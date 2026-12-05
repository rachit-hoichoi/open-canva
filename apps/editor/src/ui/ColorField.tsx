import { ColorField as Base } from "@open-canva/ui";
import { useEditor } from "@/store/editor";

/**
 * The editor's colour picker: the presentational control from @open-canva/ui,
 * wired to this app's brand kit. Keeping the connection here is what lets the
 * ui package stay free of store knowledge.
 */
export function ColorField(props: { value: string; onChange: (c: string) => void; label: string }) {
  const brandColors = useEditor((s) => s.brand.colors);
  return <Base {...props} brandColors={brandColors} />;
}
