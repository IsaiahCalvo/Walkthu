import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { walkthruServerActionsPlugin } from "./vite-plugin-server-actions.mjs";
import { reactPdfLegacyPlugin, surveyPdfjsPlugins, surveyPdfjsPolyfillPlugin, surveyPdfjsRoot } from "./scripts/vite-survey-pdfjs.mjs";

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.join(webRoot, "src");
// Two pdf.js copies (KAL-953): react-pdf's 5.4 (its own dependency, and the
// `pdfjs-dist-v5` alias for its worker) and the app's 6.4 for Survey's page
// engine. Each gets its own chunk, so the Stable viewer never loads 6.4.
const nodeRequire = createRequire(import.meta.url);
// Module ids use forward slashes on every system.
const idDir = (dir: string) => `${dir.split(path.sep).join("/")}/`;
const reactPdfRoot = path.dirname(nodeRequire.resolve("react-pdf/package.json", { paths: [webRoot] }));
const reactPdfDir = idDir(reactPdfRoot);
const pdfjs6Dir = idDir(surveyPdfjsRoot(webRoot));
const pdfjs5Dir = idDir(path.dirname(nodeRequire.resolve("pdfjs-dist/package.json", { paths: [reactPdfRoot] })));
const pdfjs5AliasDir = idDir(path.dirname(nodeRequire.resolve("pdfjs-dist-v5/package.json", { paths: [webRoot] })));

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

  // Where this build writes (--outDir included).
  let pagesOutDir = path.join(webRoot, "dist");

  return {
    root: webRoot,
    envPrefix: ["VITE_", "NEXT_PUBLIC_"],
    // Survey's page-thumbnail worker is its own bundle; Vite runs no app
    // plugins there, so it needs the Promise.withResolvers polyfill itself.
    worker: { plugins: () => [surveyPdfjsPolyfillPlugin(webRoot)] },
    plugins: [
      walkthruServerActionsPlugin({ srcRoot }),
      react(),
      ...surveyPdfjsPlugins(webRoot),
      reactPdfLegacyPlugin(webRoot),
      {
        name: "walkthru-pages-static-assets",
        apply: "build",
        configResolved(config) {
          pagesOutDir = path.resolve(config.root, config.build.outDir);
        },
        closeBundle() {
          const outDir = pagesOutDir;
          // A build that failed has no files: let its own error show, not this one.
          if (!existsSync(path.join(outDir, "assets"))) return;
          // Only the dev-only EmbedPDF prototype reads this 4.5 MB file; the site never does.
          rmSync(path.join(outDir, "embedpdf"), { recursive: true, force: true });
          const routesPath = path.join(outDir, "_routes.json");
          const routes = JSON.parse(readFileSync(routesPath, "utf8")) as {
            include: string[];
            exclude: string[];
          };
          // Exclude files this deploy actually ships so ordinary page loads
          // stay on Pages' free static path. Old hashes still hit the 404 check.
          // A folder (pdf.js 6.4's assets/pdfjs-<version>/) is excluded whole.
          const assets = readdirSync(path.join(outDir, "assets"), { withFileTypes: true })
            .map((entry) => (entry.isDirectory() ? `${entry.name}/*` : entry.name))
            .sort();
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
            const file = id.split("?")[0];
            if (file.startsWith(reactPdfDir) || file.startsWith(pdfjs5Dir) || file.startsWith(pdfjs5AliasDir)) {
              return "vendor-pdfjs";
            }
            if (file.startsWith(pdfjs6Dir)) return "vendor-pdfjs6";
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
