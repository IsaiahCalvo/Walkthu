import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import {
  buildVercelOutput,
  createBuildOutputConfig,
  REPO_ROOT,
} from "./build-vercel.mjs";

test("vercel.json delegates builds to npm run build:vercel without static outputDirectory override", () => {
  const vercelJson = JSON.parse(
    readFileSync(path.join(REPO_ROOT, "vercel.json"), "utf8"),
  );
  assert.equal(vercelJson.buildCommand, "npm run build:vercel");
  assert.equal(vercelJson.framework, null);
  assert.equal(vercelJson.outputDirectory, undefined);
  assert.equal(vercelJson.rewrites, undefined);
});

test("guest paths override the default referrer policy before filesystem routing", () => {
  for (const pathname of ["/guest", "/guest/"]) {
    const routes = createBuildOutputConfig().routes;
    const headers = routes.slice(0, routes.findIndex((route) => route.handle === "filesystem"))
      .filter((route) => route.headers && new RegExp(route.src).test(pathname))
      .reduce((result, route) => ({ ...result, ...route.headers }), {});
    assert.equal(headers["Referrer-Policy"], "no-referrer");
  }
});

test("Build Output API v3 config routes server paths to /api/router before filesystem and SPA fallback", () => {
  const config = createBuildOutputConfig();
  assert.equal(config.version, 3);

  const fsIndex = config.routes.findIndex((r) => r.handle === "filesystem");
  assert.ok(fsIndex > 0, "expected filesystem phase after server route rewrites");

  const apiRoutes = config.routes
    .slice(0, fsIndex)
    .filter((r) => r.dest === "/api/router")
    .map((r) => new RegExp(r.src));

  for (const serverPath of [
    "/api/_page-data/auth-state",
    "/api/_page-data/bootstrap",
    "/api/_actions/app%2Fauth%2Factions/signInAction",
    "/api/workspace",
    "/.well-known/oauth-protected-resource/api/mcp",
    "/.well-known/oauth-protected-resource/mcp",
    "/auth/callback",
    "/manifest.webmanifest",
    "/storage/v1/object/sign/walkthrough-assets/org/plan.pdf",
  ]) {
    assert.ok(
      apiRoutes.some((re) => re.test(serverPath)),
      `expected ${serverPath} to route to /api/router`,
    );
  }

  for (const spaOrAssetPath of [
    "/",
    "/auth",
    "/try",
    "/walkthroughs/123",
    "/assets/index-abc123.js",
  ]) {
    assert.ok(
      !apiRoutes.some((re) => re.test(spaOrAssetPath)),
      `expected ${spaOrAssetPath} NOT to route to /api/router`,
    );
  }

  const spaFallback = config.routes[fsIndex + 1];
  assert.equal(spaFallback.dest, "/index.html");
  const spaRe = new RegExp(spaFallback.src);
  assert.equal(spaRe.test("/auth"), true);
  assert.equal(spaRe.test("/try"), true);
  assert.equal(spaRe.test("/walkthroughs/123"), true);
  assert.equal(spaRe.test("/assets/missing.js"), false);
  assert.equal(spaRe.test("/favicon.ico"), false);
});

test("buildVercelOutput produces a runnable Build Output API v3 bundle serving /api/* routes", async () => {
  const tmpOut = mkdtempSync(path.join(os.tmpdir(), "walkthru-vercel-out-"));
  try {
    const webDistIndex = path.join(REPO_ROOT, "apps", "web", "dist", "index.html");
    const result = await buildVercelOutput({
      outputDir: tmpOut,
      skipWebBuild: existsSync(webDistIndex),
      silent: true,
    });

    assert.ok(existsSync(path.join(result.staticDir, "index.html")));
    assert.ok(existsSync(result.handlerPath));

    const vcConfig = JSON.parse(
      readFileSync(path.join(result.funcDir, ".vc-config.json"), "utf8"),
    );
    assert.equal(vcConfig.runtime, "nodejs22.x");
    assert.equal(vcConfig.handler, "index.mjs");
    assert.equal(vcConfig.launcherType, "Nodejs");
    assert.equal(vcConfig.shouldAddHelpers, false);

    const mod = await import(pathToFileURL(result.handlerPath).href);
    assert.equal(typeof mod.default, "function");

    const server = http.createServer(mod.default);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    try {
      const base = `http://127.0.0.1:${port}`;
      const authState = await fetch(`${base}/api/_page-data/auth-state`);
      assert.equal(authState.status, 200);
      assert.equal(authState.headers.get("x-frame-options"), "DENY");
      const authJson = await authState.json();
      assert.ok(Array.isArray(authJson.oauthProviders));

      const bootstrap = await fetch(`${base}/api/_page-data/bootstrap`);
      assert.equal(bootstrap.status, 200);
      const bootJson = await bootstrap.json();
      assert.equal(typeof bootJson.releaseChannel, "string");

      const actionRes = await fetch(
        `${base}/api/_actions/app%2Fauth%2Factions/signInAction`,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: "email=&password=",
        },
      );
      assert.equal(actionRes.status, 200);
      const actionJson = await actionRes.json();
      assert.equal(actionJson.ok, true);
      assert.match(actionJson.__redirect, /^\/auth\?error=/);
    } finally {
      await new Promise((resolve) => server.close(() => resolve()));
    }
  } finally {
    rmSync(tmpOut, { recursive: true, force: true });
  }
});

test("a signature's phone link opens Survey's signing page before the app", () => {
  const { routes } = createBuildOutputConfig();
  const at = routes.findIndex((route) => route.status === 307);
  assert.ok(at < routes.findIndex((route) => route.handle === "filesystem"));
  const token = "00000000-0000-4000-8000-000000000001";
  assert.equal(
    `/sign/${token}`.replace(new RegExp(routes[at].src), routes[at].headers.Location),
    `https://survey.kalvoe.com/sign/${token}`,
  );
  assert.doesNotMatch("/sign/other", new RegExp(routes[at].src));
});

test("only Teams routes can be embedded", () => {
  const routes = createBuildOutputConfig().routes;
  for (const pathname of ["/teams", "/teams/", "/teams/setup", "/teams-copy", "/"]) {
    const route = routes.find((route) => route.headers && new RegExp(route.src).test(pathname));
    const teams = pathname === "/teams" || pathname === "/teams/";
    assert.equal(route.headers["X-Frame-Options"], teams ? undefined : "DENY");
    assert.match(route.headers["Content-Security-Policy"], teams
      ? /frame-ancestors https:\/\/teams\.microsoft\.com https:\/\/\*\.teams\.microsoft\.com https:\/\/\*\.skype\.com/
      : /frame-ancestors 'none'/);
  }
});

test("a new build of the desktop app's worker is seen at once", () => {
  const routes = createBuildOutputConfig().routes;
  const at = routes.findIndex((route) => new RegExp(route.src ?? "^$").test("/desktop-sw.js") && route.headers?.["Cache-Control"]);
  assert.equal(routes[at].headers["Cache-Control"], "no-cache");
  assert.equal(routes[at].continue, true);
  assert.ok(at < routes.findIndex((route) => route.handle === "filesystem"));
});
