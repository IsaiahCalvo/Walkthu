// The phone app's plan page (KAL-953 step 2): phone-plan.html, built on its
// own into dist-phone-plan/ for scripts/pack-phone-plan.mjs to pack into the
// phone app. It loads from file:// (base "./"), reaches no server (the
// shims and the guard in scripts/vite-phone-plan-guard.mjs), and carries
// Survey's page engine with its own pdf.js 6.4 and assets.
import { oneDismissRulesPlugin } from "./scripts/vite-one-dismiss-rules.mjs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { surveyPdfjsPlugins, surveyPdfjsPolyfillPlugin } from "./scripts/vite-survey-pdfjs.mjs";
import {
  phonePlanClassicScriptPlugin,
  phonePlanGuardPlugin,
  phonePlanShimPlugin,
} from "./scripts/vite-phone-plan-guard.mjs";

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.join(webRoot, "src");

function buildStamp(): string {
  try {
    return execSync("git rev-parse --short HEAD", { cwd: webRoot, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "unknown";
  }
}

export default defineConfig({
  root: webRoot,
  base: "./",
  // The web app's public/ files are for the hosted site; the page needs none.
  publicDir: false,
  envPrefix: ["VITE_PHONE_PLAN_"],
  worker: { plugins: () => [surveyPdfjsPolyfillPlugin(webRoot)] },
  plugins: [
    phonePlanShimPlugin({ srcRoot }),
    phonePlanGuardPlugin({ srcRoot }),
    oneDismissRulesPlugin(webRoot),
    react(),
    ...surveyPdfjsPlugins(webRoot),
    phonePlanClassicScriptPlugin(),
  ],
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    // Only Survey's page-thumbnail worker reads import.meta.url, and the
    // engine never starts that worker on a phone.
    "import.meta.url": "undefined",
    // The page follows the phone's own release channel, which native sets
    // before the page's code runs (EnginePlanView injectedJavaScriptBeforeContentLoaded).
    "process.env.NEXT_PUBLIC_RELEASE_CHANNEL": "globalThis.__WALKTHRU_RELEASE_CHANNEL__",
    // No other build-time setting reaches the page (no keys, no server address).
    "process.env": "{}",
    "import.meta.env.VITE_PHONE_PLAN_BUILD": JSON.stringify(buildStamp()),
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
    },
  },
  build: {
    outDir: "dist-phone-plan",
    emptyOutDir: true,
    sourcemap: false,
    // iOS 15 Safari and Chrome 87 system WebViews (Survey's phone floor).
    target: ["es2020", "chrome87", "safari15"],
    // Everything is a local file; no chunk is worth an extra file read.
    assetsInlineLimit: 0,
    modulePreload: false,
    rollupOptions: {
      input: { phonePlan: path.join(webRoot, "phone-plan.html") },
      // One classic script: a WebView may refuse module scripts from file://.
      output: { format: "iife" },
    },
  },
});
