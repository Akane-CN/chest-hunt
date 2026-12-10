import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Relative base so the build runs from any path (GitHub Pages, a sub-folder, a file host).
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { target: "es2022", assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
});
