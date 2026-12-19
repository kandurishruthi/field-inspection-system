import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [react(), VitePWA({
    registerType: "autoUpdate",
    includeAssets: ["favicon.svg"],
    manifest: {
      name: "FieldOps Inspection",
      short_name: "FieldOps",
      description: "Offline-first field inspection management",
      theme_color: "#102a43",
      background_color: "#f4f7fb",
      display: "standalone",
      start_url: "/",
      icons: []
    },
    workbox: { navigateFallback: "/index.html", globPatterns: ["**/*.{js,css,html,svg,png,ico}"] }
  })],
  server: { port: 5173 }
});
