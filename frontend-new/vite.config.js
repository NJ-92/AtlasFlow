import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    // In dev, proxy API calls to the backend so the browser sees a single origin
    // (no CORS juggling while developing).
    proxy: {
      "/api": { target: process.env.VITE_API_TARGET || "http://backend:8000", changeOrigin: true },
      "/delta-sharing": { target: process.env.VITE_API_TARGET || "http://backend:8000", changeOrigin: true },
      "/scim": { target: process.env.VITE_API_TARGET || "http://backend:8000", changeOrigin: true },
    },
  },
  build: { outDir: "dist", sourcemap: false },
});
