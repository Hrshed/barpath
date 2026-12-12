import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};
const base = process.env.BASE_PATH || "/";
export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "prompt",
      includeAssets: [
        "icon.svg",
        "apple-touch-icon.png",
        "license.txt",
        "NOTICE.txt",
        "third-party-licenses.txt",
        "rule.md",
      ],
      manifest: {
        name: "Barpath · Training journal",
        short_name: "Barpath",
        description:
          "Offline workout planner, training journal, and barbell velocity tool",
        theme_color: "#151c19",
        background_color: "#f4f4ed",
        display: "standalone",
        orientation: "portrait",
        start_url: base,
        scope: base,
        icons: [
          { src: `${base}icon-192.png`, sizes: "192x192", type: "image/png" },
          {
            src: `${base}icon-512.png`,
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      injectManifest: {
        maximumFileSizeToCacheInBytes: 40 * 1024 * 1024,
        globPatterns: ["**/*.{js,css,html,svg,png,wasm,json,txt}"],
        globIgnores: [
          "**/LICENSE*",
          "**/source/**",
          "**/rust-third-party-licenses.txt",
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: { manualChunks: { charts: ["chart.js"], math: ["ml-matrix"] } },
    },
  },
  server: { headers },
  preview: { headers },
  worker: { format: "es" },
});
