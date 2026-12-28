import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..");

const SECURITY_HEADERS_MAP = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Permissions-Policy":
    "camera=(self), microphone=(self), geolocation=(self), accelerometer=(self), gyroscope=(self), magnetometer=(self), payment=(), usb=()",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-6LNwciwDyBEUPxeVN+nVQzombkP8heSzM8TkB9DCA2A=' https://challenges.cloudflare.com https://accounts.google.com/gsi/client https://apis.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' blob: data: https://cvamwtpsuvxvjdnotbeg.supabase.co wss://cvamwtpsuvxvjdnotbeg.supabase.co https://*.r2.cloudflarestorage.com https://graph.microsoft.com https://*.sharepoint.com https://*.1drv.com https://*.livefilestore.com https://*.microsoftpersonalcontent.com https://api.onedrive.com https://challenges.cloudflare.com https://accounts.google.com/gsi/ https://www.googleapis.com; frame-src 'self' blob: https://challenges.cloudflare.com https://www.youtube.com https://www.youtube-nocookie.com https://accounts.google.com/gsi/ https://docs.google.com https://drive.google.com; worker-src 'self' blob:; form-action 'self' https://cvamwtpsuvxvjdnotbeg.supabase.co https://accounts.google.com https://login.microsoftonline.com https://checkout.stripe.com https://billing.stripe.com; frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
};

const { "X-Frame-Options": frameOptions, ...TEAMS_HEADERS } = SECURITY_HEADERS_MAP;
TEAMS_HEADERS["Content-Security-Policy"] = TEAMS_HEADERS["Content-Security-Policy"].replace(
  "frame-ancestors 'none'",
  "frame-ancestors https://teams.microsoft.com https://*.teams.microsoft.com https://*.skype.com",
);

export function createBuildOutputConfig() {
  return {
    version: 3,
    routes: [
      {
        src: "^/teams/?$",
        headers: TEAMS_HEADERS,
        dest: "/index.html",
      },
      {
        src: "/(.*)",
        headers: SECURITY_HEADERS_MAP,
        continue: true,
      },
      {
        src: "^/guest/?$",
        headers: { "Referrer-Policy": "no-referrer" },
        continue: true,
      },
      {
        src: "^/(?:api(?:/.*)?|\\.well-known/oauth-protected-resource/(?:api/)?mcp)$",
        dest: "/api/router",
      },
      {
        src: "^/auth/callback$",
        dest: "/api/router",
      },
      {
        src: "^/manifest\\.webmanifest$",
        dest: "/api/router",
      },
      {
        src: "^/storage/v1/object/sign/walkthrough-assets/.*$",
        dest: "/api/router",
      },
      {
        // The Signature card's phone link: Survey's page takes the drawing,
        // in the database both apps share (phoneSign.js).
        src: "^/sign/([0-9a-fA-F-]{36})/?$",
        status: 307,
        headers: { Location: "https://survey.kalvoe.com/sign/$1", "Referrer-Policy": "no-referrer" },
      },
      {
        // The desktop app's worker: a new build must be seen at once.
        src: "^/desktop-sw\\.js$",
        headers: { "Cache-Control": "no-cache" },
        continue: true,
      },
      {
        handle: "filesystem",
      },
      {
        src: "^/((?!assets(?:/|$)|.*\\..*).*)$",
        dest: "/index.html",
      },
    ],
  };
}

export async function buildVercelOutput(options = {}) {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const webRoot = path.join(repoRoot, "apps", "web");
  const webSrcRoot = path.join(webRoot, "src");
  const webDistDir = path.join(webRoot, "dist");
  const outputDir = options.outputDir ?? path.join(repoRoot, ".vercel", "output");
  const staticDir = path.join(outputDir, "static");
  const funcDir = path.join(outputDir, "functions", "api", "router.func");

  if (!options.skipWebBuild) {
    const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
    execFileSync(npmBin, ["run", "build"], {
      cwd: repoRoot,
      stdio: "inherit",
    });
  }

  rmSync(outputDir, { recursive: true, force: true });
  mkdirSync(staticDir, { recursive: true });
  mkdirSync(funcDir, { recursive: true });

  cpSync(webDistDir, staticDir, { recursive: true });

  await esbuild.build({
    entryPoints: [path.join(webSrcRoot, "server", "vercel-handler.ts")],
    outfile: path.join(funcDir, "index.mjs"),
    bundle: true,
    platform: "node",
    target: "node22",
    format: "esm",
    tsconfig: path.join(webRoot, "tsconfig.json"),
    alias: {
      next: path.join(webSrcRoot, "lib/web-runtime/types.ts"),
      "next/navigation": path.join(webSrcRoot, "lib/web-runtime/navigation.tsx"),
      "next/link": path.join(webSrcRoot, "lib/web-runtime/link.tsx"),
      "next/dynamic": path.join(webSrcRoot, "lib/web-runtime/dynamic.tsx"),
      "next/headers": path.join(webSrcRoot, "lib/web-runtime/headers.ts"),
      "next/server": path.join(webSrcRoot, "lib/web-runtime/server.ts"),
      "next/cache": path.join(webSrcRoot, "lib/web-runtime/cache.ts"),
      "server-only": path.join(webSrcRoot, "test/server-only.ts"),
    },
    banner: {
      js: 'import { createRequire as __walkthruCreateRequire } from "node:module"; const require = __walkthruCreateRequire(import.meta.url);',
    },
    // Browser only: it unlocks a PDF with the PDF engine and its .wasm file.
    // Survey's form-field code names it, but no /api route calls that part.
    external: ["@/lib/pdf-export/plain-pdf"],
    logLevel: options.silent ? "silent" : "info",
  });

  writeFileSync(
    path.join(funcDir, "package.json"),
    `${JSON.stringify({ type: "module" }, null, 2)}\n`,
    "utf8",
  );

  writeFileSync(
    path.join(funcDir, ".vc-config.json"),
    `${JSON.stringify(
      {
        runtime: "nodejs22.x",
        handler: "index.mjs",
        launcherType: "Nodejs",
        shouldAddHelpers: false,
        supportsResponseStreaming: true,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  writeFileSync(
    path.join(outputDir, "config.json"),
    `${JSON.stringify(createBuildOutputConfig(), null, 2)}\n`,
    "utf8",
  );

  return {
    outputDir,
    staticDir,
    funcDir,
    handlerPath: path.join(funcDir, "index.mjs"),
  };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const skipWebBuild = process.argv.includes("--skip-web-build");
  await buildVercelOutput({ skipWebBuild });
}
