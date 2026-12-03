import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { describe, expect, it } from "vitest";
import { nextDefaultNodeTitle } from "@walkthrough/shared";

/**
 * Web (node-default-title.ts / create_node_with_auto_name) picks one past the
 * larger of live count and the highest "Node N". Phone must use the same rule.
 */
describe("phone nextNodeTitle vs web auto-name", () => {
  it("does not reuse a live Node N after a middle delete", () => {
    const source = readFileSync(
      new URL("./CaptureScreen.tsx", import.meta.url),
      "utf8",
    );
    expect(source).not.toMatch(
      /export function nextNodeTitle\(nodes: readonly unknown\[\]\) \{\s*return `Node \$\{nodes\.length \+ 1\}`;\s*\}/,
    );
    expect(source).toMatch(/nextDefaultNodeTitle/);

    const live = [{ title: "Node 1" }, { title: "Node 3" }];
    expect(nextDefaultNodeTitle(live)).toBe("Node 4");
  });
});
