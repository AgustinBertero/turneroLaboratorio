import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  root: path.resolve("web"),
  publicDir: path.resolve("web/public"),
  resolve: {
    alias: {
      "@shared": path.resolve("src/shared"),
    },
  },
  build: {
    outDir: path.resolve("web/dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        turnero: path.resolve("web/turnero/index.html"),
        llamador: path.resolve("web/llamador/index.html"),
        sala: path.resolve("web/sala/index.html"),
        admin: path.resolve("web/admin/index.html"),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
});
