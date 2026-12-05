import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const pkg = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": pkg("./src"),
      // Workspace packages are consumed as TypeScript source: Vite compiles
      // them with the app, so there is no build step to keep in sync and
      // changes in a package hot-reload here.
      "@open-canva/core": pkg("../../packages/core/src/index.ts"),
      "@open-canva/render": pkg("../../packages/render/src/index.ts"),
      "@open-canva/ui": pkg("../../packages/ui/src/index.ts"),
      "@open-canva/api": pkg("../../packages/api/src/index.ts"),
      "@open-canva/tokens/theme.css": pkg("../../packages/tokens/src/theme.css"),
    },
  },
  server: { port: 5273 },
  build: {
    // Source maps make the shipped bundle debuggable without shipping source.
    // jsPDF is already split out by the dynamic import() in the PDF path, so
    // it stays out of the entry chunk without manual chunking.
    sourcemap: true,
  },
});
