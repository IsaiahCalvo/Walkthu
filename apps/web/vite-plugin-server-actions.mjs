import path from "node:path";

const SERVER_ACTION_DIRECTIVE_RE = /^\s*["']use server["']\s*;?/;
const EXPORT_FN_RE = /^export\s+(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm;

function toModuleId(filePath, srcRoot) {
  const rel = path.relative(srcRoot, filePath).replace(/\\/g, "/");
  return rel.replace(/\.(ts|tsx|js|jsx|mjs)$/, "");
}

async function nodeReqToWebRequest(req, origin) {
  const url = new URL(req.url || "/", origin).toString();
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else if (typeof value === "string") {
      headers.set(key, value);
    }
  }
  const method = (req.method || "GET").toUpperCase();
  let body;
  if (method !== "GET" && method !== "HEAD") {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }
    body = Buffer.concat(chunks);
  }
  return new Request(url, { method, headers, body });
}

async function sendWebResponse(res, webRes) {
  res.statusCode = webRes.status;
  const setCookies =
    typeof webRes.headers.getSetCookie === "function"
      ? webRes.headers.getSetCookie()
      : [];
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    res.setHeader(key, value);
  });
  if (setCookies.length > 0) {
    res.setHeader("set-cookie", setCookies);
  }
  if (!webRes.body) {
    res.end();
    return;
  }
  const arrayBuf = await webRes.arrayBuffer();
  res.end(Buffer.from(arrayBuf));
}

export function walkthruServerActionsPlugin({ srcRoot }) {
  const normalizedSrcRoot = path.resolve(srcRoot);

  return {
    name: "walkthru-server-actions",
    enforce: "pre",

    transform(code, id, options) {
      // Only rewrite browser bundles; SSR/server/Vitest runs keep real implementations.
      if (options?.ssr) return null;
      const cleanId = id.split("?")[0];
      if (!cleanId.startsWith(normalizedSrcRoot)) return null;
      if (!SERVER_ACTION_DIRECTIVE_RE.test(code)) return null;

      const moduleId = toModuleId(cleanId, normalizedSrcRoot);
      const exportNames = [];
      let match;
      EXPORT_FN_RE.lastIndex = 0;
      while ((match = EXPORT_FN_RE.exec(code)) !== null) {
        exportNames.push(match[1]);
      }

      const lines = [
        'import { invokeServerAction } from "@/lib/web-runtime/action-client";',
        ...exportNames.map(
          (name) =>
            `export async function ${name}(...args) { return invokeServerAction(${JSON.stringify(moduleId)}, ${JSON.stringify(name)}, args); }`,
        ),
      ];

      return {
        code: lines.join("\n"),
        map: null,
      };
    },

    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqUrl = req.url || "/";
        const pathname = reqUrl.split("?")[0];
        if (
          !pathname.startsWith("/api/") &&
          pathname !== "/auth/callback" &&
          pathname !== "/manifest.webmanifest" &&
          !pathname.startsWith("/storage/v1/object/sign/walkthrough-assets/")
        ) {
          return next();
        }

        try {
          const mod = await server.ssrLoadModule("/src/server/api-router.ts");
          const host = req.headers.host || "localhost:5173";
          const webReq = await nodeReqToWebRequest(req, `http://${host}`);
          const webRes = await mod.handleServerRequest(webReq);
          if (!webRes) return next();
          await sendWebResponse(res, webRes);
        } catch (error) {
          server.ssrFixStacktrace(error);
          console.error("[vite-api-middleware]", error);
          res.statusCode = 500;
          res.setHeader("content-type", "application/json; charset=utf-8");
          res.end(
            JSON.stringify({
              error: error instanceof Error ? error.message : "Server error",
            }),
          );
        }
      });
    },
  };
}
