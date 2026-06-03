import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import type { NextRequest } from "next/server";
import { devRouteGuard } from "@/lib/dev/dev-route-guard";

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
  diagnostics?: unknown;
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

// Plan 02-11 FIX 2 — per-press subfolder retention.
//
// Each Ctrl+Shift+L press writes a new <repoRoot>/Logs/<timestamp>/ folder.
// Without bounds, that grows forever. We keep the 20 newest per-press folders
// and recursively delete the rest. Pruning is best-effort: any failure is
// logged and swallowed so the route still returns ok:true to the client.
//
// SAFETY:
// - Only DIRECTORIES whose name matches the per-press timestamp regex are
//   considered. dev-server.log (a file) and pre-Plan-02-09 orphan top-level
//   files (e.g. 2026-04-27T15-47-46-169-console.json) are ignored — those
//   are skipped both by .isDirectory() and by the suffix-strict regex.
// - Sort lexicographic-descending; ISO-8601 timestamps sort correctly under
//   plain string comparison so this matches "newest first" by wall-clock.
const PER_PRESS_DIR_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(-\d{3})?$/;
const KEEP_NEWEST = 20;
const MAX_SAVE_LOGS_BODY_BYTES = 1_000_000;

async function prunePerPressFolders(logsRoot: string): Promise<number> {
  const entries = await fs.readdir(logsRoot, { withFileTypes: true });
  const candidates = entries
    .filter((e) => e.isDirectory() && PER_PRESS_DIR_RE.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)); // newest first
  const toDelete = candidates.slice(KEEP_NEWEST);
  let pruned = 0;
  for (const name of toDelete) {
    try {
      await fs.rm(path.join(logsRoot, name), {
        recursive: true,
        force: true,
      });
      pruned++;
    } catch (err) {
      console.warn(
        `[save-logs] failed to prune ${name}:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }
  return pruned;
}

export async function POST(req: NextRequest): Promise<Response> {
  const guardResponse = devRouteGuard(req);
  if (guardResponse) return guardResponse;

  let body: SaveLogsPayload;
  try {
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (
      Number.isFinite(contentLength) &&
      contentLength > MAX_SAVE_LOGS_BODY_BYTES
    ) {
      return new Response("body too large", { status: 413 });
    }

    const rawBody = await req.text();
    if (rawBody.length > MAX_SAVE_LOGS_BODY_BYTES) {
      return new Response("body too large", { status: 413 });
    }

    body = JSON.parse(rawBody) as SaveLogsPayload;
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
          diagnostics: body.diagnostics ?? null,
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

    // Plan 02-11 FIX 2 — prune oldest per-press folders, keep KEEP_NEWEST.
    // Wrapped in try/catch so route still returns ok:true if cleanup fails.
    let pruned = 0;
    try {
      pruned = await prunePerPressFolders(logsRoot);
    } catch (err) {
      console.warn(
        "[save-logs] prune step failed:",
        err instanceof Error ? err.message : String(err),
      );
    }

    return Response.json({
      ok: true,
      dir: slug,
      files: [consoleFile, networkFile, terminalFile, metaFile],
      pruned,
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
