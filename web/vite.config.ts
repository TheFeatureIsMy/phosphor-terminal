import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

const apiTarget = process.env.VITE_API_TARGET || "http://127.0.0.1:8000";

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    tailwindcss(),
    ...(command === "build"
      ? [
          {
            name: "strip-dev-previews",
            enforce: "pre" as const,
            resolveId(id: string) {
              if (id === "@/pages/Previews/DesignPreviews" || id.endsWith("/pages/Previews/DesignPreviews")) {
                return "\0virtual:empty-previews";
              }
              return null;
            },
            load(id: string) {
              if (id === "\0virtual:empty-previews") {
                return "export default function DesignPreviews() { return null; }";
              }
              return null;
            },
          },
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          "query-vendor": ["@tanstack/react-query"],
          "motion-vendor": ["motion", "gsap"],
          "charts-vendor": ["lightweight-charts"],
          "flow-vendor": ["@xyflow/react", "dagre"],
          "icons-vendor": ["lucide-react", "@hugeicons/react", "@hugeicons/core-free-icons"],
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
      },
      "/auth": {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
      },
      "/auth": {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
}));
