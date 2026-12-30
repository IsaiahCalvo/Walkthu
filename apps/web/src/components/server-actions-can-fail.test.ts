import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** From the "(" just before `at` to just after its ")". */
function afterCall(source: string, at: number): number {
  let depth = 1;
  let end = at;
  while (depth && end < source.length) {
    if (source[end] === "(") depth += 1;
    if (source[end] === ")") depth -= 1;
    end += 1;
  }
  return end;
}

function insideTry(source: string, at: number): boolean {
  let depth = 0;
  for (let i = at; i > 0; i -= 1) {
    if (source[i] === "}") depth += 1;
    else if (source[i] === "{") {
      if (depth) depth -= 1;
      else if (/\btry\s*$/.test(source.slice(Math.max(0, i - 12), i))) return true;
    }
  }
  return false;
}

/** These let the failure through on purpose: whoever calls them catches it. */
const CALLER_CATCHES = new Set([
  "upload/home/duplicate-walkthrough.ts",
  "upload/home/use-document-actions.ts",
  // Not shown anywhere today.
  "viewer/playback-timeline.tsx",
]);

// With no internet a server action rejects. Inside a transition that reaches
// the error screen: saving a new name offline took the whole app down
// (KAL-1054). Elsewhere it leaves a button busy for good.
it("every server action a component waits for says what happens with no answer", () => {
  const open: string[] = [];
  for (const name of readdirSync("src/components", { recursive: true, encoding: "utf8" })) {
    const file = `src/components/${name}`;
    if (!/\.tsx?$/.test(file) || /\.test\.|\/dev\//.test(file) || CALLER_CATCHES.has(name)) continue;
    const source = readFileSync(file, "utf8");
    const actions = [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*"@\/app\/actions[^"]*"/g)]
      .flatMap((found) => found[1]!.split(",").map((each) => each.trim()))
      .filter((each) => each && !each.startsWith("type "));
    for (const action of actions) {
      for (const call of source.matchAll(new RegExp(`await ${action}\\(`, "g"))) {
        const end = afterCall(source, call.index + call[0].length);
        if (/^\s*\.(catch|then)\(/.test(source.slice(end, end + 40)) || insideTry(source, call.index)) continue;
        open.push(`${file}: ${action} (use orUnreachable)`);
      }
    }
  }
  expect(open).toEqual([]);
});
