import { defineConfig } from "vite";

/**
 * Phase 1 spike: keep the TV diagnostic bundle small and ES2015-friendly.
 * Legacy targets are validated against Chromium 53–90 in the compatibility matrix.
 */
export default defineConfig({
  base: "./",
  build: {
    target: "es2015",
    cssTarget: "chrome53",
    sourcemap: true,
    minify: "esbuild",
    rollupOptions: {
      output: {
        manualChunks: undefined,
      },
    },
  },
  server: {
    port: 5173,
    host: "127.0.0.1",
  },
  preview: {
    port: 4173,
    host: "127.0.0.1",
  },
});
