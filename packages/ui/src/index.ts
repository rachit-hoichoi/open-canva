/**
 * @open-canva/ui — presentational components.
 *
 * `components/` is the general kit; `editor/` holds the few primitives built
 * for this editor's chrome. Neither knows about the document model.
 */
export { Menu, MenuSurface, type MenuEntry } from "./editor/Menu.tsx";
export { Popover } from "./editor/Popover.tsx";
export { ColorField, SWATCHES } from "./editor/ColorField.tsx";
