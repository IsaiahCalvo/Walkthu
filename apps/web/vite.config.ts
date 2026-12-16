import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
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
  publicEnvDefine["process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY"] ??= '""';
  publicEnvDefine["process.env.NODE_ENV"] = JSON.stringify(
    mode === "development" ? "development" : "production",
  );
  // The account menu's footer, "Walkthru <version> · Build <sha>", as
  // Survey's (KAL-907 round 5): package.json's version and the short commit.
  publicEnvDefine["process.env.NEXT_PUBLIC_APP_VERSION"] = JSON.stringify(appVersion());
  publicEnvDefine["process.env.NEXT_PUBLIC_BUILD_STAMP"] = JSON.stringify(buildStamp());

  return {
    root: webRoot,
    envPrefix: ["VITE_", "NEXT_PUBLIC_"],
    plugins: [
      walkthruServerActionsPlugin({ srcRoot }),
      react(),
      {
        name: "walkthru-pages-static-assets",
        apply: "build",
        closeBundle() {
          const outDir = path.join(webRoot, "dist");
          const routesPath = path.join(outDir, "_routes.json");
          const routes = JSON.parse(readFileSync(routesPath, "utf8")) as {
            include: string[];
            exclude: string[];
          };
          // Exclude files this deploy actually ships so ordinary page loads
          // stay on Pages' free static path. Old hashes still hit the 404 check.
          const assets = readdirSync(path.join(outDir, "assets")).sort();
          const room = 100 - routes.include.length - routes.exclude.length;
          routes.exclude.push(...assets.map((file) => `/assets/${file}`)
            .filter((route) => route.length <= 100).slice(0, room));
          writeFileSync(routesPath, JSON.stringify(routes, null, 2) + "\n");
        },
      },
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
          mobilePlanEditor: path.join(webRoot, "mobile-plan-editor.html"),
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

function appVersion(): string {
  try {
    return (JSON.parse(readFileSync(path.join(webRoot, "package.json"), "utf8")) as { version?: string }).version ?? "";
  } catch {
    return "";
  }
}

/** The short commit this bundle came from: git, else the CI's own name for it. */
function buildStamp(): string {
  try {
    return execSync("git rev-parse --short HEAD", { cwd: webRoot, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    const sha = (process.env.CF_PAGES_COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || "").trim();
    return /^[0-9a-f]{7,40}$/i.test(sha) ? sha.slice(0, 7) : "unknown";
  }
}
