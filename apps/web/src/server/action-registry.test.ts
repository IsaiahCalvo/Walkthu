import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SERVER_ACTION_MODULES } from "./action-registry";

// The browser build turns every file that starts with "use server" into calls
// to /api/_actions/<module>/<export> (vite-plugin-server-actions.mjs). The
// server only answers modules listed in SERVER_ACTION_MODULES, so a file the
// list misses fails in production with "Unknown action module" even though
// its own tests pass. Share > Invite by email broke this way.

const SRC_ROOT = path.resolve(__dirname, "..");
// Same check the Vite plugin uses: the directive must open the file.
const SERVER_ACTION_DIRECTIVE_RE = /^\s*["']use server["']\s*;?/;
const EXPORT_FN_RE = /^export\s+(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "vendor") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

const serverActionFiles = sourceFiles(SRC_ROOT)
  .map((file) => ({ file, code: readFileSync(file, "utf8") }))
  .filter(({ code }) => SERVER_ACTION_DIRECTIVE_RE.test(code))
  .map(({ file, code }) => ({
    moduleId: path
      .relative(SRC_ROOT, file)
      .replace(/\\/g, "/")
      .replace(/\.(ts|tsx|js|jsx|mjs)$/, ""),
    exportNames: [...code.matchAll(EXPORT_FN_RE)].map((match) => match[1]),
  }));

describe("server action registry", () => {
  it("finds the server action files", () => {
    expect(serverActionFiles.length).toBeGreaterThan(10);
  });

  it.each(serverActionFiles)(
    "registers $moduleId and every function it exports",
    ({ moduleId, exportNames }) => {
      const registered = SERVER_ACTION_MODULES[moduleId];
      expect(registered, `${moduleId} is missing from SERVER_ACTION_MODULES`).toBeDefined();
      for (const name of exportNames) {
        expect(typeof registered[name], `${moduleId}.${name}`).toBe("function");
      }
    },
  );

  it("registers the Share > Invite by email actions", () => {
    const invites = SERVER_ACTION_MODULES["app/actions/walkthrough-invite-actions"];
    expect(typeof invites?.listWalkthroughInvitesAction).toBe("function");
    expect(typeof invites?.inviteToWalkthroughAction).toBe("function");
  });
});
