import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import type { NextRequest } from "next/server";

// Plan 02-08 FIX 2 — Ctrl+Shift+L log capture endpoint.
//
// Receives the DevLogger's console + network buffers, copies the running
// dev-server.log produced by `apps/web/scripts/dev-with-tee.mjs`, and dumps
// three timestamped files into <repoRoot>/Logs/.
//
// Hard-disabled in production: returns 403.

type SaveLogsPayload = {
  console?: unknown;
  network?: unknown;
  userAgent?: string;
  href?: string;
  capturedAt?: string;
};

async function findRepoRoot(start: string): Promise<string> {
  let dir = start;
  // Walk up at most 8 levels (more than enough for a 2-level workspace).
  for (let i = 0; i < 8; i++) {
    const pkg = path.join(dir, "package.json");
    try {
      const raw = await fs.readFile(pkg, "utf8");
      const json = JSON.parse(raw) as { name?: string; workspaces?: unknown };
      if (json.name === "walkthrough" && Array.isArray(json.workspaces)) {
        return dir;
      }
    } catch {
      // ignore — keep walking
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  // Fallback: apps/web is two levels deep beneath repo root.
  return path.resolve(start, "../..");
}

function timestampSlug(): string {
  // 2026-04-27T15:22:09.417Z → 2026-04-27T15-22-09-417
  // Plan 02-09 FIX 3 — slug now names a subfolder, not a file prefix. Same
  // Windows-safe shape (no ':') so the directory is git-/cmd-/explorer-safe.
  return new Date()
    .toISOString()
    .replace(/[:.]/g, "-")
    .replace(/Z$/, "");
}

export async function POST(req: NextRequest): Promise<Response> {
  if (process.env.NODE_ENV === "production") {
    return new Response("disabled in production", { status: 403 });
  }

  let body: SaveLogsPayload;
  try {
    body = (await req.json()) as SaveLogsPayload;
  } catch {
    return new Response("invalid JSON body", { status: 400 });
  }

  try {
    const repoRoot = await findRepoRoot(process.cwd());
    const logsRoot = path.join(repoRoot, "Logs");
    // Plan 02-09 FIX 3 — per-press subfolder. Each Ctrl+Shift+L press writes
    // its own self-contained directory under Logs/ so test runs are easy to
    // share as a single folder. dev-server.log continues to live at the top
    // level of Logs/ (truncated each `npm run dev` by dev-with-tee.mjs).
    const slug = timestampSlug();
    const logsDir = path.join(logsRoot, slug);
    await fs.mkdir(logsDir, { recursive: true });

    const consoleFile = "console.json";
    const networkFile = "network.json";
    const terminalFile = "terminal.log";
    const metaFile = "meta.json";

    await fs.writeFile(
      path.join(logsDir, consoleFile),
      JSON.stringify(body.console ?? [], null, 2),
      "utf8",
    );

    await fs.writeFile(
      path.join(logsDir, networkFile),
      JSON.stringify(body.network ?? [], null, 2),
      "utf8",
    );

    await fs.writeFile(
      path.join(logsDir, metaFile),
      JSON.stringify(
        {
          userAgent: body.userAgent,
          locationHref: body.href,
          capturedAt: body.capturedAt,
        },
        null,
        2,
      ),
      "utf8",
    );

    let terminalContents: string;
    try {
      terminalContents = await fs.readFile(
        path.join(logsRoot, "dev-server.log"),
        "utf8",
      );
    } catch {
      terminalContents =
        "(dev-server.log not found — start dev with the tee'd script: npm --workspace=@walkthrough/web run dev)\n";
    }
    await fs.writeFile(
      path.join(logsDir, terminalFile),
      terminalContents,
      "utf8",
    );

    return Response.json({
      ok: true,
      dir: slug,
      files: [consoleFile, networkFile, terminalFile, metaFile],
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
