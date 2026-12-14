import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// base relativa: el build funciona servido desde la raíz o desde un subdirectorio (GitHub Pages).
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      // MapLibre en su propio archivo: cambia poco y queda en caché entre actualizaciones.
      output: { manualChunks: { maplibre: ["maplibre-gl"] } },
    },
  },
  test: { environment: "node" },
});
