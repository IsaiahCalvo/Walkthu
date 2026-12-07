import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Client code calls server actions through /api/_actions/<module>/<export>,
// which only answers for modules listed in SERVER_ACTION_MODULES. A
// "use server" module left out of the list fails every call with a 404
// (Walkthru #897: Share > Invite by email). Read the files as text so the
// test needs no server env.
const srcDir = join(__dirname, "..");
const registry = readFileSync(join(__dirname, "action-registry.ts"), "utf8");

function serverModules(dir: string): string[] {
  return readdirSync(join(srcDir, dir))
    .filter((name) => name.endsWith(".ts") && !name.includes(".test."))
    .filter((name) => /^\s*["']use server["'];/.test(readFileSync(join(srcDir, dir, name), "utf8")))
    .map((name) => `${dir}/${name.replace(/\.ts$/, "")}`);
}

describe("server action registry", () => {
  const modules = [...serverModules("app/actions"), ...serverModules("app/auth")];

  it("finds the action modules", () => {
    expect(modules).toContain("app/actions/share-actions");
  });

  it.each(modules)("registers %s", (moduleId) => {
    expect(registry).toContain(`"${moduleId}":`);
  });
});
