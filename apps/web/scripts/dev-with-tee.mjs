#!/usr/bin/env node
// Plan 02-08 FIX 2 — Tee `next dev` stdout/stderr to <repoRoot>/Logs/dev-server.log.
//
// Why: the Ctrl+Shift+L capture endpoint copies this file into a timestamped
// terminal log dump alongside the browser console + network JSON. Without the
// tee, the API route has nothing to copy.
//
// Cross-platform: spawns `npx next dev` with `shell: true` on Windows so the
// `.cmd` shim resolves; forwards SIGINT/SIGTERM so Ctrl+C still works.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function findRepoRoot(start) {
  let dir = start;
  for (let i = 0; i < 8; i++) {
    const pkg = path.join(dir, "package.json");
    try {
      const raw = fs.readFileSync(pkg, "utf8");
      const json = JSON.parse(raw);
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
  // Fallback: __dirname is apps/web/scripts; repo root is two levels up.
  return path.resolve(__dirname, "../../..");
}

const repoRoot = findRepoRoot(__dirname);
const logsDir = path.join(repoRoot, "Logs");
fs.mkdirSync(logsDir, { recursive: true });

const logFile = path.join(logsDir, "dev-server.log");
// Truncate fresh on every run so old sessions don't accumulate.
const logStream = fs.createWriteStream(logFile, { flags: "w" });

const isWin = process.platform === "win32";
const child = spawn("npx", ["next", "dev"], {
  stdio: ["inherit", "pipe", "pipe"],
  shell: isWin,
  env: process.env,
});

child.stdout?.on("data", (chunk) => {
  process.stdout.write(chunk);
  logStream.write(chunk);
});

child.stderr?.on("data", (chunk) => {
  process.stderr.write(chunk);
  logStream.write(chunk);
});

const forward = (sig) => {
  try {
    child.kill(sig);
  } catch {
    // ignore
  }
};
process.on("SIGINT", () => forward("SIGINT"));
process.on("SIGTERM", () => forward("SIGTERM"));

child.on("exit", (code, signal) => {
  try {
    logStream.end();
  } catch {
    // ignore
  }
  if (signal) {
    process.exit(0);
  } else {
    process.exit(code ?? 0);
  }
});
