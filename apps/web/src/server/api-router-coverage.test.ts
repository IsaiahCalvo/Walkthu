import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The live server answers only the routes listed in api-router.ts. A route
// file left out of the list is a 404 for everyone (Home's Download, KAL-979).
// Read the files as text so the test needs no server env.
const srcDir = join(__dirname, "..");
const router = readFileSync(join(__dirname, "api-router.ts"), "utf8").replace(/\s+/g, " ");
const routes = (readdirSync(join(srcDir, "app"), { recursive: true }) as string[])
  .map((name) => name.replaceAll("\\", "/"))
  .filter((name) => /(^|\/)route\.tsx?$/.test(name))
  .map((name) => name.replace(/\.tsx?$/, ""));

describe("API router", () => {
  it("finds the route files", () => {
    expect(routes).toContain("api/walkthroughs/[id]/download/route");
  });

  it.each(routes)("serves %s", (route) => {
    const imported = new RegExp(`import \\* as (\\w+) from "@/app/${route.replace(/[[\]]/g, "\\$&")}"`).exec(router);
    expect(imported).not.toBeNull();
    expect(router).toContain(`"/${route.replace(/\/route$/, "")}", ${imported?.[1]}`);
  });
});
