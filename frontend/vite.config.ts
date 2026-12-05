import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** Vite build and dev-server settings for the frontend. */
export default defineConfig({
  plugins: [react()],
  server: { open: true },
  optimizeDeps: { exclude: ["webmusic-engine"] },
  // worker.ts's CSP blocks data: scripts, so the worklet stays a file
  build: { assetsInlineLimit: (file: string) => (file.endsWith("processor.js") ? false : undefined) },
});
