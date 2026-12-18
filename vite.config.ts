import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Builds the React app and the Worker in one pass. */
export default defineConfig({
  plugins: [react(), cloudflare()],
  optimizeDeps: { exclude: ["webmusic-engine"] },
  // The page CSP blocks data: scripts, so the worklet stays a file.
  build: { assetsInlineLimit: (file: string) => (file.endsWith("processor.js") ? false : undefined) },
});
