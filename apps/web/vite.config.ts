import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { walkthruServerActionsPlugin } from "./vite-plugin-server-actions.mjs";

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.join(webRoot, "src");

export default defineConfig(({ mode }) => {
  const loadedEnv = loadEnv(mode, webRoot, ["VITE_", "NEXT_PUBLIC_"]);
  const publicEnvDefine: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...loadedEnv, ...process.env })) {
    if (key.startsWith("NEXT_PUBLIC_") && typeof value === "string") {
      publicEnvDefine[`process.env.${key}`] = JSON.stringify(value);
    }
  }
  publicEnvDefine["process.env.NODE_ENV"] = JSON.stringify(
    mode === "development" ? "development" : "production",
  );

  return {
    root: webRoot,
    envPrefix: ["VITE_", "NEXT_PUBLIC_"],
    plugins: [
      walkthruServerActionsPlugin({ srcRoot }),
      react(),
    ],
    define: {
      ...publicEnvDefine,
    },
    resolve: {
      alias: {
        "@": srcRoot,
        "next/navigation": path.join(srcRoot, "lib/web-runtime/navigation.tsx"),
        "next/link": path.join(srcRoot, "lib/web-runtime/link.tsx"),
        "next/dynamic": path.join(srcRoot, "lib/web-runtime/dynamic.tsx"),
        "next/headers": path.join(srcRoot, "lib/web-runtime/headers.ts"),
        "next/server": path.join(srcRoot, "lib/web-runtime/server.ts"),
        "next/cache": path.join(srcRoot, "lib/web-runtime/cache.ts"),
        next: path.join(srcRoot, "lib/web-runtime/types.ts"),
        "server-only": path.join(srcRoot, "test/server-only.ts"),
      },
    },
    server: {
      port: 3000,
      strictPort: false,
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      sourcemap: false,
      manifest: true,
      rollupOptions: {
        input: {
          app: path.join(webRoot, "index.html"),
          mobilePlanPreview: path.join(webRoot, "mobile-plan-preview.html"),
        },
        output: {
          manualChunks(id) {
            if (id.includes("node_modules/@embedpdf/")) return "vendor-embedpdf";
            if (id.includes("node_modules/pdfjs-dist/") || id.includes("node_modules/react-pdf/")) {
              return "vendor-pdfjs";
            }
            if (id.includes("node_modules/pdf-lib/")) return "vendor-pdflib";
            if (id.includes("node_modules/@tiptap/") || id.includes("node_modules/prosemirror")) {
              return "vendor-editor";
            }
            if (id.includes("node_modules/exceljs/")) return "vendor-exceljs";
            if (id.includes("node_modules/@supabase/")) return "vendor-supabase";
            return undefined;
          },
        },
      },
    },
  };
});
