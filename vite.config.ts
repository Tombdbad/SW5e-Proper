import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path, { dirname } from "path";
import { fileURLToPath } from "url";
import glsl from "vite-plugin-glsl";
import { optimizeDistPlugin } from "./tools/optimizeDist.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default defineConfig({
  plugins: [
    react(),
    glsl(), // Add GLSL shader support
    optimizeDistPlugin(), // meshopt for the models, .br/.gz for every file, the service worker's build id
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "client", "src"),
      "@shared": path.resolve(__dirname, "shared"),
      "immer": "immer" //Added alias for immer
    },
  },
  root: path.resolve(__dirname, "client"),
  build: {
    outDir: path.resolve(__dirname, "dist/public"),
    emptyOutDir: true,
    // The rules data (shared/data/sw5e) and the 3D map are bundled whole, so the chunks are large by design; the renderer and
    // three.js have chunks of their own, so that a new build of the game's code leaves them cached on the phone. (The rules data is
    // not forced into one chunk: its datasets are loaded one at a time by shared/data/index.ts)
    // (2026-12-09: 3500, was 3000. The shared chunk ("characterCalculation": the rules logic and data) was 2.98 MB; splitting shared/logic/index.ts into
    // files moved some code between chunks, so it is 3.00 MB. The sum of all the chunks did not change: 12,487 kB before and after)
    chunkSizeWarningLimit: 3500,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          const p = id.split("\\").join("/");
          // React, and Vite's helper for loading a chunk, in a small chunk of their own (2026-11-28): left out, Rollup put React in
          // "three" and the helper in "babylon" (the chunks that used them first), so the home page loaded and parsed both 3D
          // engines, 3.6 MB of script, before it showed anything
          if (p.includes("vite/preload-helper") || p.includes("commonjsHelpers") || /\/node_modules\/(react|react-dom|scheduler|use-sync-external-store|zustand)\//.test(p)) return "react";
          if (p.includes("/node_modules/@babylonjs/")) return "babylon";
          if (/\/node_modules\/(three|three-stdlib|@react-three)\//.test(p)) return "three";
          return undefined;
        },
      },
      onwarn(warning, warn) {
        // three-stdlib ships a lottie loader that uses eval; the game never loads it
        if (warning.code === "EVAL" && /node_modules[\/]three-stdlib/.test(warning.id ?? "")) return;
        warn(warning);
      },
    },
  },
  // Add support for large models and audio files
  assetsInclude: ["**/*.gltf", "**/*.glb", "**/*.mp3", "**/*.ogg", "**/*.wav"],
});